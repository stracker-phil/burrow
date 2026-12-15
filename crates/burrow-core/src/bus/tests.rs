use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use super::*;

#[derive(Debug, Clone, PartialEq)]
enum AppError {
    Bus(BusError),
    Failed(String),
}

impl From<BusError> for AppError {
    fn from(error: BusError) -> Self {
        Self::Bus(error)
    }
}

#[derive(Clone)]
struct Host {
    name: &'static str,
    ran: Arc<Mutex<Vec<String>>>,
    flag: Arc<AtomicBool>,
}

impl Host {
    fn new() -> Self {
        Self {
            name: "main",
            ran: Arc::default(),
            flag: Arc::default(),
        }
    }

    fn note(&self, entry: impl Into<String>) {
        self.ran.lock().unwrap().push(entry.into());
    }

    fn ran(&self) -> Vec<String> {
        self.ran.lock().unwrap().clone()
    }

    fn set_flag(&self, on: bool) {
        self.flag.store(on, Ordering::SeqCst);
    }

    fn flag(&self) -> bool {
        self.flag.load(Ordering::SeqCst)
    }
}

type Reports = Arc<Mutex<Vec<(&'static str, String, AppError)>>>;
type TestBus = CommandBus<Host, AppError>;

fn bus() -> (TestBus, Reports) {
    let reports: Reports = Arc::default();
    let sink = Arc::clone(&reports);
    let bus = CommandBus::new(move |host: &Host, id: &str, error: &AppError| {
        sink.lock()
            .unwrap()
            .push((host.name, id.to_string(), error.clone()));
    });
    (bus, reports)
}

fn spec(id: &'static str, title: &'static str) -> Spec<Host, &'static str> {
    Command::<Host, AppError, &'static str>::new(id, title)
}

fn noting(id: &'static str, title: &'static str) -> Command<Host, AppError> {
    spec(id, title).run_now(move |host| host.note(id))
}

fn family_noting(prefix: &'static str) -> Family<Host, AppError> {
    spec(prefix, "Open")
        .family("<page>")
        .run(move |host, argument| async move {
            host.note(format!("{prefix}|{argument}"));
            Ok(())
        })
}

fn failing(id: &'static str) -> Command<Host, AppError> {
    spec(id, "Break").run(|_| async { Err(AppError::Failed("boom".into())) })
}

#[tokio::test]
async fn a_command_built_without_naming_an_error_type_runs_on_a_bus_with_the_apps_error() {
    let (mut bus, _) = bus();
    bus.add(Spec::new("x", "X").run_now(|_| ()));
    bus.add(Spec::new("y", "Y").run_now(|host: &Host| host.note("y")));
    let host = Host::new();

    let first = bus.run_or_err(host.clone(), "x").await;
    let second = bus.run_or_err(host.clone(), "y").await;

    assert_eq!(first, Ok(()));
    assert_eq!(second, Ok(()));
    assert_eq!(host.ran(), vec!["y"]);
}

#[tokio::test]
async fn an_unregistered_id_is_refused_as_unknown_and_nothing_runs() {
    let (mut bus, _) = bus();
    bus.add(noting("app:ping", "Ping"));
    let host = Host::new();

    let result = bus.run_or_err(host.clone(), "app:nope").await;
    let started = bus.start(host.clone(), "app:nope").err();

    let expected = AppError::Bus(BusError::Unknown("app:nope".into()));
    assert_eq!(result, Err(expected.clone()));
    assert_eq!(started, Some(expected));
    assert_eq!(host.ran(), Vec::<String>::new());
}

#[tokio::test]
async fn a_disabled_command_is_refused_as_disabled_until_the_host_state_allows_it() {
    let (mut bus, _) = bus();
    bus.add(
        spec("app:save", "Save")
            .enabled_when(|host| host.flag())
            .run_now(|host| host.note("save")),
    );
    let host = Host::new();

    let refused = bus.run_or_err(host.clone(), "app:save").await;
    let started = bus.start(host.clone(), "app:save").err();

    let expected = AppError::Bus(BusError::Disabled("app:save".into()));
    assert_eq!(refused, Err(expected.clone()));
    assert_eq!(started, Some(expected));
    assert_eq!(host.ran(), Vec::<String>::new());

    host.set_flag(true);
    assert_eq!(bus.run_or_err(host.clone(), "app:save").await, Ok(()));
    assert_eq!(host.ran(), vec!["save"]);
}

#[tokio::test]
async fn a_family_member_gets_the_rest_of_the_id_and_the_bare_prefix_gets_nothing() {
    let (mut bus, _) = bus();
    bus.add_family(family_noting("app:settings:"));
    let host = Host::new();

    bus.run_or_err(host.clone(), "app:settings:keys")
        .await
        .unwrap();
    bus.run_or_err(host.clone(), "app:settings:").await.unwrap();

    assert_eq!(host.ran(), vec!["app:settings:|keys", "app:settings:|"]);
}

#[tokio::test]
async fn an_exact_command_id_wins_over_a_family_prefix() {
    let (mut bus, _) = bus();
    bus.add_family(family_noting("app:settings:"));
    bus.add(noting("app:settings", "Settings"));
    let host = Host::new();

    bus.run_or_err(host.clone(), "app:settings").await.unwrap();
    bus.run_or_err(host.clone(), "app:settings:keys")
        .await
        .unwrap();

    assert_eq!(host.ran(), vec!["app:settings", "app:settings:|keys"]);
}

#[tokio::test]
async fn the_family_with_the_longest_matching_prefix_runs() {
    let (mut bus, _) = bus();
    bus.add_family(family_noting("app:settings:"));
    bus.add_family(family_noting("app:"));
    let host = Host::new();

    bus.run_or_err(host.clone(), "app:settings:keys")
        .await
        .unwrap();
    bus.run_or_err(host.clone(), "app:other").await.unwrap();

    assert_eq!(host.ran(), vec!["app:settings:|keys", "app:|other"]);
}

#[test]
fn registered_id_names_the_command_or_the_family_without_its_argument() {
    let (mut bus, _) = bus();
    bus.add(noting("app:ping", "Ping"));
    bus.add_family(family_noting("mode:"));
    bus.add_family(family_noting("app:"));
    bus.add_family(family_noting("app:settings:"));

    for (id, expected) in [
        ("app:ping", Some("app:ping")),
        ("mode:Research", Some("mode")),
        ("app:other", Some("app")),
        ("app:settings:keys", Some("app:settings")),
        ("nope", None),
    ] {
        assert_eq!(bus.registered_id(id), expected, "{id}");
    }
}

#[test]
fn a_family_is_found_by_its_exact_prefix_only() {
    let (mut bus, _) = bus();
    bus.add_family(family_noting("app:settings:"));

    let family = bus.family("app:settings:").unwrap();

    assert_eq!(family.prefix, "app:settings:");
    assert_eq!(family.arg, "<page>");
    assert!(bus.family("app:settings").is_none());
    assert!(bus.family("app:settings:keys").is_none());
}

#[test]
fn list_gives_registration_order_with_rows_for_commands_and_families() {
    let (mut bus, _) = bus();
    bus.add(
        spec("app:ping", "Ping")
            .help("Answers with a pong")
            .hidden()
            .run_now(|_| {}),
    );
    bus.add_family(family_noting("app:page:"));
    bus.add(spec("app:quit", "Quit").quits().run_now(|_| {}));
    let host = Host::new();

    let rows = bus.list(&host);

    assert_eq!(
        rows,
        vec![
            Listed {
                id: "app:ping",
                argument: None,
                title: &"Ping",
                help: &"Answers with a pong",
                hidden: true,
                quits: false,
                enabled: true,
                checked: false,
            },
            Listed {
                id: "app:page:",
                argument: Some("<page>"),
                title: &"Open",
                help: &"Open",
                hidden: false,
                quits: false,
                enabled: true,
                checked: false,
            },
            Listed {
                id: "app:quit",
                argument: None,
                title: &"Quit",
                help: &"Quit",
                hidden: false,
                quits: true,
                enabled: true,
                checked: false,
            },
        ]
    );
}

#[test]
fn list_reports_enabled_and_checked_as_the_host_is_now() {
    let (mut bus, _) = bus();
    bus.add(
        spec("app:grid", "Grid")
            .enabled_when(|host| host.flag())
            .checked_when(|host| host.flag())
            .run_now(|_| {}),
    );
    let host = Host::new();

    let before = bus.list(&host);
    host.set_flag(true);
    let after = bus.list(&host);

    assert_eq!((before[0].enabled, before[0].checked), (false, false));
    assert_eq!((after[0].enabled, after[0].checked), (true, true));
}

#[test]
fn infos_lists_commands_and_families_in_registration_order_with_hidden_ones() {
    let (mut bus, _) = bus();
    bus.add(spec("app:ping", "Ping").hidden().run_now(|_| {}));
    bus.add_family(family_noting("app:page:"));
    bus.add(noting("app:quit", "Quit"));

    let ids: Vec<_> = bus.infos().map(|(id, _)| id).collect();
    let hidden: Vec<_> = bus.infos().map(|(_, info)| info.hidden).collect();

    assert_eq!(ids, vec!["app:ping", "app:page:", "app:quit"]);
    assert_eq!(hidden, vec![true, false, false]);
}

#[test]
fn infos_pairs_each_id_with_its_title_help_and_meta() {
    let (mut bus, _) = bus();
    bus.add(
        spec("app:ping", "Ping")
            .help("Answers with a pong")
            .with(Scope("window"))
            .run_now(|_| {}),
    );
    bus.add_family(family_noting("app:page:"));

    let rows: Vec<_> = bus
        .infos()
        .map(|(id, info)| (id, info.title, *info.help(), info.meta::<Scope>()))
        .collect();

    assert_eq!(
        rows,
        vec![
            (
                "app:ping",
                "Ping",
                "Answers with a pong",
                Some(&Scope("window"))
            ),
            ("app:page:", "Open", "Open", None),
        ]
    );
}

#[test]
fn infos_shows_a_command_registered_again_once_with_the_later_one() {
    let (mut bus, _) = bus();
    bus.add(noting("app:ping", "Old"));
    bus.add(noting("app:quit", "Quit"));
    bus.add(noting("app:ping", "New"));

    let rows: Vec<_> = bus.infos().map(|(id, info)| (id, info.title)).collect();

    assert_eq!(rows, vec![("app:quit", "Quit"), ("app:ping", "New")]);
}

#[test]
fn infos_of_an_empty_bus_is_empty() {
    let (bus, _) = bus();

    assert_eq!(bus.infos().count(), 0);
}

#[test]
fn an_unknown_id_has_no_state_and_is_neither_enabled_nor_checked() {
    let (bus, _) = bus();
    let host = Host::new();

    assert_eq!(bus.state(&host, "app:nope"), None);
    assert!(!bus.is_enabled(&host, "app:nope"));
    assert!(!bus.is_checked(&host, "app:nope"));
    assert!(!bus.knows("app:nope"));
    assert!(bus.info("app:nope").is_none());
}

#[test]
fn a_command_without_checks_is_enabled_and_not_checked() {
    let (mut bus, _) = bus();
    bus.add(noting("app:ping", "Ping"));
    let host = Host::new();

    assert_eq!(
        bus.state(&host, "app:ping"),
        Some(CommandState {
            enabled: true,
            checked: false
        })
    );
    assert!(bus.is_enabled(&host, "app:ping"));
    assert!(!bus.is_checked(&host, "app:ping"));
    assert!(bus.knows("app:ping"));
}

#[test]
fn family_checks_see_the_argument_of_the_member() {
    let (mut bus, _) = bus();
    bus.add_family(
        spec("app:page:", "Open")
            .family("<page>")
            .enabled_for(|_, argument| argument != "locked")
            .checked_for(|_, argument| argument == "home")
            .run(|_, _| async { Ok(()) }),
    );
    let host = Host::new();

    assert!(bus.is_enabled(&host, "app:page:home"));
    assert!(!bus.is_enabled(&host, "app:page:locked"));
    assert!(bus.is_checked(&host, "app:page:home"));
    assert!(!bus.is_checked(&host, "app:page:other"));
}

#[test]
fn registering_an_id_again_replaces_the_earlier_command() {
    let (mut bus, _) = bus();
    bus.add(spec("app:ping", "Old").run_now(|host| host.note("old")));
    bus.add(spec("app:ping", "New").run_now(|host| host.note("new")));
    let host = Host::new();

    let rows = bus.list(&host);

    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].title, &"New");
    assert_eq!(bus.info("app:ping").unwrap().title, "New");
}

#[tokio::test]
async fn registering_a_prefix_again_replaces_the_earlier_family() {
    let (mut bus, _) = bus();
    bus.add_family(family_noting("app:page:"));
    bus.add_family(
        spec("app:page:", "Newer")
            .family("<tab>")
            .run(|host, argument| async move {
                host.note(format!("new|{argument}"));
                Ok(())
            }),
    );
    let host = Host::new();

    bus.run_or_err(host.clone(), "app:page:x").await.unwrap();

    assert_eq!(bus.list(&host).len(), 1);
    assert_eq!(bus.family("app:page:").unwrap().arg, "<tab>");
    assert_eq!(host.ran(), vec!["new|x"]);
}

#[tokio::test]
async fn run_reports_a_failing_handler_once_with_host_id_and_error() {
    let (mut bus, reports) = bus();
    bus.add(failing("app:break"));

    bus.run(Host::new(), "app:break").await;

    assert_eq!(
        *reports.lock().unwrap(),
        vec![(
            "main",
            "app:break".to_string(),
            AppError::Failed("boom".into())
        )]
    );
}

#[tokio::test]
async fn run_reports_a_disabled_command_with_the_disabled_error() {
    let (mut bus, reports) = bus();
    bus.add(
        spec("app:save", "Save")
            .enabled_when(|_| false)
            .run_now(|host| host.note("save")),
    );
    let host = Host::new();

    bus.run(host.clone(), "app:save").await;

    assert_eq!(
        *reports.lock().unwrap(),
        vec![(
            "main",
            "app:save".to_string(),
            AppError::Bus(BusError::Disabled("app:save".into()))
        )]
    );
    assert_eq!(host.ran(), Vec::<String>::new());
}

#[tokio::test]
async fn run_does_not_report_an_unknown_id_or_a_success() {
    let (mut bus, reports) = bus();
    bus.add(noting("app:ping", "Ping"));
    let host = Host::new();

    bus.run(host.clone(), "app:nope").await;
    bus.run(host.clone(), "app:ping").await;

    assert_eq!(reports.lock().unwrap().len(), 0);
    assert_eq!(host.ran(), vec!["app:ping"]);
}

#[tokio::test]
async fn run_now_does_its_work_and_ends_ok() {
    let (mut bus, _) = bus();
    bus.add(noting("app:ping", "Ping"));
    let host = Host::new();

    let result = bus.run_or_err(host.clone(), "app:ping").await;

    assert_eq!(result, Ok(()));
    assert_eq!(host.ran(), vec!["app:ping"]);
}

#[tokio::test]
async fn a_handlers_error_comes_back_unchanged() {
    let (mut bus, _) = bus();
    bus.add(failing("app:break"));

    let result = bus.run_or_err(Host::new(), "app:break").await;

    assert_eq!(result, Err(AppError::Failed("boom".into())));
}

#[tokio::test]
async fn start_returns_before_the_work_runs() {
    let (mut bus, _) = bus();
    bus.add(noting("app:ping", "Ping"));
    let host = Host::new();

    let Ok(work) = bus.start(host.clone(), "app:ping") else {
        panic!("the command starts");
    };
    assert_eq!(host.ran(), Vec::<String>::new());

    work.await.unwrap();
    assert_eq!(host.ran(), vec!["app:ping"]);
}

#[test]
fn available_answers_like_the_bus_under_one_host() {
    let (mut bus, _) = bus();
    bus.add(
        spec("app:grid", "Grid")
            .enabled_when(|host| host.flag())
            .checked_when(|host| host.flag())
            .run_now(|_| {}),
    );
    let host = Host::new();

    for on in [false, true] {
        host.set_flag(on);
        let available = bus.available(&host);
        let status: &dyn CommandStatus = &available;
        for id in ["app:grid", "app:nope"] {
            assert_eq!(status.knows(id), bus.knows(id), "{id} knows, flag {on}");
            assert_eq!(
                status.is_enabled(id),
                bus.is_enabled(&host, id),
                "{id} enabled, flag {on}"
            );
            assert_eq!(
                status.is_checked(id),
                bus.is_checked(&host, id),
                "{id} checked, flag {on}"
            );
        }
    }
}

#[derive(Debug, PartialEq, Eq)]
struct Text {
    en: &'static str,
    de: &'static str,
}

#[test]
fn a_title_type_of_the_apps_own_is_returned_by_info_and_list() {
    let mut bus: CommandBus<Host, AppError, Text> = CommandBus::new(|_, _, _| {});
    bus.add(
        Command::<Host, AppError, Text>::new(
            "app:ping",
            Text {
                en: "Ping",
                de: "Anpingen",
            },
        )
        .run_now(|_| {}),
    );
    let host = Host::new();

    let info = bus.info("app:ping").unwrap();
    let rows = bus.list(&host);

    let expected = Text {
        en: "Ping",
        de: "Anpingen",
    };
    assert_eq!(info.title, expected);
    assert_eq!(info.help(), &expected);
    assert_eq!(rows[0].title, &expected);
    assert_eq!(rows[0].help, &expected);
}

#[test]
fn choices_are_none_when_unset_and_the_list_when_set() {
    let (mut bus, _) = bus();
    bus.add_family(family_noting("app:any:"));
    bus.add_family(
        spec("app:page:", "Open")
            .family("<page>")
            .choices(|_| vec![ArgChoice::new("home"), ArgChoice::new("keys")])
            .run(|_, _| async { Ok(()) }),
    );
    let host = Host::new();

    assert_eq!(bus.family("app:any:").unwrap().choices(&host), None);
    assert_eq!(
        bus.family("app:page:").unwrap().choices(&host),
        Some(vec![ArgChoice::new("home"), ArgChoice::new("keys")])
    );
}

#[test]
fn a_choice_made_from_a_word_runs_that_word_as_its_argument() {
    assert_eq!(
        ArgChoice::new("home"),
        ArgChoice {
            word: "home".into(),
            title: None,
            argument: "home".into(),
        }
    );
}

#[test]
fn a_familys_words_converter_is_kept() {
    fn joined(words: &[String]) -> Result<String, String> {
        Ok(words.join("-"))
    }
    let (mut bus, _) = bus();
    bus.add_family(
        spec("app:page:", "Open")
            .family("<page>")
            .argument_from_words(joined)
            .run(|_, _| async { Ok(()) }),
    );
    bus.add_family(family_noting("app:any:"));

    let from_words = bus.family("app:page:").unwrap().from_words.unwrap();

    assert_eq!(from_words(&["a".into(), "b".into()]), Ok("a-b".to_string()));
    assert!(bus.family("app:any:").unwrap().from_words.is_none());
}

#[test]
fn the_bus_errors_read_with_the_id() {
    assert_eq!(
        BusError::Unknown("app:nope".into()).to_string(),
        "Unknown command “app:nope”."
    );
    assert_eq!(
        BusError::Disabled("app:save".into()).to_string(),
        "“app:save” isn't available right now."
    );
}

#[derive(Debug, PartialEq, Eq)]
struct Scope(&'static str);

#[test]
fn meta_returns_what_with_set_and_none_for_another_type_or_when_unset() {
    let (mut bus, _) = bus();
    bus.add(
        spec("app:ping", "Ping")
            .with(Scope("window"))
            .run_now(|_| {}),
    );
    bus.add(noting("app:plain", "Plain"));

    assert_eq!(
        bus.info("app:ping").unwrap().meta::<Scope>(),
        Some(&Scope("window"))
    );
    assert_eq!(bus.info("app:ping").unwrap().meta::<u32>(), None);
    assert_eq!(bus.info("app:plain").unwrap().meta::<Scope>(), None);
}

#[test]
fn a_second_with_replaces_the_first() {
    let (mut bus, _) = bus();
    bus.add(
        spec("app:ping", "Ping")
            .with(Scope("first"))
            .with(Scope("second"))
            .run_now(|_| {}),
    );

    assert_eq!(
        bus.info("app:ping").unwrap().meta::<Scope>(),
        Some(&Scope("second"))
    );
}

#[test]
fn meta_survives_turning_the_command_into_a_family() {
    let (mut bus, _) = bus();
    bus.add_family(
        spec("app:page:", "Open")
            .with(Scope("pages"))
            .family("<page>")
            .run(|_, _| async { Ok(()) }),
    );

    assert_eq!(
        bus.info("app:page:keys").unwrap().meta::<Scope>(),
        Some(&Scope("pages"))
    );
    assert_eq!(
        bus.family("app:page:").unwrap().info().meta::<Scope>(),
        Some(&Scope("pages"))
    );
}

#[tokio::test]
async fn a_guard_that_says_run_lets_the_work_run() {
    let (mut bus, _) = bus();
    bus.add(noting("app:ping", "Ping"));
    bus.guard(|_, _, _| Ok(Guard::Run));
    let host = Host::new();

    let result = bus.run_or_err(host.clone(), "app:ping").await;

    assert_eq!(result, Ok(()));
    assert_eq!(host.ran(), vec!["app:ping"]);
}

#[tokio::test]
async fn a_guard_that_handled_the_command_ends_ok_without_the_work() {
    let (mut bus, reports) = bus();
    bus.add(noting("app:ping", "Ping"));
    bus.guard(|_, _, _| Ok(Guard::Handled));
    let host = Host::new();

    let result = bus.run_or_err(host.clone(), "app:ping").await;
    let Ok(started) = bus.start(host.clone(), "app:ping") else {
        panic!("it starts");
    };
    bus.run(host.clone(), "app:ping").await;

    assert_eq!(result, Ok(()));
    assert_eq!(started.await, Ok(()));
    assert_eq!(host.ran(), Vec::<String>::new());
    assert_eq!(reports.lock().unwrap().len(), 0);
}

#[tokio::test]
async fn a_guard_that_refuses_reaches_start_run_or_err_and_report() {
    let (mut bus, reports) = bus();
    bus.add(noting("app:ping", "Ping"));
    bus.guard(|_, _, _| Err(AppError::Failed("needs setup".into())));
    let host = Host::new();

    let started = bus.start(host.clone(), "app:ping").err();
    let result = bus.run_or_err(host.clone(), "app:ping").await;
    bus.run(host.clone(), "app:ping").await;

    let expected = AppError::Failed("needs setup".into());
    assert_eq!(started, Some(expected.clone()));
    assert_eq!(result, Err(expected.clone()));
    assert_eq!(
        *reports.lock().unwrap(),
        vec![("main", "app:ping".to_string(), expected)]
    );
    assert_eq!(host.ran(), Vec::<String>::new());
}

#[tokio::test]
async fn the_guard_is_not_asked_for_an_unknown_or_a_disabled_id() {
    let (mut bus, _) = bus();
    bus.add(
        spec("app:save", "Save")
            .enabled_when(|_| false)
            .run_now(|_| {}),
    );
    bus.guard(|_, _, _| Err(AppError::Failed("asked".into())));
    let host = Host::new();

    let unknown = bus.run_or_err(host.clone(), "app:nope").await;
    let disabled = bus.run_or_err(host.clone(), "app:save").await;

    assert_eq!(
        unknown,
        Err(AppError::Bus(BusError::Unknown("app:nope".into())))
    );
    assert_eq!(
        disabled,
        Err(AppError::Bus(BusError::Disabled("app:save".into())))
    );
}

#[tokio::test]
async fn the_guard_gets_the_full_id_of_a_family_member_and_the_commands_meta() {
    let (mut bus, _) = bus();
    bus.add_family(
        spec("app:page:", "Open")
            .with(Scope("pages"))
            .family("<page>")
            .run(|_, _| async { Ok(()) }),
    );
    bus.add(
        spec("app:ping", "Ping")
            .with(Scope("window"))
            .run_now(|_| {}),
    );
    bus.guard(|host, id, info| {
        host.note(format!("{id}|{:?}", info.meta::<Scope>()));
        Ok(Guard::Run)
    });
    let host = Host::new();

    bus.run_or_err(host.clone(), "app:page:keys").await.unwrap();
    bus.run_or_err(host.clone(), "app:ping").await.unwrap();

    assert_eq!(
        host.ran(),
        vec![
            "app:page:keys|Some(Scope(\"pages\"))",
            "app:ping|Some(Scope(\"window\"))"
        ]
    );
}

#[tokio::test]
async fn a_second_guard_replaces_the_first() {
    let (mut bus, _) = bus();
    bus.add(noting("app:ping", "Ping"));
    bus.guard(|_, _, _| Err(AppError::Failed("first".into())));
    bus.guard(|_, _, _| Ok(Guard::Run));
    let host = Host::new();

    let result = bus.run_or_err(host.clone(), "app:ping").await;

    assert_eq!(result, Ok(()));
    assert_eq!(host.ran(), vec!["app:ping"]);
}
