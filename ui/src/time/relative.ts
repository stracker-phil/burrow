import { textsOf } from "../texts";

export interface RelativeTimeTexts {
  justNow: string;
  minutesAgo: (minutes: number) => string;
  hoursAgo: (hours: number) => string;
  /** Today, with the clock time. */
  at: (time: string) => string;
  yesterdayAt: (time: string) => string;
  /** An earlier day, with its short date ("3 Nov") and the clock time. */
  onDayAt: (day: string, time: string) => string;
  /** A time that is not one (an empty or unreadable timestamp). */
  unknown: string;
}

const TEXTS: RelativeTimeTexts = {
  justNow: "just now",
  minutesAgo: (minutes) => `${minutes} min ago`,
  hoursAgo: (hours) => `${hours} h ago`,
  at: (time) => `at ${time}`,
  yesterdayAt: (time) => `yesterday at ${time}`,
  onDayAt: (day, time) => `on ${day} at ${time}`,
  unknown: "—",
};

export interface RelativeTimeOptions {
  /** The moment to measure from; now by default. */
  now?: Date;
  /** The IANA zone whose days count (the owner's, from Rust); the Mac's by default. */
  timeZone?: string;
  /** The locale for dates and times; `setTimeLocale`'s, else the webview's. */
  locale?: string;
  texts?: Partial<RelativeTimeTexts>;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

let appLocale: string | undefined;

/** The locale `timeAgo` and `shortWhen` format in when a call passes none: the app's own, set once at startup,
 *  so dates don't follow the webview's language. `undefined` goes back to the webview's. */
export function setTimeLocale(locale: string | undefined): void {
  appLocale = locale;
}

function format(options: Intl.DateTimeFormatOptions, { locale = appLocale, timeZone }: RelativeTimeOptions): Intl.DateTimeFormat {
  const key = JSON.stringify([options, locale, timeZone]);
  let found = formatters.get(key);
  if (!found) {
    found = new Intl.DateTimeFormat(locale, { ...options, timeZone });
    formatters.set(key, found);
  }
  return found;
}

/** The calendar day of a moment in the zone, as a day count, so days can be compared and counted back. */
function dayNumber(at: Date, options: RelativeTimeOptions): number {
  const parts = format({ year: "numeric", month: "numeric", day: "numeric" }, { timeZone: options.timeZone, locale: "en-US" }).formatToParts(at);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(part("year"), part("month") - 1, part("day")) / 86_400_000;
}

const minutesSince = (at: Date, now: Date) => Math.floor((now.getTime() - at.getTime()) / 60_000);

const isTime = (at: Date) => Number.isFinite(at.getTime());

/** A short date, with the year when it is not the year of `now` ("3 Nov", "3 Nov 2024"). */
function shortDate(at: Date, now: Date, options: RelativeTimeOptions): string {
  const year = (moment: Date) => format({ year: "numeric" }, { timeZone: options.timeZone, locale: "en-US" }).format(moment);
  const withYear = year(at) !== year(now);
  return format(withYear ? { day: "numeric", month: "short", year: "numeric" } : { day: "numeric", month: "short" }, options).format(at);
}

/** How long ago a moment was: "just now", "5 min ago", "3 h ago", then its short date ("3 Nov", with the year
 *  for another year); `texts.unknown` for a time that does not parse. */
export function timeAgo(when: string | Date, options: RelativeTimeOptions = {}): string {
  const texts = textsOf(TEXTS, options.texts);
  const at = new Date(when);
  if (!isTime(at)) return texts.unknown;
  const now = options.now ?? new Date();
  const minutes = minutesSince(at, now);
  if (minutes < 1) return texts.justNow;
  if (minutes < 60) return texts.minutesAgo(minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return texts.hoursAgo(hours);
  return shortDate(at, now, options);
}

/** When something happened, short enough for a status line: "just now", "5 min ago", "at 14:02", "yesterday at
 *  09:12", "on 3 Nov at 09:12" (with the year for another year); days by the calendar of `timeZone`;
 *  `texts.unknown` for a time that does not parse. */
export function shortWhen(when: string | Date, options: RelativeTimeOptions = {}): string {
  const texts = textsOf(TEXTS, options.texts);
  const at = new Date(when);
  if (!isTime(at)) return texts.unknown;
  const now = options.now ?? new Date();
  const minutes = minutesSince(at, now);
  if (minutes < 1) return texts.justNow;
  if (minutes < 60) return texts.minutesAgo(minutes);
  const time = format({ hour: "2-digit", minute: "2-digit" }, options).format(at);
  const daysBack = dayNumber(now, options) - dayNumber(at, options);
  if (daysBack === 0) return texts.at(time);
  if (daysBack === 1) return texts.yesterdayAt(time);
  return texts.onDayAt(shortDate(at, now, options), time);
}

export interface TimeFromNowTexts {
  justNow: string;
  /** A span in the past: "5 min ago". */
  ago: (span: string) => string;
  /** A span ahead: "in 5 min". */
  ahead: (span: string) => string;
  minutes: (count: number) => string;
  hours: (count: number) => string;
  days: (count: number) => string;
  months: (count: number) => string;
  /** Years with one decimal where it is not zero ("1.5"). */
  years: (count: string) => string;
  /** A time that is not one (an empty or unreadable timestamp). */
  unknown: string;
}

const FROM_NOW_TEXTS: TimeFromNowTexts = {
  justNow: "just now",
  ago: (span) => `${span} ago`,
  ahead: (span) => `in ${span}`,
  minutes: (count) => `${count} min`,
  hours: (count) => `${count} h`,
  days: (count) => `${count} d`,
  months: (count) => `${count} mo`,
  years: (count) => `${count} y`,
  unknown: "—",
};

const SECONDS = { minute: 60, hour: 3_600, day: 86_400 } as const;

/** The span between a moment and now in steps without dates, rounded: under 45 s "just now", then minutes,
 *  hours, days (up to 45), months (30 days) and years, before or ahead of now ("3 d ago", "in 2 h"); a span
 *  that rounds up to the next unit is told in that unit ("1 h", not "60 min"). `texts.unknown` for a time
 *  that does not parse. */
export function timeFromNow(
  when: string | Date,
  options: { now?: Date; texts?: Partial<TimeFromNowTexts> } = {},
): string {
  const texts = textsOf(FROM_NOW_TEXTS, options.texts);
  const seconds = Math.round((new Date(when).getTime() - (options.now ?? new Date()).getTime()) / 1000);
  if (!Number.isFinite(seconds)) return texts.unknown;
  const span = Math.abs(seconds);
  if (span < 45) return texts.justNow;
  const { minute, hour, day } = SECONDS;
  const minutes = Math.round(span / minute);
  const hours = Math.round(span / hour);
  const days = Math.round(span / day);
  const months = Math.round(span / (day * 30));
  const text =
    minutes < 60 ? texts.minutes(minutes)
    : hours < 24 ? texts.hours(hours)
    : days < 45 ? texts.days(days)
    : months < 12 ? texts.months(months)
    : texts.years(Math.max(1, span / (day * 365)).toFixed(1).replace(/\.0$/, ""));
  return seconds > 0 ? texts.ahead(text) : texts.ago(text);
}
