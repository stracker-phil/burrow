import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { AccentDot, AccentSwatches, type AccentSwatch } from "../index";

function ProjectColor({ initial = null, hues, small }: { initial?: string | null; hues?: readonly (string | AccentSwatch)[]; small?: boolean }) {
  const [hue, setHue] = useState<string | null>(initial);
  return (
    <>
      <AccentSwatches label="Project color" value={hue} onChange={setHue} hues={hues} small={small} labels={{ teal: "Petrol" }} />
      <output aria-label="Chosen">{hue ?? "none"}</output>
    </>
  );
}

const group = () => screen.getByRole("radiogroup", { name: "Project color" });
const chosen = () => screen.getByRole("status", { name: "Chosen" }).textContent;

describe("AccentSwatches", () => {
  it("shows a hue given twice once, as first given", () => {
    render(<ProjectColor initial="teal" hues={["teal", "gold", { id: "teal", name: "Lagoon" }]} />);

    expect(within(group()).getAllByRole("radio").map((radio) => radio.getAttribute("aria-label"))).toEqual(["Petrol", "Gold"]);
  });

  it("offers the family's nine hues by name, a translation where given", () => {
    render(<ProjectColor />);
    const names = screen.getAllByRole("radio").map((swatch) => swatch.getAttribute("aria-label"));
    expect(names).toEqual(["Orange", "Gold", "Red", "Magenta", "Purple", "Indigo", "Blue", "Petrol", "Graphite"]);
  });

  it("marks the chosen hue and none while nothing is chosen", () => {
    const { unmount } = render(<ProjectColor />);
    expect(screen.queryByRole("radio", { checked: true })).not.toBeInTheDocument();
    unmount();
    render(<ProjectColor initial="blue" />);
    expect(screen.getByRole("radio", { checked: true })).toHaveAccessibleName("Blue");
  });

  it("picks a hue on click", async () => {
    render(<ProjectColor />);
    await userEvent.click(screen.getByRole("radio", { name: "Red" }));
    expect(chosen()).toBe("red");
    expect(screen.getByRole("radio", { name: "Red" })).toBeChecked();
  });

  it("keeps one Tab stop and moves the choice with the arrow keys", async () => {
    render(<ProjectColor initial="gold" />);
    await userEvent.tab();
    expect(screen.getByRole("radio", { name: "Gold" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    expect(chosen()).toBe("red");
    expect(screen.getByRole("radio", { name: "Red" })).toHaveFocus();
  });

  it("offers the hues given, an object bringing its own name and paint", async () => {
    render(<ProjectColor hues={[{ id: "auto", name: "Automatic", background: "var(--text-muted)" }, "blue", "teal"]} />);
    expect(screen.getAllByRole("radio").map((swatch) => swatch.getAttribute("aria-label"))).toEqual(["Automatic", "Blue", "Petrol"]);
    await userEvent.click(screen.getByRole("radio", { name: "Automatic" }));
    expect(chosen()).toBe("auto");
    expect(screen.getByRole("radio", { name: "Automatic" }).getAttribute("style")).toContain("var(--text-muted)");
  });

  it("paints a hue from the palette's token", () => {
    render(<ProjectColor />);
    expect(screen.getByRole("radio", { name: "Indigo" }).getAttribute("style")).toContain("var(--accent-hue-indigo)");
  });

  it("keeps the same swatches when small", () => {
    render(<ProjectColor small />);
    expect(group()).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(9);
  });
});

describe("AccentDot", () => {
  it("paints the hue's token, or the color given, hidden from VoiceOver", () => {
    const { container } = render(
      <>
        <AccentDot hue="teal" />
        <AccentDot hue="teal" color="oklch(from var(--accent-hue-teal) 0.42 c h)" />
      </>,
    );
    const [plain, shaded] = [...container.querySelectorAll("[aria-hidden='true']")];
    expect(plain.getAttribute("style")).toContain("var(--accent-hue-teal)");
    expect(shaded.getAttribute("style")).toContain("0.42");
  });
});
