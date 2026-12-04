import { afterEach, describe, expect, it } from "vitest";
import { setTimeLocale, shortWhen, timeAgo } from "./../index";

afterEach(() => {
  setTimeLocale(undefined);
});

const now = new Date("2024-11-10T12:00:00Z");
const options = { now, timeZone: "UTC", locale: "en-GB" };

describe("timeAgo", () => {
  it("says just now for less than a minute", () => {
    expect(timeAgo("2024-11-10T11:59:30Z", options)).toBe("just now");
  });

  it("counts minutes under an hour", () => {
    expect(timeAgo("2024-11-10T11:55:00Z", options)).toBe("5 min ago");
  });

  it("counts hours under a day", () => {
    expect(timeAgo("2024-11-10T09:00:00Z", options)).toBe("3 h ago");
  });

  it("shows the short date from a day on", () => {
    expect(timeAgo("2024-11-03T09:00:00Z", options)).toBe("3 Nov");
    expect(timeAgo("2024-11-09T12:00:00Z", options)).toBe("9 Nov");
  });

  it("accepts a Date as well as an ISO string", () => {
    expect(timeAgo(new Date("2024-11-10T11:55:00Z"), options)).toBe("5 min ago");
    expect(timeAgo("2024-11-10T11:55:00Z", options)).toBe("5 min ago");
  });

  it("uses the given texts instead of the English words", () => {
    const texts = {
      justNow: "gerade eben",
      minutesAgo: (n: number) => `vor ${n} Min.`,
      hoursAgo: (n: number) => `vor ${n} Std.`,
    };
    expect(timeAgo("2024-11-10T11:59:50Z", { ...options, texts })).toBe("gerade eben");
    expect(timeAgo("2024-11-10T11:55:00Z", { ...options, texts })).toBe("vor 5 Min.");
    expect(timeAgo("2024-11-10T09:00:00Z", { ...options, texts })).toBe("vor 3 Std.");
  });
});

describe("setTimeLocale", () => {
  const earlier = "2024-11-03T09:00:00Z";
  const inZone = { now, timeZone: "UTC" };

  it("formats the date of timeAgo in the app's locale when the call passes none", () => {
    setTimeLocale("en-US");

    expect(timeAgo(earlier, inZone)).toBe("Nov 3");
  });

  it("formats the date of shortWhen in the app's locale when the call passes none", () => {
    setTimeLocale("en-US");

    expect(shortWhen(earlier, inZone)).toMatch(/^on Nov 3 at 09:00/);
  });

  it("lets a call's own locale win", () => {
    setTimeLocale("en-US");

    expect(timeAgo(earlier, { ...inZone, locale: "en-GB" })).toBe("3 Nov");
  });

  it("goes back to the webview's locale when reset", () => {
    setTimeLocale("en-US");
    setTimeLocale(undefined);

    expect(timeAgo(earlier, { ...inZone, locale: undefined })).toBe(new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(earlier)));
  });
});

describe("shortWhen", () => {
  it("says just now and minutes like timeAgo", () => {
    expect(shortWhen("2024-11-10T11:59:30Z", options)).toBe("just now");
    expect(shortWhen("2024-11-10T11:55:00Z", options)).toBe("5 min ago");
  });

  it("shows the clock time for earlier today", () => {
    expect(shortWhen("2024-11-10T09:05:00Z", options)).toBe("at 09:05");
  });

  it("says yesterday with the clock time", () => {
    expect(shortWhen("2024-11-09T08:30:00Z", options)).toBe("yesterday at 08:30");
  });

  it("says yesterday across midnight even when less than 24 hours passed", () => {
    const afterMidnight = { ...options, now: new Date("2024-11-10T01:00:00Z") };
    expect(shortWhen("2024-11-09T23:00:00Z", afterMidnight)).toBe("yesterday at 23:00");
  });

  it("shows the short date and the clock time for earlier days", () => {
    expect(shortWhen("2024-11-03T09:12:00Z", options)).toBe("on 3 Nov at 09:12");
  });

  it("counts the day boundary in the given time zone", () => {
    const sameInstant = { now: new Date("2024-11-10T10:00:00Z"), locale: "en-GB" };
    expect(shortWhen("2024-11-09T23:00:00Z", { ...sameInstant, timeZone: "UTC" })).toBe("yesterday at 23:00");
    expect(shortWhen("2024-11-09T23:00:00Z", { ...sameInstant, timeZone: "Pacific/Auckland" })).toBe("at 12:00");
  });

  it("accepts a Date as well as an ISO string", () => {
    expect(shortWhen(new Date("2024-11-10T09:05:00Z"), options)).toBe("at 09:05");
  });

  it("uses the given texts instead of the English words", () => {
    const texts = {
      at: (time: string) => `um ${time}`,
      yesterdayAt: (time: string) => `gestern um ${time}`,
      onDayAt: (day: string, time: string) => `am ${day} um ${time}`,
    };
    expect(shortWhen("2024-11-10T09:05:00Z", { ...options, texts })).toBe("um 09:05");
    expect(shortWhen("2024-11-09T08:30:00Z", { ...options, texts })).toBe("gestern um 08:30");
    expect(shortWhen("2024-11-03T09:12:00Z", { ...options, texts })).toBe("am 3 Nov um 09:12");
  });
});
