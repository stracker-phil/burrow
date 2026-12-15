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
}

const TEXTS: RelativeTimeTexts = {
  justNow: "just now",
  minutesAgo: (minutes) => `${minutes} min ago`,
  hoursAgo: (hours) => `${hours} h ago`,
  at: (time) => `at ${time}`,
  yesterdayAt: (time) => `yesterday at ${time}`,
  onDayAt: (day, time) => `on ${day} at ${time}`,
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

/** How long ago a moment was: "just now", "5 min ago", "3 h ago", then its short date ("3 Nov"). */
export function timeAgo(when: string | Date, options: RelativeTimeOptions = {}): string {
  const texts = textsOf(TEXTS, options.texts);
  const at = new Date(when);
  const minutes = minutesSince(at, options.now ?? new Date());
  if (minutes < 1) return texts.justNow;
  if (minutes < 60) return texts.minutesAgo(minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return texts.hoursAgo(hours);
  return format({ day: "numeric", month: "short" }, options).format(at);
}

/** When something happened, short enough for a status line: "just now", "5 min ago", "at 14:02", "yesterday at
 *  09:12", "on 3 Nov at 09:12"; days by the calendar of `timeZone`. */
export function shortWhen(when: string | Date, options: RelativeTimeOptions = {}): string {
  const texts = textsOf(TEXTS, options.texts);
  const at = new Date(when);
  const now = options.now ?? new Date();
  const minutes = minutesSince(at, now);
  if (minutes < 1) return texts.justNow;
  if (minutes < 60) return texts.minutesAgo(minutes);
  const time = format({ hour: "2-digit", minute: "2-digit" }, options).format(at);
  const daysBack = dayNumber(now, options) - dayNumber(at, options);
  if (daysBack === 0) return texts.at(time);
  if (daysBack === 1) return texts.yesterdayAt(time);
  return texts.onDayAt(format({ day: "numeric", month: "short" }, options).format(at), time);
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
};

const SECONDS = { minute: 60, hour: 3_600, day: 86_400 } as const;

/** The span between a moment and now in steps without dates, rounded: under 45 s "just now", then minutes,
 *  hours, days (up to 45), months (30 days) and years, before or ahead of now ("3 d ago", "in 2 h"). */
export function timeFromNow(
  when: string | Date,
  options: { now?: Date; texts?: Partial<TimeFromNowTexts> } = {},
): string {
  const texts = textsOf(FROM_NOW_TEXTS, options.texts);
  const seconds = Math.round((new Date(when).getTime() - (options.now ?? new Date()).getTime()) / 1000);
  const span = Math.abs(seconds);
  if (span < 45) return texts.justNow;
  const { minute, hour, day } = SECONDS;
  const text =
    span < hour ? texts.minutes(Math.round(span / minute))
    : span < day ? texts.hours(Math.round(span / hour))
    : span < day * 45 ? texts.days(Math.round(span / day))
    : span < day * 365 ? texts.months(Math.round(span / (day * 30)))
    : texts.years((span / (day * 365)).toFixed(1).replace(/\.0$/, ""));
  return seconds > 0 ? texts.ahead(text) : texts.ago(text);
}
