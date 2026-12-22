//! The front half of a launch, before the app starts: where its config folder is, what the command line
//! asked for, and asking the running app on a subcommand's behalf. The app's clap parser turns argv into a
//! [`CliOutcome`]; [`CliOutcome::start_or_exit`] then either returns what the app starts with or ends the
//! process with the exit code.

mod ask;

pub use ask::{AskError, answer, ask, launch_failure, print_error, print_result};

use std::io::{self, Write};
use std::path::PathBuf;

/// The `--log-level` of an app's command line; without it the app logs at `Info`. With the `clap` feature
/// it is a `clap::ValueEnum`, for `#[arg(long, value_enum)]`.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
#[cfg_attr(feature = "clap", derive(clap::ValueEnum))]
pub enum LogLevel {
    Error,
    Warn,
    #[default]
    Info,
    Debug,
    Trace,
}

impl From<LogLevel> for log::LevelFilter {
    fn from(level: LogLevel) -> Self {
        match level {
            LogLevel::Error => Self::Error,
            LogLevel::Warn => Self::Warn,
            LogLevel::Info => Self::Info,
            LogLevel::Debug => Self::Debug,
            LogLevel::Trace => Self::Trace,
        }
    }
}

/// A message for the running app and how to print its reply.
#[derive(Debug, Clone, PartialEq)]
pub struct CliRequest<M> {
    pub message: M,
    pub json: bool,
}

/// What a command line asks for; `M` is the app's IPC message.
#[derive(Debug, Clone, PartialEq)]
pub enum CliOutcome<M> {
    /// Start the app, or hand the launch to the running one.
    Run {
        hidden: bool,
        log_level: Option<LogLevel>,
    },
    /// `--help`, `--version` or a usage error: print `message` and exit with `code`; 0 prints to stdout,
    /// anything else to stderr (clap's `e.render()` and `e.exit_code()`).
    Exit { message: String, code: i32 },
    /// A subcommand only the running app answers; it never starts the app.
    Ask(CliRequest<M>),
    /// A subcommand the running app answers, or the app starts with it (`show`, `open`).
    Remote(CliRequest<M>),
}

/// What the app starts with once the command line is settled.
#[derive(Debug, Clone, PartialEq)]
pub struct Start<M> {
    /// What the app handles first: the activation, or the subcommand that started it.
    pub message: M,
    pub hidden: bool,
    pub log_level: Option<LogLevel>,
}

impl<M> CliOutcome<M> {
    /// What the app starts with, or the exit code once everything is printed to `out` and `err`. `activate`
    /// builds the plain start's message from `hidden`; `ask` asks the running app (`None` when none runs),
    /// usually [`ask`] with the app's socket and renderer. An `Ask` without a running app says
    /// "`<app_name>` isn't running" and exits with 2.
    pub fn settle(
        self,
        out: &mut impl Write,
        err: &mut impl Write,
        app_name: &str,
        activate: impl FnOnce(bool) -> M,
        ask: impl FnOnce(&M, bool) -> Option<i32>,
    ) -> Result<Start<M>, i32> {
        match self {
            Self::Run { hidden, log_level } => Ok(Start {
                message: activate(hidden),
                hidden,
                log_level,
            }),
            Self::Exit { message, code } => {
                let _ = if code == 0 {
                    write!(out, "{message}")
                } else {
                    write!(err, "{message}")
                };
                Err(code)
            }
            Self::Ask(CliRequest { message, json }) => match ask(&message, json) {
                Some(code) => Err(code),
                None => {
                    let _ = writeln!(err, "{app_name} isn't running");
                    Err(2)
                }
            },
            Self::Remote(CliRequest { message, json }) => match ask(&message, json) {
                Some(code) => Err(code),
                None => Ok(Start {
                    message,
                    hidden: false,
                    log_level: None,
                }),
            },
        }
    }

    /// [`settle`](Self::settle) on stdout and stderr, exiting the process instead of returning an exit code.
    pub fn start_or_exit(
        self,
        app_name: &str,
        activate: impl FnOnce(bool) -> M,
        ask: impl FnOnce(&M, bool) -> Option<i32>,
    ) -> Start<M> {
        let settled = self.settle(
            &mut io::stdout(),
            &mut io::stderr(),
            app_name,
            activate,
            ask,
        );
        settled.unwrap_or_else(|code| std::process::exit(code))
    }
}

/// Prints `message` to stderr and exits with 2: a launch that cannot go on.
pub fn fail(message: &str) -> ! {
    let _ = writeln!(io::stderr(), "{message}");
    std::process::exit(2);
}

/// `~/Library/Application Support/<identifier>`, the folder Tauri resolves as `app_config_dir`, known before
/// the app starts; `None` without a home folder.
pub fn config_dir(identifier: &str) -> Option<PathBuf> {
    let home = std::env::home_dir()?;
    Some(home.join("Library/Application Support").join(identifier))
}

#[cfg(test)]
mod tests;
