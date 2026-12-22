//! The native file panels (`tauri-plugin-dialog`) awaited in an async command: the panel answers through a
//! callback, these return its answer as a path. The app builds the panel (`app.dialog().file()` with its
//! title, file name and filters) and hands it over.

use std::fmt;
use std::path::PathBuf;

use burrow_core::error::{Classified, ErrorClass};
use tauri::Runtime;
use tauri::async_runtime::channel;
use tauri_plugin_dialog::{FileDialogBuilder, FilePath};

/// Why a panel gave no path.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PanelError {
    /// The panel went away without calling back.
    NoAnswer,
    /// The panel answered something that is no file path (a URL of another scheme).
    NotAFile(String),
}

impl fmt::Display for PanelError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NoAnswer => write!(f, "The panel closed without an answer."),
            Self::NotAFile(answer) => write!(f, "{answer} is no file path."),
        }
    }
}

impl std::error::Error for PanelError {}

impl Classified for PanelError {
    fn class(&self) -> ErrorClass {
        ErrorClass::Io
    }
}

/// What a callback API answers, awaited: `open` starts it with the callback to call once.
pub async fn answer<T: Send + 'static>(
    open: impl FnOnce(Box<dyn FnOnce(T) + Send>),
) -> Result<T, PanelError> {
    let (tx, mut rx) = channel(1);
    open(Box::new(move |value| {
        let _ = tx.try_send(value);
    }));
    rx.recv().await.ok_or(PanelError::NoAnswer)
}

/// A path the panel answered, as a path on disk.
pub fn file_path(path: FilePath) -> Result<PathBuf, PanelError> {
    let shown = path.to_string();
    path.into_path().map_err(|_| PanelError::NotAFile(shown))
}

fn chosen(path: Option<FilePath>) -> Result<Option<PathBuf>, PanelError> {
    path.map(file_path).transpose()
}

/// The save panel: the chosen path, `None` when cancelled.
pub async fn save_file<R: Runtime>(
    panel: FileDialogBuilder<R>,
) -> Result<Option<PathBuf>, PanelError> {
    chosen(answer(|done| panel.save_file(done)).await?)
}

/// The open panel for one file: the chosen file, `None` when cancelled.
pub async fn pick_file<R: Runtime>(
    panel: FileDialogBuilder<R>,
) -> Result<Option<PathBuf>, PanelError> {
    chosen(answer(|done| panel.pick_file(done)).await?)
}

/// The open panel for several files: the chosen ones, none when cancelled.
pub async fn pick_files<R: Runtime>(
    panel: FileDialogBuilder<R>,
) -> Result<Vec<PathBuf>, PanelError> {
    let paths = answer(|done| panel.pick_files(done)).await?;
    paths
        .unwrap_or_default()
        .into_iter()
        .map(file_path)
        .collect()
}

/// The open panel for a folder: the chosen folder, `None` when cancelled.
pub async fn pick_folder<R: Runtime>(
    panel: FileDialogBuilder<R>,
) -> Result<Option<PathBuf>, PanelError> {
    chosen(answer(|done| panel.pick_folder(done)).await?)
}

#[cfg(test)]
mod tests {
    use tauri::async_runtime::block_on;

    use super::*;

    #[test]
    fn an_answer_from_another_thread_is_awaited() {
        let answered = block_on(answer(|done| {
            std::thread::spawn(move || done(Some("/tmp/demo/export.csv".to_string())));
        }));
        assert_eq!(answered, Ok(Some("/tmp/demo/export.csv".to_string())));
    }

    #[test]
    fn a_callback_dropped_uncalled_is_no_answer() {
        let answered = block_on(answer(|done: Box<dyn FnOnce(u8) + Send>| drop(done)));
        assert_eq!(answered, Err(PanelError::NoAnswer));
        assert_eq!(answered.unwrap_err().class(), ErrorClass::Io);
    }

    #[test]
    fn a_path_or_a_file_url_is_a_path_on_disk() {
        assert_eq!(
            file_path(FilePath::Path("/tmp/demo/notes.md".into())),
            Ok(PathBuf::from("/tmp/demo/notes.md"))
        );
        let url = url::Url::parse("file:///tmp/demo/notes%20old.md").unwrap();
        assert_eq!(
            file_path(FilePath::Url(url)),
            Ok(PathBuf::from("/tmp/demo/notes old.md"))
        );
    }

    #[test]
    fn a_url_of_another_scheme_is_not_a_file() {
        let url = url::Url::parse("https://example.com/notes.md").unwrap();
        assert_eq!(
            file_path(FilePath::Url(url)),
            Err(PanelError::NotAFile("https://example.com/notes.md".into()))
        );
    }
}
