//! Building a command: `Command::new(id, title)`, its flags and checks, then its work.

use std::any::Any;
use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;

/// A command's work, ready to await; it ends with the app's own error.
pub type RunFuture<E> = Pin<Box<dyn Future<Output = Result<(), E>> + Send>>;
pub(super) type Run<H, E> = Arc<dyn Fn(H, String) -> RunFuture<E> + Send + Sync>;
/// Asked with the family's argument; a plain command gets "".
pub(super) type Check<H> = Arc<dyn Fn(&H, &str) -> bool + Send + Sync>;
type ChoicesFn<H> = Arc<dyn Fn(&H) -> Vec<ArgChoice> + Send + Sync>;

/// Turns a command line's words into a family's argument; `Err` says why they don't fit.
pub type FromWords = fn(&[String]) -> Result<String, String>;

/// A family's argument as a command line offers it: `word` is typed, `argument` is run.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ArgChoice {
    pub word: String,
    pub title: Option<String>,
    pub argument: String,
}

impl ArgChoice {
    /// A choice whose typed word is also its argument.
    pub fn new(word: impl Into<String>) -> Self {
        let word = word.into();
        Self {
            argument: word.clone(),
            word,
            title: None,
        }
    }
}

/// What help, menus and the palette know about a command; `T` is the app's title type.
pub struct Info<H, T> {
    pub title: T,
    pub(super) help: Option<T>,
    /// Left out of help and command lists (closing whichever window has focus, a family of pages).
    pub hidden: bool,
    /// The app is gone once it ran, so a caller answers first.
    pub quits: bool,
    pub(super) enabled: Option<Check<H>>,
    pub(super) checked: Option<Check<H>>,
    meta: Option<Arc<dyn Any + Send + Sync>>,
}

impl<H, T> Info<H, T> {
    fn new(title: T) -> Self {
        Self {
            title,
            help: None,
            hidden: false,
            quits: false,
            enabled: None,
            checked: None,
            meta: None,
        }
    }

    /// The app's own facts about the command, set with `Command::new(..).with(facts)`; `None` when
    /// the command has none or they are of another type.
    pub fn meta<M: Any>(&self) -> Option<&M> {
        self.meta.as_deref()?.downcast_ref()
    }

    /// The one line for help and the palette; the title when the command has none.
    pub fn help(&self) -> &T {
        self.help.as_ref().unwrap_or(&self.title)
    }
}

/// A command before it gets its work: `Spec::new` (or `Command::new`) starts one, `run` or `family`
/// ends it.
pub struct Spec<H, T> {
    id: &'static str,
    info: Info<H, T>,
}

impl<H, T> Spec<H, T> {
    /// Starts a command. Unlike `Command::new` it names no error type, which the bus the command is
    /// added to settles, so an app needs no `Command<AppHandle, AppError>` alias.
    pub fn new(id: &'static str, title: T) -> Self {
        Self {
            id,
            info: Info::new(title),
        }
    }
}

impl<H: Clone + Send + Sync + 'static, T> Spec<H, T> {
    /// Sets the line help and the palette show instead of the title.
    pub fn help(mut self, help: T) -> Self {
        self.info.help = Some(help);
        self
    }

    /// Keeps the command out of help and command lists; it still runs by id.
    pub fn hidden(mut self) -> Self {
        self.info.hidden = true;
        self
    }

    /// Marks a command after which the app is gone, so a caller answers before it runs.
    pub fn quits(mut self) -> Self {
        self.info.quits = true;
        self
    }

    /// Attaches the app's own facts about the command (its scope, whether it writes, what it needs
    /// before it runs): one value of a type the app picks, read back with [`Info::meta`] by lists,
    /// by callers that filter commands and by the bus's guard. A second call replaces the first.
    pub fn with(mut self, meta: impl Any + Send + Sync) -> Self {
        self.info.meta = Some(Arc::new(meta));
        self
    }

    /// Sets when the command can run; a disabled one is refused and greyed in menus.
    pub fn enabled_when(mut self, check: impl Fn(&H) -> bool + Send + Sync + 'static) -> Self {
        self.info.enabled = Some(Arc::new(move |host, _| check(host)));
        self
    }

    /// Sets when the command's menu item shows a checkmark.
    pub fn checked_when(mut self, check: impl Fn(&H) -> bool + Send + Sync + 'static) -> Self {
        self.info.checked = Some(Arc::new(move |host, _| check(host)));
        self
    }

    /// Ends the command with asynchronous work that may fail with the app's error.
    pub fn run<E, F, Fut>(self, run: F) -> Command<H, E, T>
    where
        F: Fn(H) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = Result<(), E>> + Send + 'static,
    {
        Command {
            id: self.id,
            info: self.info,
            run: Arc::new(move |host, _| Box::pin(run(host))),
        }
    }

    /// Ends the command with work that returns at once and cannot fail.
    pub fn run_now<E>(self, run: impl Fn(&H) + Send + Sync + 'static) -> Command<H, E, T>
    where
        E: Send + 'static,
    {
        let run = Arc::new(run);
        self.run(move |host| {
            let run = Arc::clone(&run);
            async move {
                run(&host);
                Ok(())
            }
        })
    }

    /// Turns the command into a family: its id is the prefix, and `prefix` + argument runs it. `arg` is
    /// the argument as help shows it (`<page>`).
    pub fn family(self, arg: &'static str) -> FamilySpec<H, T> {
        FamilySpec {
            prefix: self.id,
            arg,
            info: self.info,
            choices: None,
            from_words: None,
        }
    }
}

/// One action with an id, ready for `CommandBus::add`.
pub struct Command<H, E, T = &'static str> {
    pub(super) id: &'static str,
    pub(super) info: Info<H, T>,
    pub(super) run: Run<H, E>,
}

impl<H, E, T> Command<H, E, T> {
    /// Starts a command; `run` or `run_now` on the returned spec adds its work. `E` must be named
    /// here (an alias does it); [`Spec::new`] leaves it to the bus.
    #[allow(clippy::new_ret_no_self)]
    pub fn new(id: &'static str, title: T) -> Spec<H, T> {
        Spec::new(id, title)
    }
}

/// A family before it gets its work.
pub struct FamilySpec<H, T> {
    prefix: &'static str,
    arg: &'static str,
    info: Info<H, T>,
    choices: Option<ChoicesFn<H>>,
    from_words: Option<FromWords>,
}

impl<H: Clone + Send + Sync + 'static, T> FamilySpec<H, T> {
    /// Sets when a member can run, asked with its argument.
    pub fn enabled_for(mut self, check: impl Fn(&H, &str) -> bool + Send + Sync + 'static) -> Self {
        self.info.enabled = Some(Arc::new(check));
        self
    }

    /// Sets when a member's menu item shows a checkmark, asked with its argument.
    pub fn checked_for(mut self, check: impl Fn(&H, &str) -> bool + Send + Sync + 'static) -> Self {
        self.info.checked = Some(Arc::new(check));
        self
    }

    /// Sets what the argument can be right now, for a command line that accepts nothing else.
    pub fn choices(
        mut self,
        choices: impl Fn(&H) -> Vec<ArgChoice> + Send + Sync + 'static,
    ) -> Self {
        self.choices = Some(Arc::new(choices));
        self
    }

    /// Sets how a command line's words become the argument, when it isn't simply the words.
    pub fn argument_from_words(mut self, from_words: FromWords) -> Self {
        self.from_words = Some(from_words);
        self
    }

    /// Ends the family with its work, which gets the argument of the id it was run by.
    pub fn run<E, F, Fut>(self, run: F) -> Family<H, E, T>
    where
        F: Fn(H, String) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = Result<(), E>> + Send + 'static,
    {
        Family {
            prefix: self.prefix,
            arg: self.arg,
            from_words: self.from_words,
            info: self.info,
            choices: self.choices,
            run: Arc::new(move |host, argument| Box::pin(run(host, argument))),
        }
    }
}

/// Commands that share a prefix and take the rest of the id as their argument (`app:settings:<page>`).
pub struct Family<H, E, T = &'static str> {
    /// What every member's id starts with, its last colon included.
    pub prefix: &'static str,
    /// The argument as help shows it, e.g. `<page>`.
    pub arg: &'static str,
    /// How a command line's words become the argument, when the family set it.
    pub from_words: Option<FromWords>,
    pub(super) info: Info<H, T>,
    pub(super) choices: Option<ChoicesFn<H>>,
    pub(super) run: Run<H, E>,
}

impl<H, E, T> Family<H, E, T> {
    /// What the argument can be right now; `None` for a family that takes any.
    pub fn choices(&self, host: &H) -> Option<Vec<ArgChoice>> {
        self.choices.as_ref().map(|choices| choices(host))
    }

    /// The family's title, help and flags.
    pub fn info(&self) -> &Info<H, T> {
        &self.info
    }
}
