import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { ACCENT_HUES, accentHueToken, accentHueTokens, AccentRow, SYSTEM_ACCENT, type AccentRowProps } from "../index";

type HarnessProps = Partial<Omit<AccentRowProps, "value">> & { initial?: string | null };

function Harness({ initial = "blue", onChange, ...rest }: HarnessProps) {
  const [value, setValue] = useState<string | null>(initial);
  return (
    <>
      <button type="button">Before</button>
      <AccentRow
        value={value}
        onChange={(next) => {
          setValue(next);
          onChange?.(next);
        }}
        {...rest}
      />
      <button type="button">After</button>
    </>
  );
}

const swatches = () => within(screen.getByRole("radiogroup", { name: "Accent color" })).getAllByRole("radio");
const names = () => swatches().map((swatch) => swatch.getAttribute("aria-label"));
const swatch = (name: string) => screen.getByRole("radio", { name });

describe("AccentRow", () => {
  describe("swatches", () => {
    it("starts with System, then the nine hues in the order macOS lists them", () => {
      render(<Harness />);

      expect(names()).toEqual(["System", "Orange", "Gold", "Red", "Magenta", "Purple", "Indigo", "Blue", "Teal", "Graphite"]);
    });

    it("shows the System swatch once when the app's hues already hold it", () => {
      render(<Harness initial={SYSTEM_ACCENT} hues={[SYSTEM_ACCENT, "teal", "gold"]} />);

      expect(names()).toEqual(["System", "Teal", "Gold"]);
      expect(swatches().filter((radio) => radio.getAttribute("aria-checked") === "true")).toHaveLength(1);
    });

    it("leaves System out with withSystem={false}", () => {
      render(<Harness withSystem={false} />);

      expect(names()).toEqual(ACCENT_HUES.map((hue) => hue[0].toUpperCase() + hue.slice(1)));
    });

    it("offers the hues it is given", () => {
      render(<Harness hues={["teal", "rose"]} />);

      expect(names()).toEqual(["System", "Teal", "Rose"]);
    });

    it("checks the chosen swatch", () => {
      render(<Harness initial="teal" />);

      expect(swatch("Teal")).toHaveAttribute("aria-checked", "true");
      expect(swatch("Blue")).toHaveAttribute("aria-checked", "false");
    });

    it("checks System for the system accent", () => {
      render(<Harness initial={SYSTEM_ACCENT} />);

      expect(swatch("System")).toHaveAttribute("aria-checked", "true");
    });

    it("checks none while the settings load", () => {
      render(<Harness initial={null} />);

      expect(swatches().filter((item) => item.getAttribute("aria-checked") === "true")).toEqual([]);
    });

    it("takes a swatch's background from the app's hue token", () => {
      render(<Harness />);

      expect(swatch("Teal").style.background).toBe("var(--accent-hue-teal)");
      expect(swatch("Orange").style.background).toBe("var(--accent-hue-orange)");
    });

    it("tells its name as a tooltip", () => {
      render(<Harness />);

      expect(swatch("Teal")).toHaveAttribute("title", "Teal");
    });

    it("hands the hue of a clicked swatch to onChange", async () => {
      const onChange = vi.fn();
      render(<Harness onChange={onChange} />);

      await userEvent.click(swatch("Teal"));

      expect(onChange).toHaveBeenCalledWith("teal");
    });

    it("hands the system accent for System", async () => {
      const onChange = vi.fn();
      render(<Harness onChange={onChange} />);

      await userEvent.click(swatch("System"));

      expect(onChange).toHaveBeenCalledWith(SYSTEM_ACCENT);
    });
  });

  describe("names", () => {
    it("override the accessible names of swatches and System", () => {
      render(<Harness names={{ teal: "Petrol", system: "Automatisch" }} />);

      expect(swatch("Petrol")).toHaveAttribute("aria-checked", "false");
      expect(swatch("Automatisch")).toBeInTheDocument();
      expect(screen.queryByRole("radio", { name: "Teal" })).not.toBeInTheDocument();
      expect(swatch("Blue")).toBeInTheDocument();
    });

    it("still hand over the hue", async () => {
      const onChange = vi.fn();
      render(<Harness names={{ teal: "Petrol" }} onChange={onChange} />);

      await userEvent.click(swatch("Petrol"));

      expect(onChange).toHaveBeenCalledWith("teal");
    });
  });

  describe("labels", () => {
    it("override the accessible names of swatches and System", () => {
      render(<Harness labels={{ teal: "Petrol", system: "Automatisch" }} />);

      expect(swatch("Petrol")).toHaveAttribute("aria-checked", "false");
      expect(swatch("Automatisch")).toBeInTheDocument();
      expect(screen.queryByRole("radio", { name: "Teal" })).not.toBeInTheDocument();
      expect(swatch("Blue")).toBeInTheDocument();
    });

    it("win over names when both are given", () => {
      render(<Harness labels={{ teal: "Petrol" }} names={{ teal: "Türkis", blue: "Azur" }} />);

      expect(swatch("Petrol")).toBeInTheDocument();
      expect(screen.queryByRole("radio", { name: "Türkis" })).not.toBeInTheDocument();
      expect(screen.queryByRole("radio", { name: "Azur" })).not.toBeInTheDocument();
    });
  });

  describe("row", () => {
    it("is named Accent color, or by the label prop", () => {
      render(<Harness label="Highlight" description="Used for selections" />);

      expect(screen.getByRole("radiogroup", { name: "Highlight" })).toBeInTheDocument();
      expect(screen.getByText("Used for selections")).toBeInTheDocument();
    });

    it("takes its name from the app's texts", () => {
      render(<Harness texts={{ accent: "Akzentfarbe", systemAccent: "System-Akzent" }} />);

      expect(within(screen.getByRole("radiogroup", { name: "Akzentfarbe" })).getByRole("radio", { name: "System-Akzent" })).toBeInTheDocument();
    });
  });

  describe("keys", () => {
    it("is one tab stop, landing on the chosen swatch", async () => {
      const user = userEvent.setup();
      render(<Harness initial="teal" />);

      await user.tab();
      await user.tab();
      expect(swatch("Teal")).toHaveFocus();

      await user.tab();
      expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
    });

    it("lands on the first swatch while none is chosen", async () => {
      const user = userEvent.setup();
      render(<Harness initial={null} />);

      await user.tab();
      await user.tab();

      expect(swatch("System")).toHaveFocus();
    });

    it("moves to the next swatch on an arrow and chooses it", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<Harness initial="teal" onChange={onChange} />);
      await user.tab();
      await user.tab();

      await user.keyboard("{ArrowRight}");

      expect(swatch("Graphite")).toHaveFocus();
      expect(onChange).toHaveBeenCalledWith("graphite");
    });

    it("moves to the previous swatch on the opposite arrow", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<Harness initial="teal" onChange={onChange} />);
      await user.tab();
      await user.tab();

      await user.keyboard("{ArrowLeft}");

      expect(swatch("Blue")).toHaveFocus();
      expect(onChange).toHaveBeenCalledWith("blue");
    });

    it("wraps from the last swatch to System", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<Harness initial="graphite" onChange={onChange} />);
      await user.tab();
      await user.tab();

      await user.keyboard("{ArrowRight}");

      expect(swatch("System")).toHaveFocus();
      expect(onChange).toHaveBeenCalledWith(SYSTEM_ACCENT);
    });

    it("wraps from System to the last swatch", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<Harness initial={SYSTEM_ACCENT} onChange={onChange} />);
      await user.tab();
      await user.tab();

      await user.keyboard("{ArrowLeft}");

      expect(swatch("Graphite")).toHaveFocus();
      expect(onChange).toHaveBeenCalledWith("graphite");
    });

    it("wraps between the ends without System too", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<Harness initial="graphite" withSystem={false} onChange={onChange} />);
      await user.tab();
      await user.tab();

      await user.keyboard("{ArrowRight}");

      expect(swatch("Orange")).toHaveFocus();
      expect(onChange).toHaveBeenCalledWith("orange");
    });
  });
});

type Accent = "system" | "teal" | "pink";
const APP_HUES: readonly Accent[] = ["teal", "pink"];

function TypedHarness({ onChange }: { onChange: (accent: Accent) => void }) {
  const [value, setValue] = useState<Accent | null>("system");
  return (
    <AccentRow
      value={value}
      hues={APP_HUES}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

describe("AccentRow with an app's own accent type", () => {
  it("hands the app's union to onChange for a clicked swatch", async () => {
    const chosen: Accent[] = [];
    render(<TypedHarness onChange={(accent) => chosen.push(accent)} />);

    await userEvent.click(swatch("Teal"));

    expect(chosen).toEqual(["teal"]);
    expect(swatch("Teal")).toHaveAttribute("aria-checked", "true");
  });

  it("offers System and the app's hues only", () => {
    render(<TypedHarness onChange={() => undefined} />);

    expect(names()).toEqual(["System", "Teal", "Pink"]);
  });
});

describe("accentHueToken", () => {
  it("names the custom property of a hue", () => {
    expect(accentHueToken("teal")).toBe("--accent-hue-teal");
  });
});

describe("accentHueTokens", () => {
  it("lists one token per family hue", () => {
    const tokens = accentHueTokens();

    expect(tokens).toHaveLength(ACCENT_HUES.length);
    expect(tokens).toContain("--accent-hue-orange");
    expect(tokens).toContain("--accent-hue-graphite");
    expect(new Set(tokens).size).toBe(tokens.length);
  });

  it("lists the tokens of the hues it is given", () => {
    expect(accentHueTokens(["teal", "rose"])).toEqual(["--accent-hue-teal", "--accent-hue-rose"]);
  });
});

describe("ACCENT_HUES", () => {
  it("lists the family's nine hues in macOS order", () => {
    expect([...ACCENT_HUES]).toEqual(["orange", "gold", "red", "magenta", "purple", "indigo", "blue", "teal", "graphite"]);
  });
});
