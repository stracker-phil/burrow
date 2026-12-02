import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { AppearanceRow, SchemePicker, type Appearance, type AppearanceOption, type AppearanceTexts } from "../index";

const SEPIA_OPTIONS: AppearanceOption<string>[] = [
  { id: "system", label: "Match macOS" },
  { id: "light", label: "Daylight" },
  { id: "sepia", label: "Sepia", scheme: "sepia" },
];

interface RowHarnessProps {
  initial?: string | null;
  look?: "segmented" | "tiles";
  options?: readonly AppearanceOption<string>[];
  label?: string;
  texts?: Partial<AppearanceTexts>;
  onChange?: (value: string) => void;
}

function RowHarness({ initial = "light", look, options, label, texts, onChange }: RowHarnessProps) {
  const [value, setValue] = useState<string | null>(initial);
  return (
    <AppearanceRow<string>
      value={value}
      look={look}
      options={options}
      label={label}
      texts={texts}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

describe("AppearanceRow", () => {
  describe("segmented look", () => {
    it("offers Automatic, Light and Dark in a group named Mode", () => {
      render(<RowHarness />);

      const group = screen.getByRole("group", { name: "Mode" });
      expect(within(group).getAllByRole("button").map((button) => button.textContent)).toEqual(["Automatic", "Light", "Dark"]);
    });

    it("presses the chosen one", () => {
      render(<RowHarness initial="dark" />);

      expect(screen.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("button", { name: "Light" })).toHaveAttribute("aria-pressed", "false");
    });

    it("presses none while the settings load", () => {
      render(<RowHarness initial={null} />);

      for (const name of ["Automatic", "Light", "Dark"]) expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "false");
    });

    it.each([
      ["Automatic", "system"],
      ["Light", "light"],
      ["Dark", "dark"],
    ])("hands the id of %s to onChange", async (name, id) => {
      const onChange = vi.fn();
      render(<RowHarness initial={id === "light" ? "dark" : "light"} onChange={onChange} />);

      await userEvent.click(screen.getByRole("button", { name }));

      expect(onChange).toHaveBeenCalledWith(id);
    });
  });

  describe("tiles look", () => {
    it("is a radio group named Mode with a radio per choice", () => {
      render(<RowHarness look="tiles" />);

      const group = screen.getByRole("radiogroup", { name: "Mode" });
      expect(within(group).getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["Automatic", "Light", "Dark"]);
    });

    it("checks the chosen one with aria-checked", () => {
      render(<RowHarness look="tiles" initial="dark" />);

      expect(screen.getByRole("radio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
      expect(screen.getByRole("radio", { name: "Light" })).toHaveAttribute("aria-checked", "false");
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });

    it("draws the Automatic tile in light and dark", () => {
      render(<RowHarness look="tiles" />);

      const tile = screen.getByRole("radio", { name: "Automatic" });
      expect(tile.querySelector('[data-scheme="light"]')).toBeInTheDocument();
      expect(tile.querySelector('[data-scheme="dark"]')).toBeInTheDocument();
    });

    it.each(["light", "dark"])("draws the %s tile in its scheme alone", (scheme) => {
      render(<RowHarness look="tiles" />);

      const tile = screen.getByRole("radio", { name: scheme === "light" ? "Light" : "Dark" });
      expect(tile.querySelectorAll("[data-scheme]")).toHaveLength(1);
      expect(tile.querySelector(`[data-scheme="${scheme}"]`)).toBeInTheDocument();
    });

    it("hands the id of a clicked tile to onChange", async () => {
      const onChange = vi.fn();
      render(<RowHarness look="tiles" onChange={onChange} />);

      await userEvent.click(screen.getByRole("radio", { name: "Dark" }));

      expect(onChange).toHaveBeenCalledWith("dark");
    });
  });

  describe("options", () => {
    it("replaces the choices and their names", () => {
      render(<RowHarness options={SEPIA_OPTIONS} />);

      expect(within(screen.getByRole("group", { name: "Mode" })).getAllByRole("button").map((button) => button.textContent)).toEqual(["Match macOS", "Daylight", "Sepia"]);
    });

    it("hands an added choice's id to onChange", async () => {
      const onChange = vi.fn();
      render(<RowHarness options={SEPIA_OPTIONS} onChange={onChange} />);

      await userEvent.click(screen.getByRole("button", { name: "Sepia" }));

      expect(onChange).toHaveBeenCalledWith("sepia");
    });

    it("draws an added tile in the scheme it names", () => {
      render(<RowHarness look="tiles" options={SEPIA_OPTIONS} />);

      expect(screen.getByRole("radio", { name: "Sepia" }).querySelector('[data-scheme="sepia"]')).toBeInTheDocument();
    });

    it("still draws the system choice in light and dark when it is renamed", () => {
      render(<RowHarness look="tiles" options={SEPIA_OPTIONS} />);

      const tile = screen.getByRole("radio", { name: "Match macOS" });
      expect(tile.querySelector('[data-scheme="light"]')).toBeInTheDocument();
      expect(tile.querySelector('[data-scheme="dark"]')).toBeInTheDocument();
    });

    it("draws a choice with a scheme per mode in both", () => {
      const options: AppearanceOption<string>[] = [{ id: "auto-sepia", label: "Sepia Auto", scheme: { light: "sepia", dark: "slate" } }];
      render(<RowHarness look="tiles" options={options} initial="auto-sepia" />);

      const tile = screen.getByRole("radio", { name: "Sepia Auto" });
      expect(tile.querySelector('[data-scheme="sepia"]')).toBeInTheDocument();
      expect(tile.querySelector('[data-scheme="slate"]')).toBeInTheDocument();
    });
  });

  describe("texts", () => {
    it("names the row and the choices in the app's texts", () => {
      render(<RowHarness texts={{ mode: "Darstellung", system: "Automatisch", light: "Hell", dark: "Dunkel" }} />);

      const group = screen.getByRole("group", { name: "Darstellung" });
      expect(within(group).getAllByRole("button").map((button) => button.textContent)).toEqual(["Automatisch", "Hell", "Dunkel"]);
    });

    it("prefers the label prop to the Mode text", () => {
      render(<RowHarness label="Window theme" texts={{ mode: "Darstellung" }} />);

      expect(screen.getByRole("group", { name: "Window theme" })).toBeInTheDocument();
    });
  });

  it("types the default choices as Appearance", async () => {
    const chosen: Appearance[] = [];
    render(<AppearanceRow value="light" onChange={(next) => chosen.push(next)} />);

    await userEvent.click(screen.getByRole("button", { name: "Dark" }));

    expect(chosen).toEqual(["dark"]);
  });
});

const SCHEMES = [
  { id: "paper", label: "Paper" },
  { id: "slate", label: "Slate" },
  { id: "dusk", label: "Dusk" },
];

function PickerHarness({ initial = "slate", onChange }: { initial?: string | null; onChange?: (scheme: string) => void }) {
  const [value, setValue] = useState<string | null>(initial);
  return (
    <>
      <button type="button">Before</button>
      <SchemePicker
        label="Dark mode scheme"
        description="Used while macOS is dark"
        value={value}
        schemes={SCHEMES}
        onChange={(next) => {
          setValue(next);
          onChange?.(next);
        }}
      />
      <button type="button">After</button>
    </>
  );
}

const radio = (name: string) => screen.getByRole("radio", { name });

describe("SchemePicker", () => {
  it("is a radio group named by its label with a radio per scheme", () => {
    render(<PickerHarness />);

    const group = screen.getByRole("radiogroup", { name: "Dark mode scheme" });
    expect(within(group).getAllByRole("radio").map((tile) => tile.textContent)).toEqual(["Paper", "Slate", "Dusk"]);
    expect(screen.getByText("Used while macOS is dark")).toBeInTheDocument();
  });

  it("checks the chosen scheme", () => {
    render(<PickerHarness />);

    expect(radio("Slate")).toHaveAttribute("aria-checked", "true");
    expect(radio("Paper")).toHaveAttribute("aria-checked", "false");
  });

  it.each(SCHEMES)("draws the $label tile in its scheme", ({ id, label }) => {
    render(<PickerHarness />);

    const tile = radio(label);
    expect(tile.querySelectorAll("[data-scheme]")).toHaveLength(1);
    expect(tile.querySelector(`[data-scheme="${id}"]`)).toBeInTheDocument();
  });

  it("hands the id of a clicked tile to onChange", async () => {
    const onChange = vi.fn();
    render(<PickerHarness onChange={onChange} />);

    await userEvent.click(radio("Dusk"));

    expect(onChange).toHaveBeenCalledWith("dusk");
  });

  describe("keys", () => {
    it("is one tab stop, landing on the chosen tile", async () => {
      const user = userEvent.setup();
      render(<PickerHarness />);

      await user.tab();
      await user.tab();
      expect(radio("Slate")).toHaveFocus();

      await user.tab();
      expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
    });

    it("lands on the first tile while none is chosen", async () => {
      const user = userEvent.setup();
      render(<PickerHarness initial={null} />);

      await user.tab();
      await user.tab();

      expect(radio("Paper")).toHaveFocus();
    });

    it.each(["{ArrowRight}", "{ArrowDown}"])("%s moves to the next tile and chooses it", async (key) => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<PickerHarness initial="paper" onChange={onChange} />);
      await user.tab();
      await user.tab();

      await user.keyboard(key);

      expect(radio("Slate")).toHaveFocus();
      expect(radio("Slate")).toHaveAttribute("aria-checked", "true");
      expect(onChange).toHaveBeenCalledWith("slate");
    });

    it.each(["{ArrowLeft}", "{ArrowUp}"])("%s moves to the previous tile and chooses it", async (key) => {
      const user = userEvent.setup();
      render(<PickerHarness initial="slate" />);
      await user.tab();
      await user.tab();

      await user.keyboard(key);

      expect(radio("Paper")).toHaveFocus();
      expect(radio("Paper")).toHaveAttribute("aria-checked", "true");
    });

    it("wraps from the last tile to the first", async () => {
      const user = userEvent.setup();
      render(<PickerHarness initial="dusk" />);
      await user.tab();
      await user.tab();

      await user.keyboard("{ArrowRight}");

      expect(radio("Paper")).toHaveFocus();
      expect(radio("Paper")).toHaveAttribute("aria-checked", "true");
    });

    it("wraps from the first tile to the last", async () => {
      const user = userEvent.setup();
      render(<PickerHarness initial="paper" />);
      await user.tab();
      await user.tab();

      await user.keyboard("{ArrowLeft}");

      expect(radio("Dusk")).toHaveFocus();
      expect(radio("Dusk")).toHaveAttribute("aria-checked", "true");
    });

    it("leaves other keys alone", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<PickerHarness initial="paper" onChange={onChange} />);
      await user.tab();
      await user.tab();

      await user.keyboard("a");

      expect(radio("Paper")).toHaveFocus();
      expect(onChange).not.toHaveBeenCalled();
    });
  });
});
