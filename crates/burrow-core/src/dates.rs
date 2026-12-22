//! Dates and times written by macOS (`NSDateFormatter`) for a locale: the Mac's own (System Settings →
//! General → Language & Region, its 24-hour choice included) or one named by identifier. Each form is an ICU
//! template (`yMMMd`, `jmm`, `EEEEMMMMd`) the formatter adapts to the locale's order, punctuation and clock.
//! Times are wall-clock times: the app converts to the Mac's time zone first (`DateTime<Local>::naive_local`).
//!
//! An app's tests format in a named locale (`DateLocale::named("en_GB")`), so their text does not depend on
//! the machine's region.

use chrono::NaiveDateTime;
use objc2::rc::{Retained, autoreleasepool};
use objc2_foundation::{NSDate, NSDateFormatter, NSLocale, NSString, NSTimeZone};

/// The locale dates are written in.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DateLocale {
    /// `None` is the Mac's current locale, which follows changes in System Settings.
    id: Option<String>,
}

impl DateLocale {
    /// The Mac's locale.
    pub fn system() -> Self {
        Self { id: None }
    }

    /// A locale by identifier as macOS or BCP 47 writes it: `de_AT`, `en-GB`, `en_US@rg=atzzzz`.
    pub fn named(id: &str) -> Self {
        Self {
            id: Some(id.trim().replace('-', "_")),
        }
    }

    /// English names in the Mac's region: its order, punctuation and clock with English month and weekday
    /// names, for an app whose texts are English.
    pub fn english_in_system_region() -> Self {
        Self::named(&english_in(&system_identifier()))
    }

    /// `at` in the form `template` takes in this locale: `yMMMd` is `Nov 7, 2026` in `en_US` and
    /// `7 Nov 2026` in `en_GB`.
    pub fn format(&self, at: NaiveDateTime, template: &str) -> String {
        autoreleasepool(|_| {
            let formatter = NSDateFormatter::new();
            formatter.setLocale(Some(&self.ns_locale()));
            formatter.setTimeZone(Some(&NSTimeZone::timeZoneForSecondsFromGMT(0)));
            formatter.setLocalizedDateFormatFromTemplate(&NSString::from_str(template));
            let seconds = at.and_utc().timestamp_millis() as f64 / 1000.0;
            formatter
                .stringFromDate(&NSDate::dateWithTimeIntervalSince1970(seconds))
                .to_string()
        })
    }

    /// The pattern `template` becomes in this locale (`yMMMd` is `MMM d, y` in `en_US`).
    pub fn pattern(&self, template: &str) -> Option<String> {
        autoreleasepool(|_| {
            NSDateFormatter::dateFormatFromTemplate_options_locale(
                &NSString::from_str(template),
                0,
                Some(&self.ns_locale()),
            )
            .map(|pattern| pattern.to_string())
        })
    }

    /// Whether a date with day and month reads day first in this locale; month first where the locale
    /// gives no pattern.
    pub fn date_order(&self) -> DateOrder {
        self.pattern("yMMMd")
            .map_or(DateOrder::MonthFirst, |pattern| {
                DateOrder::of_pattern(&pattern)
            })
    }

    fn ns_locale(&self) -> Retained<NSLocale> {
        match &self.id {
            Some(id) => NSLocale::localeWithLocaleIdentifier(&NSString::from_str(id)),
            None => NSLocale::autoupdatingCurrentLocale(),
        }
    }
}

/// The Mac's locale identifier (`de_AT`, `en_US@rg=atzzzz`).
pub fn system_identifier() -> String {
    autoreleasepool(|_| NSLocale::currentLocale().localeIdentifier().to_string())
}

/// The locale that writes English in the region of `identifier`, its options kept: `de_AT@hours=h23` is
/// `en_AT@hours=h23`; plain `en` without a region.
pub fn english_in(identifier: &str) -> String {
    match identifier.split_once('_') {
        Some((_, region)) => format!("en_{region}"),
        None => "en".into(),
    }
}

/// Whether a date reads `Oct 21, 2026` or `21 Oct 2026`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DateOrder {
    MonthFirst,
    DayFirst,
}

impl DateOrder {
    /// Day first when the pattern's day comes before its month; quoted literals (`'de'`) are skipped.
    pub fn of_pattern(pattern: &str) -> Self {
        let unquoted: String = pattern.split('\'').step_by(2).collect();
        match (unquoted.find('d'), unquoted.find(['M', 'L'])) {
            (Some(d), Some(m)) if d < m => Self::DayFirst,
            _ => Self::MonthFirst,
        }
    }
}

#[cfg(test)]
mod tests {
    use chrono::NaiveDate;

    use super::*;

    fn at(hour: u32, minute: u32) -> NaiveDateTime {
        NaiveDate::from_ymd_opt(2026, 11, 7)
            .unwrap()
            .and_hms_opt(hour, minute, 0)
            .unwrap()
    }

    #[test]
    fn a_template_follows_the_named_locales_order() {
        assert_eq!(
            DateLocale::named("en_US").format(at(9, 5), "yMMMd"),
            "Nov 7, 2026"
        );
        assert_eq!(
            DateLocale::named("en_GB").format(at(9, 5), "yMMMd"),
            "7 Nov 2026"
        );
        assert_eq!(
            DateLocale::named("en-GB").format(at(9, 5), "yMMMd"),
            "7 Nov 2026"
        );
    }

    #[test]
    fn a_time_is_the_wall_clock_time_in_the_locales_clock() {
        assert_eq!(
            DateLocale::named("en_GB").format(at(14, 30), "jmm"),
            "14:30"
        );
        assert!(
            DateLocale::named("en_US")
                .format(at(14, 30), "jmm")
                .starts_with("2:30"),
        );
    }

    #[test]
    fn names_come_in_the_locales_language() {
        assert_eq!(
            DateLocale::named("de_AT").format(at(9, 5), "EEEE"),
            "Samstag"
        );
        assert_eq!(
            DateLocale::named("en_AT").format(at(9, 5), "EEEE"),
            "Saturday"
        );
    }

    #[test]
    fn the_date_order_comes_from_the_locales_pattern() {
        assert_eq!(
            DateLocale::named("en_US").date_order(),
            DateOrder::MonthFirst
        );
        assert_eq!(DateLocale::named("de_AT").date_order(), DateOrder::DayFirst);
        assert_eq!(
            DateLocale::named("en_US").pattern("yMMMd").as_deref(),
            Some("MMM d, y")
        );
    }

    #[test]
    fn the_macs_locale_writes_a_date() {
        assert!(!DateLocale::system().format(at(9, 5), "yMMMd").is_empty());
        assert!(!system_identifier().is_empty());
        assert!(
            DateLocale::english_in_system_region()
                .format(at(9, 5), "MMMM")
                .starts_with("November")
        );
    }

    #[test]
    fn a_pattern_reads_day_first_when_the_day_precedes_the_month() {
        for (pattern, expected) in [
            ("MMM d, y", DateOrder::MonthFirst),
            ("d. MMM y", DateOrder::DayFirst),
            ("d MMM y", DateOrder::DayFirst),
            ("d 'de' MMM 'de' y", DateOrder::DayFirst),
            ("y年M月d日", DateOrder::MonthFirst),
            ("y", DateOrder::MonthFirst),
        ] {
            assert_eq!(DateOrder::of_pattern(pattern), expected, "{pattern}");
        }
    }

    #[test]
    fn english_in_keeps_the_region_and_its_options() {
        for (identifier, expected) in [
            ("de_AT", "en_AT"),
            ("de_AT@hours=h23", "en_AT@hours=h23"),
            (
                "fr_CH@calendar=gregorian;hours=h12",
                "en_CH@calendar=gregorian;hours=h12",
            ),
            ("zh-Hans_CN", "en_CN"),
            ("de", "en"),
            ("", "en"),
        ] {
            assert_eq!(english_in(identifier), expected, "{identifier:?}");
        }
    }
}
