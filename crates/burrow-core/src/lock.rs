//! Lock access that survives poisoning. The apps let panics unwind, so a panic while a guard is held
//! poisons the lock, and an `unwrap()` on every later access would turn one failed command into a broken
//! app. Use these for values that are updated in a single call and so stay consistent after such a panic.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{
    Condvar, Mutex, MutexGuard, PoisonError, RwLock, RwLockReadGuard, RwLockWriteGuard,
};

/// Clears a busy flag ("syncing", "starting") when dropped, so a step that returns early or panics never
/// leaves it set: `let _busy = ClearOnDrop(&self.syncing);` right after setting it.
pub struct ClearOnDrop<'a>(pub &'a AtomicBool);

impl Drop for ClearOnDrop<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

pub trait MutexExt<T> {
    fn lock_unpoisoned(&self) -> MutexGuard<'_, T>;
}

impl<T> MutexExt<T> for Mutex<T> {
    fn lock_unpoisoned(&self) -> MutexGuard<'_, T> {
        self.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

pub trait RwLockExt<T> {
    fn read_unpoisoned(&self) -> RwLockReadGuard<'_, T>;
    fn write_unpoisoned(&self) -> RwLockWriteGuard<'_, T>;
}

impl<T> RwLockExt<T> for RwLock<T> {
    fn read_unpoisoned(&self) -> RwLockReadGuard<'_, T> {
        self.read().unwrap_or_else(PoisonError::into_inner)
    }

    fn write_unpoisoned(&self) -> RwLockWriteGuard<'_, T> {
        self.write().unwrap_or_else(PoisonError::into_inner)
    }
}

/// Waits on a `Condvar` that a panic may have poisoned through its mutex, as the guards above do.
pub trait CondvarExt {
    fn wait_unpoisoned<'a, T>(&self, guard: MutexGuard<'a, T>) -> MutexGuard<'a, T>;
    /// Waits until `condition` is false (one flight per target: wait while a scan runs).
    fn wait_while_unpoisoned<'a, T, F>(
        &self,
        guard: MutexGuard<'a, T>,
        condition: F,
    ) -> MutexGuard<'a, T>
    where
        F: FnMut(&mut T) -> bool;
}

impl CondvarExt for Condvar {
    fn wait_unpoisoned<'a, T>(&self, guard: MutexGuard<'a, T>) -> MutexGuard<'a, T> {
        self.wait(guard).unwrap_or_else(PoisonError::into_inner)
    }

    fn wait_while_unpoisoned<'a, T, F>(
        &self,
        guard: MutexGuard<'a, T>,
        condition: F,
    ) -> MutexGuard<'a, T>
    where
        F: FnMut(&mut T) -> bool,
    {
        self.wait_while(guard, condition)
            .unwrap_or_else(PoisonError::into_inner)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;

    fn poison_mutex(m: &Arc<Mutex<Vec<i32>>>) {
        let m = Arc::clone(m);
        let joined = std::thread::spawn(move || {
            let mut guard = m.lock().unwrap();
            guard.push(2);
            panic!("poison");
        })
        .join();
        assert!(joined.is_err());
    }

    fn poison_rwlock(l: &Arc<RwLock<Vec<i32>>>) {
        let l = Arc::clone(l);
        let joined = std::thread::spawn(move || {
            let mut guard = l.write().unwrap();
            guard.push(2);
            panic!("poison");
        })
        .join();
        assert!(joined.is_err());
    }

    #[test]
    fn lock_unpoisoned_returns_data_after_a_panic() {
        let m = Arc::new(Mutex::new(vec![1]));
        poison_mutex(&m);
        assert!(m.is_poisoned());
        assert_eq!(*m.lock_unpoisoned(), vec![1, 2]);
    }

    #[test]
    fn read_unpoisoned_returns_data_after_a_panic() {
        let l = Arc::new(RwLock::new(vec![1]));
        poison_rwlock(&l);
        assert!(l.is_poisoned());
        assert_eq!(*l.read_unpoisoned(), vec![1, 2]);
    }

    #[test]
    fn write_unpoisoned_allows_mutation_after_a_panic() {
        let l = Arc::new(RwLock::new(vec![1]));
        poison_rwlock(&l);
        l.write_unpoisoned().push(3);
        assert_eq!(*l.read_unpoisoned(), vec![1, 2, 3]);
    }

    type Flag = Arc<(Mutex<bool>, Condvar)>;

    fn poisoned_flag() -> Flag {
        let flag: Flag = Arc::new((Mutex::new(false), Condvar::new()));
        let shared = Arc::clone(&flag);
        let joined = std::thread::spawn(move || {
            let _guard = shared.0.lock().unwrap();
            panic!("poison");
        })
        .join();
        assert!(joined.is_err());
        assert!(flag.0.is_poisoned());
        flag
    }

    fn raise(flag: &Flag) {
        *flag.0.lock_unpoisoned() = true;
        flag.1.notify_all();
    }

    #[test]
    fn wait_unpoisoned_wakes_with_a_guard_on_a_poisoned_mutex() {
        let flag = poisoned_flag();
        let waiter = {
            let flag = Arc::clone(&flag);
            std::thread::spawn(move || {
                let mut guard = flag.0.lock_unpoisoned();
                while !*guard {
                    guard = flag.1.wait_unpoisoned(guard);
                }
                *guard
            })
        };

        raise(&flag);

        assert!(waiter.join().unwrap());
    }

    #[test]
    fn wait_while_unpoisoned_returns_once_the_condition_turns_false() {
        let flag = poisoned_flag();
        let waiter = {
            let flag = Arc::clone(&flag);
            std::thread::spawn(move || {
                let guard = flag.0.lock_unpoisoned();
                let guard = flag.1.wait_while_unpoisoned(guard, |raised| !*raised);
                *guard
            })
        };

        raise(&flag);

        assert!(waiter.join().unwrap());
    }

    #[test]
    fn wait_while_unpoisoned_does_not_wait_when_the_condition_is_already_false() {
        let flag: Flag = Arc::new((Mutex::new(true), Condvar::new()));
        let guard = flag.0.lock_unpoisoned();

        let guard = flag.1.wait_while_unpoisoned(guard, |raised| !*raised);

        assert!(*guard);
    }

    #[test]
    fn a_busy_flag_is_cleared_when_its_task_panics() {
        let busy = AtomicBool::new(true);

        let outcome = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let _busy = ClearOnDrop(&busy);
            panic!("task failed");
        }));

        assert!(outcome.is_err());
        assert!(!busy.load(Ordering::SeqCst));
    }

    #[test]
    fn a_busy_flag_is_cleared_when_its_function_returns_early() {
        fn sync(busy: &AtomicBool, fail: bool) -> Result<(), &'static str> {
            busy.store(true, Ordering::SeqCst);
            let _busy = ClearOnDrop(busy);
            if fail {
                return Err("offline");
            }
            Ok(())
        }
        let busy = AtomicBool::new(false);

        assert_eq!(sync(&busy, true), Err("offline"));
        assert!(!busy.load(Ordering::SeqCst));

        assert_eq!(sync(&busy, false), Ok(()));
        assert!(!busy.load(Ordering::SeqCst));
    }

    #[test]
    fn a_busy_flag_stays_set_while_its_guard_lives() {
        let busy = AtomicBool::new(true);

        let guard = ClearOnDrop(&busy);

        assert!(busy.load(Ordering::SeqCst));
        drop(guard);
        assert!(!busy.load(Ordering::SeqCst));
    }

    #[test]
    fn healthy_locks_behave_normally() {
        let m = Mutex::new(5);
        *m.lock_unpoisoned() += 1;
        assert_eq!(*m.lock_unpoisoned(), 6);

        let l = RwLock::new(5);
        *l.write_unpoisoned() += 1;
        assert_eq!(*l.read_unpoisoned(), 6);
    }
}
