import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { Group, Row, settingsIndexProblems, type SettingsRow } from "../index";

const problemsOf = (page: ReactNode, rows: SettingsRow[]) => settingsIndexProblems(render(page).container, rows);

const BEHAVIOR: SettingsRow = { id: "behavior", title: "Behavior" };
const LANGUAGE: SettingsRow = { id: "language", title: "Language" };

describe("settingsIndexProblems", () => {
  it("reports nothing for a page that agrees with its rows", () => {
    const problems = problemsOf(
      <Group title="Behavior" anchor="behavior">
        <Row label="Language" anchor="language" />
      </Group>,
      [BEHAVIOR, LANGUAGE],
    );

    expect(problems).toEqual([]);
  });

  it("reads a group's title from its heading, not from the rows inside", () => {
    const problems = problemsOf(
      <Group title="Behavior" anchor="behavior">
        <Row label="Language" />
      </Group>,
      [BEHAVIOR],
    );

    expect(problems).toEqual([]);
  });

  it("names an anchor that has no entry", () => {
    const problems = problemsOf(
      <Group>
        <Row label="Language" anchor="language" />
        <Row label="Ghost" anchor="ghost" />
      </Group>,
      [LANGUAGE],
    );

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("ghost");
  });

  it("names an entry whose row is not rendered", () => {
    const problems = problemsOf(
      <Group>
        <Row label="Language" anchor="language" />
      </Group>,
      [LANGUAGE, { id: "missing", title: "Missing" }],
    );

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("missing");
  });

  it("names a row whose title differs from its label", () => {
    const problems = problemsOf(
      <Group>
        <Row label="Language" anchor="language" />
      </Group>,
      [{ id: "language", title: "Locale" }],
    );

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("language");
  });

  it("names an entry waiting under a row the page does not list", () => {
    const problems = problemsOf(
      <Group>
        <Row label="Language" anchor="language" />
      </Group>,
      [LANGUAGE, { id: "port", title: "Port", under: "nowhere" }],
    );

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("port");
  });

  it("names an anchor that is on the page twice", () => {
    const problems = problemsOf(
      <Group>
        <Row label="Language" anchor="language" />
        <Row label="Language" anchor="language" />
      </Group>,
      [LANGUAGE],
    );

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("language");
  });

  it("names a row id that is listed twice", () => {
    const problems = problemsOf(
      <Group>
        <Row label="Language" anchor="language" />
      </Group>,
      [LANGUAGE, LANGUAGE],
    );

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("language");
  });

  it("accepts an entry that is not rendered but waits under a listed row", () => {
    const problems = problemsOf(
      <Group>
        <Row label="Mode" anchor="mode" />
      </Group>,
      [
        { id: "mode", title: "Mode" },
        { id: "port", title: "Port", under: "mode" },
      ],
    );

    expect(problems).toEqual([]);
  });
});
