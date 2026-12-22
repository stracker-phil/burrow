//! Every app-level action is a command with an id: menus, the tray, shortcuts, the palette, the CLI and
//! links run commands by id, so callers never import the features, and each feature registers its own.
//!
//! The bus is generic over what the app owns: the host `H` its commands act on (the app handle, or a
//! test double), its error `E` (which says how the bus's two refusals read, through `From<BusError>`), and
//! its title type `T` (`&'static str`, or a type that holds every language, so a missing translation does
//! not compile).

mod command;
pub mod standard;

pub use command::{ArgChoice, Command, Family, FamilySpec, FromWords, Info, RunFuture, Spec};

use std::fmt;
use std::sync::Arc;

use self::command::{Check, Run};
use crate::log_text::sanitize_log_text;

/// Why the bus did not start a command; the app's error type converts it into its own kinds and words.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BusError {
    /// No command or family has this id.
    Unknown(String),
    /// The command exists and its enabled check says it cannot run now.
    Disabled(String),
}

impl fmt::Display for BusError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Unknown(id) => write!(f, "Unknown command “{id}”."),
            Self::Disabled(id) => write!(f, "“{id}” isn't available right now."),
        }
    }
}

impl std::error::Error for BusError {}

/// Whether a command can run now and whether its menu item is checked.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CommandState {
    pub enabled: bool,
    pub checked: bool,
}

/// A command or family as help, a palette or a Shortcuts page lists it, with its state under one host.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Listed<'a, T> {
    /// The command's id, or a family's prefix.
    pub id: &'a str,
    /// A family's argument as help shows it (`<page>`); `None` for a plain command.
    pub argument: Option<&'a str>,
    pub title: &'a T,
    pub help: &'a T,
    pub hidden: bool,
    pub quits: bool,
    /// For a family: what its check says for the empty argument.
    pub enabled: bool,
    /// For a family: what its check says for the empty argument.
    pub checked: bool,
}

enum Entry<H, E, T> {
    Command(Command<H, E, T>),
    Family(Family<H, E, T>),
}

struct Found<'a, H, E, T> {
    info: &'a Info<H, T>,
    run: &'a Run<H, E>,
    /// Where the argument starts in the id.
    argument: usize,
}

type Report<H, E> = Arc<dyn Fn(&H, &str, &E) + Send + Sync>;
type GuardFn<H, E, T> = Arc<dyn Fn(&H, &str, &Info<H, T>) -> Result<Guard, E> + Send + Sync>;

/// What the bus's guard says about a command that is about to start.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Guard {
    /// The command runs.
    Run,
    /// The guard did something else instead (opened the page where the missing thing is set up): the
    /// command's work is skipped and the run counts as done.
    Handled,
}

/// The app's commands by id: registered once at startup, then asked and run from every surface.
pub struct CommandBus<H, E, T = &'static str> {
    entries: Vec<Entry<H, E, T>>,
    report: Report<H, E>,
    guard: Option<GuardFn<H, E, T>>,
}

impl<H, E, T> CommandBus<H, E, T>
where
    H: Clone + Send + Sync + 'static,
    E: From<BusError> + Send + 'static,
    T: Send + Sync + 'static,
{
    /// An empty bus. `report` gets every failure of `run` (the host, the id, the error): it writes the
    /// log line and tells the owner, which callers without a reply channel (menus, shortcuts) cannot.
    pub fn new(report: impl Fn(&H, &str, &E) + Send + Sync + 'static) -> Self {
        Self {
            entries: Vec::new(),
            report: Arc::new(report),
            guard: None,
        }
    }

    /// Sets the one check that runs before every command starts, after the bus found it and its own
    /// enabled check passed: `guard` gets the host, the id as run and the command's [`Info`] (with the
    /// app's [`meta`](Info::meta)). It lets the command run, does something else instead
    /// ([`Guard::Handled`]), or refuses with the app's error, which reaches the caller like a failure of
    /// the command. For a precondition many commands share; it does not grey menu items, which is
    /// `enabled_when`. A second call replaces the first.
    pub fn guard(
        &mut self,
        guard: impl Fn(&H, &str, &Info<H, T>) -> Result<Guard, E> + Send + Sync + 'static,
    ) {
        self.guard = Some(Arc::new(guard));
    }

    /// Registers a command; a later registration of the same id replaces the earlier one.
    pub fn add(&mut self, command: Command<H, E, T>) {
        self.entries
            .retain(|entry| !matches!(entry, Entry::Command(c) if c.id == command.id));
        self.entries.push(Entry::Command(command));
    }

    /// Registers a family; a later registration of the same prefix replaces the earlier one.
    pub fn add_family(&mut self, family: Family<H, E, T>) {
        self.entries
            .retain(|entry| !matches!(entry, Entry::Family(f) if f.prefix == family.prefix));
        self.entries.push(Entry::Family(family));
    }

    /// An exact id first, else the family with the longest matching prefix.
    fn find(&self, id: &str) -> Option<Found<'_, H, E, T>> {
        let exact = self.entries.iter().find_map(|entry| match entry {
            Entry::Command(c) if c.id == id => Some(Found {
                info: &c.info,
                run: &c.run,
                argument: id.len(),
            }),
            _ => None,
        });
        exact.or_else(|| {
            self.entries
                .iter()
                .filter_map(|entry| match entry {
                    Entry::Family(f) if id.starts_with(f.prefix) => Some(f),
                    _ => None,
                })
                .max_by_key(|f| f.prefix.len())
                .map(|f| Found {
                    info: &f.info,
                    run: &f.run,
                    argument: f.prefix.len(),
                })
        })
    }

    /// Whether `id` names a command or a member of a family.
    pub fn knows(&self, id: &str) -> bool {
        self.find(id).is_some()
    }

    /// The id `id` is registered under: a command's own id, or its family's prefix without the argument
    /// and a trailing `:` (`mode:Research` is `mode`); `None` for an unknown id. What a usage log records.
    pub fn registered_id<'a>(&self, id: &'a str) -> Option<&'a str> {
        self.find(id)
            .map(|found| id[..found.argument].trim_end_matches(':'))
    }

    /// The title, help and flags of the command or family `id` belongs to.
    pub fn info(&self, id: &str) -> Option<&Info<H, T>> {
        self.find(id).map(|found| found.info)
    }

    /// Whether `id` can run and is checked right now; `None` for an unknown id.
    pub fn state(&self, host: &H, id: &str) -> Option<CommandState> {
        self.find(id)
            .map(|found| state(found.info, host, &id[found.argument..]))
    }

    /// Whether `id` is known and not switched off by its enabled check.
    pub fn is_enabled(&self, host: &H, id: &str) -> bool {
        self.state(host, id).is_some_and(|state| state.enabled)
    }

    /// Whether `id` is known and has a checked check that holds.
    pub fn is_checked(&self, host: &H, id: &str) -> bool {
        self.state(host, id).is_some_and(|state| state.checked)
    }

    /// The family registered under exactly this prefix, for its argument's placeholder and choices.
    pub fn family(&self, prefix: &str) -> Option<&Family<H, E, T>> {
        self.entries.iter().find_map(|entry| match entry {
            Entry::Family(f) if f.prefix == prefix => Some(f),
            _ => None,
        })
    }

    /// Every command id and family prefix with its info, in registration order and hidden ones included;
    /// needs no host.
    pub fn infos(&self) -> impl Iterator<Item = (&'static str, &Info<H, T>)> {
        self.entries.iter().map(|entry| match entry {
            Entry::Command(c) => (c.id, &c.info),
            Entry::Family(f) => (f.prefix, &f.info),
        })
    }

    /// Every command and family in registration order with its current state, hidden ones included.
    pub fn list(&self, host: &H) -> Vec<Listed<'_, T>> {
        self.entries
            .iter()
            .map(|entry| {
                let (id, argument, info) = match entry {
                    Entry::Command(c) => (c.id, None, &c.info),
                    Entry::Family(f) => (f.prefix, Some(f.arg), &f.info),
                };
                let CommandState { enabled, checked } = state(info, host, "");
                Listed {
                    id,
                    argument,
                    title: &info.title,
                    help: info.help(),
                    hidden: info.hidden,
                    quits: info.quits,
                    enabled,
                    checked,
                }
            })
            .collect()
    }

    /// The command's work, ready to await, for a caller that answers before it runs; an unknown or
    /// disabled id is refused with the app's error for that `BusError`, then the bus's
    /// [`guard`](Self::guard) is asked.
    pub fn start(&self, host: H, id: &str) -> Result<RunFuture<E>, E> {
        let found = self
            .find(id)
            .ok_or_else(|| BusError::Unknown(id.to_string()))?;
        let argument = &id[found.argument..];
        if !state(found.info, &host, argument).enabled {
            return Err(BusError::Disabled(id.to_string()).into());
        }
        if let Some(guard) = &self.guard
            && guard(&host, id, found.info)? == Guard::Handled
        {
            return Ok(Box::pin(async { Ok(()) }));
        }
        Ok((found.run)(host, argument.to_string()))
    }

    /// Runs `id` and returns its failure, for callers that show it themselves (the page, the CLI).
    pub async fn run_or_err(&self, host: H, id: &str) -> Result<(), E> {
        self.start(host, id)?.await
    }

    /// Runs `id` for callers that cannot show a failure (menus, shortcuts): an unknown id is logged, any
    /// other failure goes to the bus's `report`.
    pub async fn run(&self, host: H, id: &str) {
        if !self.knows(id) {
            log::warn!("Unknown command: {}", sanitize_log_text(id));
            return;
        }
        if let Err(error) = self.run_or_err(host.clone(), id).await {
            (self.report)(&host, id, &error);
        }
    }

    /// The bus as one host sees it, for code that only asks which commands exist, run and are checked.
    pub fn available<'a>(&'a self, host: &'a H) -> Available<'a, H, E, T> {
        Available { bus: self, host }
    }
}

/// Which commands exist, can run now and are checked: what a menu or a palette list needs of the bus.
pub trait CommandStatus {
    /// Whether `id` names a command; menus leave out items of unknown ones.
    fn knows(&self, id: &str) -> bool;
    /// Whether `id` can run now; menus grey a disabled item.
    fn is_enabled(&self, id: &str) -> bool;
    /// Whether the item of `id` shows a checkmark.
    fn is_checked(&self, id: &str) -> bool;
}

/// A `CommandBus` together with the host its checks are asked with.
pub struct Available<'a, H, E, T = &'static str> {
    bus: &'a CommandBus<H, E, T>,
    host: &'a H,
}

impl<H, E, T> CommandStatus for Available<'_, H, E, T>
where
    H: Clone + Send + Sync + 'static,
    E: From<BusError> + Send + 'static,
    T: Send + Sync + 'static,
{
    fn knows(&self, id: &str) -> bool {
        self.bus.knows(id)
    }

    fn is_enabled(&self, id: &str) -> bool {
        self.bus.is_enabled(self.host, id)
    }

    fn is_checked(&self, id: &str) -> bool {
        self.bus.is_checked(self.host, id)
    }
}

/// A command without an enabled check can run; one without a checked check is not checked.
fn state<H, T>(info: &Info<H, T>, host: &H, argument: &str) -> CommandState {
    let ask = |check: &Option<Check<H>>, missing: bool| {
        check
            .as_ref()
            .map_or(missing, |check| check(host, argument))
    };
    CommandState {
        enabled: ask(&info.enabled, true),
        checked: ask(&info.checked, false),
    }
}

#[cfg(test)]
mod tests;
