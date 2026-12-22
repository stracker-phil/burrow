import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { PopUpButton } from "../index";
import { choosePopUp, popUpButton, popUpOptions, popUpValue, withMenus } from "./index";

const SIZES = [
  { value: "s", label: "Small" },
  { value: "m", label: "Medium" },
  { value: "l", label: "Large" },
];

function Size({ label, initial = "m" }: { label: string; initial?: string }) {
  const [size, setSize] = useState(initial);
  return <PopUpButton aria-label={label} value={size} options={SIZES} onChange={setSize} placeholder="Pick a size" />;
}

describe("the pop-up button driver", () => {
  it("finds the button by its name, also inside one part of the page", () => {
    render(
      withMenus(
        <>
          <section aria-label="Editor">
            <Size label="Size" initial="l" />
          </section>
          <Size label="Text size" />
        </>,
      ),
    );
    expect(popUpButton("Text size")).toHaveTextContent("Medium");
    expect(popUpButton("Size", { inside: screen.getByRole("region", { name: "Editor" }) })).toHaveTextContent("Large");
  });

  it("reads the shown choice", () => {
    render(withMenus(<Size label="Text size" />));
    expect(popUpValue("Text size")).toBe("Medium");
  });

  it("reads nothing while the placeholder shows", () => {
    render(withMenus(<Size label="Text size" initial="xl" />));
    expect(popUpValue("Text size")).toBe("");
  });

  it("lists the choices in order and closes the menu again", async () => {
    render(withMenus(<Size label="Text size" />));
    expect(await popUpOptions("Text size")).toEqual(["Small", "Medium", "Large"]);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("picks a choice", async () => {
    render(withMenus(<Size label="Text size" />));
    await choosePopUp("Text size", "Large");
    expect(popUpValue("Text size")).toBe("Large");
  });

  it("works with the test's own userEvent and inside one part of the page", async () => {
    const user = userEvent.setup();
    render(
      withMenus(
        <>
          <section aria-label="Editor">
            <Size label="Size" initial="l" />
          </section>
          <section aria-label="Preview">
            <Size label="Size" initial="s" />
          </section>
        </>,
      ),
    );
    const preview = screen.getByRole("region", { name: "Preview" });
    await choosePopUp("Size", "Medium", { user, inside: preview });
    expect(popUpValue("Size", { inside: preview })).toBe("Medium");
    expect(popUpValue("Size", { inside: screen.getByRole("region", { name: "Editor" }) })).toBe("Large");
  });
});
