import { describe, expect, it } from "vitest";
import { nextTextSize, textSizeCommands } from "../index";

type Size = "small" | "medium" | "large";

function setup(current: Size | null, extra: { reset?: Size; texts?: Parameters<typeof textSizeCommands>[0]["texts"] } = {}) {
  const saved: string[] = [];
  const commands = textSizeCommands<Size>({
    current: () => current,
    save: (size) => saved.push(size),
    reset: extra.reset ?? "medium",
    texts: extra.texts,
  });
  const run = (id: string) => {
    void commands.find((command) => command.id === id)?.run();
  };
  return { commands, saved, run };
}

describe("textSizeCommands", () => {
  it("offers zoom.in, zoom.out and zoom.reset", () => {
    const { commands } = setup("medium");

    expect(commands.map((command) => command.id)).toEqual(["zoom.in", "zoom.out", "zoom.reset"]);
  });

  it("binds them to Mod+=, Mod+- and Mod+0", () => {
    const { commands } = setup("medium");

    expect(commands.map((command) => command.defaultBinding)).toEqual(["Mod+=", "Mod+-", "Mod+0"]);
  });

  it("repeats zoom in and out while the key is held, but not the reset", () => {
    const { commands } = setup("medium");

    expect(commands.map((command) => Boolean(command.repeatable))).toEqual([true, true, false]);
  });

  it("runs all of them above overlays", () => {
    const { commands } = setup("medium");

    expect(commands.every((command) => command.aboveOverlays === true)).toBe(true);
  });

  it("titles them in English by default", () => {
    const { commands } = setup("medium");

    expect(commands.map((command) => command.title)).toEqual(["Larger text", "Smaller text", "Default text size"]);
  });

  it("titles them with the texts an app passes", () => {
    const { commands } = setup("medium", { texts: { larger: "Groesser", smaller: "Kleiner", reset: "Standardgroesse" } });

    expect(commands.map((command) => command.title)).toEqual(["Groesser", "Kleiner", "Standardgroesse"]);
  });

  it("keeps the English title of a text an app does not pass", () => {
    const { commands } = setup("medium", { texts: { larger: "Groesser" } });

    expect(commands.map((command) => command.title)).toEqual(["Groesser", "Smaller text", "Default text size"]);
  });

  describe("zoom.in", () => {
    it("saves the next larger step", () => {
      const { saved, run } = setup("small");

      run("zoom.in");

      expect(saved).toEqual(["medium"]);
    });

    it("saves nothing at the largest step", () => {
      const { saved, run } = setup("large");

      run("zoom.in");

      expect(saved).toEqual([]);
    });
  });

  describe("zoom.out", () => {
    it("saves the next smaller step", () => {
      const { saved, run } = setup("large");

      run("zoom.out");

      expect(saved).toEqual(["medium"]);
    });

    it("saves nothing at the smallest step", () => {
      const { saved, run } = setup("small");

      run("zoom.out");

      expect(saved).toEqual([]);
    });
  });

  describe("zoom.reset", () => {
    it("saves the reset step", () => {
      const { saved, run } = setup("large", { reset: "medium" });

      run("zoom.reset");

      expect(saved).toEqual(["medium"]);
    });

    it("saves nothing when the reset step is already chosen", () => {
      const { saved, run } = setup("medium", { reset: "medium" });

      run("zoom.reset");

      expect(saved).toEqual([]);
    });
  });

  it("reads the current step when a command runs, not when the commands are made", () => {
    let current: Size = "small";
    const saved: string[] = [];
    const commands = textSizeCommands<Size>({ current: () => current, save: (size) => saved.push(size), reset: "medium" });
    const zoomIn = commands.find((command) => command.id === "zoom.in");

    current = "medium";
    void zoomIn?.run();

    expect(saved).toEqual(["large"]);
  });

  it("steps through the sizes an app passes", () => {
    const saved: string[] = [];
    const commands = textSizeCommands({
      current: () => "s",
      save: (size) => saved.push(size),
      reset: "m",
      sizes: [{ id: "xs" }, { id: "s" }, { id: "m" }, { id: "l" }],
    });

    void commands.find((command) => command.id === "zoom.in")?.run();
    void commands.find((command) => command.id === "zoom.out")?.run();

    expect(saved).toEqual(["m", "xs"]);
  });
});

describe("nextTextSize", () => {
  const sizes = [{ id: "small" }, { id: "medium" }, { id: "large" }];

  it("moves one step in either direction", () => {
    expect(nextTextSize(sizes, "medium", 1)).toBe("large");
    expect(nextTextSize(sizes, "medium", -1)).toBe("small");
  });

  it("stays at the ends", () => {
    expect(nextTextSize(sizes, "large", 1)).toBe("large");
    expect(nextTextSize(sizes, "small", -1)).toBe("small");
  });

  it("counts from the first step when the current one is unknown", () => {
    expect(nextTextSize(sizes, "huge", 1)).toBe("medium");
    expect(nextTextSize(sizes, "huge", -1)).toBe("small");
  });

  it("counts from the first step when there is no current one", () => {
    expect(nextTextSize(sizes, null, 1)).toBe("medium");
  });
});
