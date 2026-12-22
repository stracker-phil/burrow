//! Secrets in the login Keychain: generic passwords under a service name the app picks (one per build, so
//! the debug build keeps its own). A `Secret` never shows in `Debug` output and is wiped when dropped; keep
//! it out of files, logs and the page.

use std::collections::HashMap;
use std::fmt;
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Deserializer, Serializer};
use zeroize::Zeroizing;

use crate::lock::MutexExt;

/// A secret value; `Debug` prints `Secret(…)` and the memory is wiped when dropped.
#[derive(Clone, PartialEq, Eq)]
pub struct Secret(Zeroizing<String>);

impl Secret {
    pub fn new(value: impl Into<String>) -> Self {
        Self(Zeroizing::new(value.into()))
    }

    pub fn expose(&self) -> &str {
        &self.0
    }
}

impl fmt::Debug for Secret {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("Secret(…)")
    }
}

/// No `Serialize`, so no derive writes a secret to a file or the page; a field that must send the value
/// names [`serialize_exposed`].
impl<'de> Deserialize<'de> for Secret {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        String::deserialize(deserializer).map(Self::new)
    }
}

/// Writes the plain value, for the one field that must carry it:
/// `#[serde(serialize_with = "burrow_core::secrets::serialize_exposed")]`.
pub fn serialize_exposed<S: Serializer>(secret: &Secret, serializer: S) -> Result<S::Ok, S::Error> {
    serializer.serialize_str(secret.expose())
}

/// [`serialize_exposed`] for an optional secret: the plain value, or `null`.
pub fn serialize_exposed_option<S: Serializer>(
    secret: &Option<Secret>,
    serializer: S,
) -> Result<S::Ok, S::Error> {
    match secret {
        Some(secret) => serializer.serialize_some(secret.expose()),
        None => serializer.serialize_none(),
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SecretError {
    /// The stored value is not UTF-8 text.
    NotText,
    /// The Keychain refused: locked, denied, or another failure, with its message.
    Keychain(String),
}

impl fmt::Display for SecretError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NotText => f.write_str("The stored secret is not text"),
            Self::Keychain(message) => write!(f, "The Keychain refused: {message}"),
        }
    }
}

impl std::error::Error for SecretError {}

/// Where secrets are kept, by account name.
pub trait SecretStore: Send + Sync {
    fn get(&self, account: &str) -> Result<Option<Secret>, SecretError>;
    fn set(&self, account: &str, secret: &Secret) -> Result<(), SecretError>;
    /// Removing what isn't there succeeds.
    fn remove(&self, account: &str) -> Result<(), SecretError>;
}

const ERR_SEC_ITEM_NOT_FOUND: i32 = -25300;

/// Generic passwords in the login Keychain under one service name. Every call blocks, as long as macOS
/// waits for the owner to allow access, so it runs off the main thread and off async workers
/// (`spawn_blocking`).
#[derive(Debug, Clone)]
pub struct Keychain {
    service: String,
}

impl Keychain {
    pub fn new(service: impl Into<String>) -> Self {
        Self {
            service: service.into(),
        }
    }
}

fn refused(e: security_framework::base::Error) -> SecretError {
    SecretError::Keychain(e.to_string())
}

impl SecretStore for Keychain {
    fn get(&self, account: &str) -> Result<Option<Secret>, SecretError> {
        match security_framework::passwords::get_generic_password(&self.service, account) {
            Ok(bytes) => String::from_utf8(bytes)
                .map(|text| Some(Secret::new(text)))
                .map_err(|_| SecretError::NotText),
            Err(e) if e.code() == ERR_SEC_ITEM_NOT_FOUND => Ok(None),
            Err(e) => Err(refused(e)),
        }
    }

    fn set(&self, account: &str, secret: &Secret) -> Result<(), SecretError> {
        security_framework::passwords::set_generic_password(
            &self.service,
            account,
            secret.expose().as_bytes(),
        )
        .map_err(refused)
    }

    fn remove(&self, account: &str) -> Result<(), SecretError> {
        match security_framework::passwords::delete_generic_password(&self.service, account) {
            Err(e) if e.code() != ERR_SEC_ITEM_NOT_FOUND => Err(refused(e)),
            _ => Ok(()),
        }
    }
}

/// Keeps what `inner` answered in memory, so a request doesn't ask the Keychain again. Writes go through
/// and update it; `forget` drops it, so the next read asks `inner`. A failed read is not kept.
pub struct Remembered {
    inner: Arc<dyn SecretStore>,
    cache: Mutex<Cache>,
    /// One `set` or `remove` at a time, so the value kept is the one written last.
    writer: Mutex<()>,
}

#[derive(Default)]
struct Cache {
    known: HashMap<String, Option<Secret>>,
    /// Counts writes and forgets, so a read that raced one doesn't keep the value it saw before.
    writes: u64,
}

impl Remembered {
    pub fn new(inner: Arc<dyn SecretStore>) -> Self {
        Self {
            inner,
            cache: Mutex::default(),
            writer: Mutex::default(),
        }
    }

    pub fn forget(&self) {
        self.invalidate(None);
    }

    /// Drops `account`'s value, or all of them, and outdates every read under way.
    fn invalidate(&self, account: Option<&str>) {
        let mut cache = self.cache.lock_unpoisoned();
        cache.writes += 1;
        match account {
            Some(account) => cache.known.remove(account),
            None => {
                cache.known.clear();
                None
            }
        };
    }

    fn keep(&self, account: &str, secret: Option<Secret>) {
        self.cache
            .lock_unpoisoned()
            .known
            .insert(account.into(), secret);
    }
}

impl SecretStore for Remembered {
    fn get(&self, account: &str) -> Result<Option<Secret>, SecretError> {
        let writes = {
            let cache = self.cache.lock_unpoisoned();
            if let Some(known) = cache.known.get(account) {
                return Ok(known.clone());
            }
            cache.writes
        };
        let secret = self.inner.get(account)?;
        let mut cache = self.cache.lock_unpoisoned();
        if cache.writes == writes {
            cache.known.insert(account.into(), secret.clone());
        }
        Ok(secret)
    }

    fn set(&self, account: &str, secret: &Secret) -> Result<(), SecretError> {
        let _writer = self.writer.lock_unpoisoned();
        self.invalidate(Some(account));
        self.inner.set(account, secret)?;
        self.keep(account, Some(secret.clone()));
        Ok(())
    }

    fn remove(&self, account: &str) -> Result<(), SecretError> {
        let _writer = self.writer.lock_unpoisoned();
        self.invalidate(Some(account));
        self.inner.remove(account)?;
        self.keep(account, None);
        Ok(())
    }
}

/// Secrets in memory only: the store for an app's tests and previews.
#[derive(Default)]
pub struct MemorySecrets {
    values: Mutex<HashMap<String, Secret>>,
}

impl MemorySecrets {
    /// A store holding one secret.
    pub fn with(account: &str, value: &str) -> Self {
        let store = Self::default();
        store
            .values
            .lock_unpoisoned()
            .insert(account.into(), Secret::new(value));
        store
    }
}

impl SecretStore for MemorySecrets {
    fn get(&self, account: &str) -> Result<Option<Secret>, SecretError> {
        Ok(self.values.lock_unpoisoned().get(account).cloned())
    }

    fn set(&self, account: &str, secret: &Secret) -> Result<(), SecretError> {
        self.values
            .lock_unpoisoned()
            .insert(account.into(), secret.clone());
        Ok(())
    }

    fn remove(&self, account: &str) -> Result<(), SecretError> {
        self.values.lock_unpoisoned().remove(account);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ACCOUNT: &str = "alex.morgan@example.com";

    fn secret(value: &str) -> Secret {
        Secret::new(value)
    }

    #[derive(Debug)]
    #[allow(dead_code)]
    struct Credentials {
        account: String,
        token: Secret,
    }

    fn credentials() -> Credentials {
        Credentials {
            account: ACCOUNT.into(),
            token: secret("token-1"),
        }
    }

    #[derive(Debug, serde::Deserialize, serde::Serialize)]
    struct Login {
        account: String,
        #[serde(serialize_with = "crate::secrets::serialize_exposed")]
        password: Secret,
    }

    /// Fails the first read with a locked Keychain, then answers from memory.
    struct LockedOnce {
        inner: MemorySecrets,
        failed: Mutex<bool>,
    }

    impl LockedOnce {
        fn new(account: &str, value: &str) -> Self {
            Self {
                inner: MemorySecrets::with(account, value),
                failed: Mutex::new(false),
            }
        }
    }

    impl SecretStore for LockedOnce {
        fn get(&self, account: &str) -> Result<Option<Secret>, SecretError> {
            let mut failed = self.failed.lock().unwrap();
            if !*failed {
                *failed = true;
                return Err(SecretError::Keychain("The Keychain is locked".into()));
            }
            self.inner.get(account)
        }

        fn set(&self, account: &str, secret: &Secret) -> Result<(), SecretError> {
            self.inner.set(account, secret)
        }

        fn remove(&self, account: &str) -> Result<(), SecretError> {
            self.inner.remove(account)
        }
    }

    #[test]
    fn a_secret_never_shows_its_value_in_debug_output() {
        assert_eq!(format!("{:?}", secret("token-1")), "Secret(…)");
    }

    #[test]
    fn a_secret_inside_a_derived_debug_struct_stays_hidden() {
        assert_eq!(
            format!("{:?}", credentials()),
            "Credentials { account: \"alex.morgan@example.com\", token: Secret(…) }"
        );
        assert_eq!(
            format!("{:#?}", credentials()),
            "Credentials {\n    account: \"alex.morgan@example.com\",\n    token: Secret(…),\n}"
        );
    }

    #[test]
    fn expose_returns_the_value() {
        assert_eq!(secret("token-1").expose(), "token-1");
    }

    #[test]
    fn secrets_are_equal_when_their_values_are() {
        assert_eq!(secret("token-1"), secret("token-1"));
        assert_ne!(secret("token-1"), secret("token-2"));
    }

    #[test]
    fn a_secret_field_deserializes_from_a_json_string() {
        let login: Login =
            serde_json::from_str(r#"{"account":"alex.morgan@example.com","password":"token-1"}"#)
                .unwrap();

        assert_eq!(login.account, ACCOUNT);
        assert_eq!(login.password.expose(), "token-1");
    }

    #[test]
    fn a_secret_refuses_a_value_that_is_not_a_string() {
        let result = serde_json::from_str::<Login>(
            r#"{"account":"alex.morgan@example.com","password":1234}"#,
        );

        assert!(result.is_err());
    }

    #[test]
    fn serialize_exposed_writes_the_plain_value_and_it_round_trips() {
        let login = Login {
            account: ACCOUNT.into(),
            password: secret("token-1"),
        };

        let json = serde_json::to_value(&login).unwrap();
        let back: Login = serde_json::from_value(json.clone()).unwrap();

        assert_eq!(
            json,
            serde_json::json!({"account": "alex.morgan@example.com", "password": "token-1"})
        );
        assert_eq!(back.password, secret("token-1"));
    }

    #[derive(serde::Serialize)]
    struct OptionalLogin {
        #[serde(serialize_with = "crate::secrets::serialize_exposed_option")]
        password: Option<Secret>,
    }

    #[test]
    fn serialize_exposed_option_writes_the_plain_value_or_null() {
        let some = OptionalLogin {
            password: Some(secret("token-1")),
        };
        let none = OptionalLogin { password: None };

        assert_eq!(
            serde_json::to_value(&some).unwrap(),
            serde_json::json!({"password": "token-1"})
        );
        assert_eq!(
            serde_json::to_value(&none).unwrap(),
            serde_json::json!({"password": null})
        );
    }

    #[test]
    fn a_deserialized_secret_stays_hidden_in_debug_output() {
        let login: Login =
            serde_json::from_str(r#"{"account":"alex.morgan@example.com","password":"token-1"}"#)
                .unwrap();

        assert_eq!(
            format!("{login:?}"),
            "Login { account: \"alex.morgan@example.com\", password: Secret(…) }"
        );
    }

    #[test]
    fn secret_errors_say_what_went_wrong() {
        assert_eq!(
            SecretError::NotText.to_string(),
            "The stored secret is not text"
        );
        assert_eq!(
            SecretError::Keychain("The Keychain is locked".into()).to_string(),
            "The Keychain refused: The Keychain is locked"
        );
    }

    #[test]
    fn memory_secrets_start_empty() {
        assert_eq!(MemorySecrets::default().get(ACCOUNT), Ok(None));
    }

    #[test]
    fn memory_secrets_return_what_was_set_and_replace_it_on_a_second_set() {
        let store = MemorySecrets::default();

        store.set(ACCOUNT, &secret("token-1")).unwrap();
        assert_eq!(store.get(ACCOUNT), Ok(Some(secret("token-1"))));

        store.set(ACCOUNT, &secret("token-2")).unwrap();
        assert_eq!(store.get(ACCOUNT), Ok(Some(secret("token-2"))));
    }

    #[test]
    fn memory_secrets_with_holds_one_secret() {
        let store = MemorySecrets::with(ACCOUNT, "token-1");

        assert_eq!(store.get(ACCOUNT), Ok(Some(secret("token-1"))));
    }

    #[test]
    fn memory_secrets_remove_deletes_and_a_missing_account_succeeds() {
        let store = MemorySecrets::with(ACCOUNT, "token-1");

        assert_eq!(store.remove(ACCOUNT), Ok(()));
        assert_eq!(store.get(ACCOUNT), Ok(None));
        assert_eq!(store.remove(ACCOUNT), Ok(()));
    }

    #[test]
    fn memory_secrets_keep_accounts_apart() {
        let store = MemorySecrets::with(ACCOUNT, "token-1");
        store
            .set("sam.lee@example.com", &secret("token-2"))
            .unwrap();
        store.remove("sam.lee@example.com").unwrap();

        assert_eq!(store.get(ACCOUNT), Ok(Some(secret("token-1"))));
    }

    #[test]
    fn remembered_reads_from_the_inner_store() {
        let inner = Arc::new(MemorySecrets::with(ACCOUNT, "token-1"));
        let store = Remembered::new(inner);

        assert_eq!(store.get(ACCOUNT), Ok(Some(secret("token-1"))));
    }

    #[test]
    fn remembered_does_not_see_inner_changes_until_forget() {
        let inner = Arc::new(MemorySecrets::with(ACCOUNT, "token-1"));
        let store = Remembered::new(inner.clone());
        store.get(ACCOUNT).unwrap();

        inner.set(ACCOUNT, &secret("token-2")).unwrap();
        assert_eq!(store.get(ACCOUNT), Ok(Some(secret("token-1"))));

        store.forget();
        assert_eq!(store.get(ACCOUNT), Ok(Some(secret("token-2"))));
    }

    #[test]
    fn remembered_keeps_a_missing_secret_as_missing() {
        let inner = Arc::new(MemorySecrets::default());
        let store = Remembered::new(inner.clone());
        assert_eq!(store.get(ACCOUNT), Ok(None));

        inner.set(ACCOUNT, &secret("token-1")).unwrap();
        assert_eq!(store.get(ACCOUNT), Ok(None));

        store.forget();
        assert_eq!(store.get(ACCOUNT), Ok(Some(secret("token-1"))));
    }

    #[test]
    fn remembered_set_goes_through_and_is_remembered() {
        let inner = Arc::new(MemorySecrets::default());
        let store = Remembered::new(inner.clone());

        store.set(ACCOUNT, &secret("token-1")).unwrap();
        assert_eq!(inner.get(ACCOUNT), Ok(Some(secret("token-1"))));

        inner.set(ACCOUNT, &secret("token-2")).unwrap();
        assert_eq!(store.get(ACCOUNT), Ok(Some(secret("token-1"))));
    }

    #[test]
    fn remembered_get_after_set_returns_the_new_value() {
        let inner = Arc::new(MemorySecrets::with(ACCOUNT, "token-1"));
        let store = Remembered::new(inner);
        store.get(ACCOUNT).unwrap();

        store.set(ACCOUNT, &secret("token-2")).unwrap();

        assert_eq!(store.get(ACCOUNT), Ok(Some(secret("token-2"))));
    }

    /// Answers a read with what it held, then holds that answer until the test lets it go.
    struct HeldRead {
        inner: MemorySecrets,
        entered: Mutex<std::sync::mpsc::Sender<()>>,
        release: Mutex<std::sync::mpsc::Receiver<()>>,
    }

    impl SecretStore for HeldRead {
        fn get(&self, account: &str) -> Result<Option<Secret>, SecretError> {
            let seen = self.inner.get(account);
            self.entered.lock().unwrap().send(()).unwrap();
            let _ = self
                .release
                .lock()
                .unwrap()
                .recv_timeout(std::time::Duration::from_secs(2));
            seen
        }

        fn set(&self, account: &str, secret: &Secret) -> Result<(), SecretError> {
            self.inner.set(account, secret)
        }

        fn remove(&self, account: &str) -> Result<(), SecretError> {
            self.inner.remove(account)
        }
    }

    #[test]
    fn remembered_get_that_raced_a_set_does_not_bring_the_old_value_back() {
        let (entered_tx, entered_rx) = std::sync::mpsc::channel();
        let (release_tx, release_rx) = std::sync::mpsc::channel();
        let store = Remembered::new(Arc::new(HeldRead {
            inner: MemorySecrets::with(ACCOUNT, "token-1"),
            entered: Mutex::new(entered_tx),
            release: Mutex::new(release_rx),
        }));

        std::thread::scope(|scope| {
            let reading = scope.spawn(|| store.get(ACCOUNT));
            entered_rx
                .recv_timeout(std::time::Duration::from_secs(2))
                .unwrap();
            store.set(ACCOUNT, &secret("token-2")).unwrap();
            release_tx.send(()).unwrap();
            reading.join().unwrap().unwrap();
        });

        assert_eq!(store.get(ACCOUNT), Ok(Some(secret("token-2"))));
    }

    #[test]
    fn remembered_remove_goes_through_and_is_remembered_as_missing() {
        let inner = Arc::new(MemorySecrets::with(ACCOUNT, "token-1"));
        let store = Remembered::new(inner.clone());
        store.get(ACCOUNT).unwrap();

        store.remove(ACCOUNT).unwrap();
        assert_eq!(inner.get(ACCOUNT), Ok(None));

        inner.set(ACCOUNT, &secret("token-2")).unwrap();
        assert_eq!(store.get(ACCOUNT), Ok(None));
    }

    #[test]
    fn remembered_keeps_accounts_apart() {
        let inner = Arc::new(MemorySecrets::with(ACCOUNT, "token-1"));
        let store = Remembered::new(inner.clone());
        store.get(ACCOUNT).unwrap();

        inner
            .set("sam.lee@example.com", &secret("token-2"))
            .unwrap();

        assert_eq!(
            store.get("sam.lee@example.com"),
            Ok(Some(secret("token-2")))
        );
        assert_eq!(store.get(ACCOUNT), Ok(Some(secret("token-1"))));
    }

    #[test]
    fn remembered_does_not_keep_a_failed_read() {
        let store = Remembered::new(Arc::new(LockedOnce::new(ACCOUNT, "token-1")));

        assert_eq!(
            store.get(ACCOUNT),
            Err(SecretError::Keychain("The Keychain is locked".into()))
        );
        assert_eq!(store.get(ACCOUNT), Ok(Some(secret("token-1"))));
    }

    /// Writes a `set` of `held`, then holds that call until the test lets it go (or half a second passed).
    struct HeldSet {
        inner: MemorySecrets,
        held: &'static str,
        entered: Mutex<std::sync::mpsc::Sender<()>>,
        release: Mutex<std::sync::mpsc::Receiver<()>>,
    }

    impl SecretStore for HeldSet {
        fn get(&self, account: &str) -> Result<Option<Secret>, SecretError> {
            self.inner.get(account)
        }

        fn set(&self, account: &str, secret: &Secret) -> Result<(), SecretError> {
            self.inner.set(account, secret)?;
            if secret.expose() == self.held {
                self.entered.lock().unwrap().send(()).unwrap();
                let _ = self
                    .release
                    .lock()
                    .unwrap()
                    .recv_timeout(std::time::Duration::from_millis(500));
            }
            Ok(())
        }

        fn remove(&self, account: &str) -> Result<(), SecretError> {
            self.inner.remove(account)
        }
    }

    #[test]
    fn remembered_keeps_the_value_of_the_set_that_reached_the_store_last() {
        let (entered_tx, entered_rx) = std::sync::mpsc::channel();
        let (release_tx, release_rx) = std::sync::mpsc::channel();
        let inner = Arc::new(HeldSet {
            inner: MemorySecrets::default(),
            held: "token-1",
            entered: Mutex::new(entered_tx),
            release: Mutex::new(release_rx),
        });
        let store = Remembered::new(inner.clone());

        std::thread::scope(|scope| {
            let first = scope.spawn(|| store.set(ACCOUNT, &secret("token-1")));
            entered_rx
                .recv_timeout(std::time::Duration::from_secs(2))
                .unwrap();
            store.set(ACCOUNT, &secret("token-2")).unwrap();
            let _ = release_tx.send(());
            first.join().unwrap().unwrap();
        });

        assert_eq!(store.get(ACCOUNT), inner.get(ACCOUNT));
    }
}
