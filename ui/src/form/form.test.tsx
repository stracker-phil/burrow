import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fieldErrors, FormField, SheetForm } from "../index";

describe("FormField", () => {
  it("labels its control and ties the error line to it", () => {
    render(
      <FormField label="Recipe name" error="is taken">
        {(control) => <input className="input" {...control} />}
      </FormField>,
    );
    const input = screen.getByRole("textbox", { name: "Recipe name" });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("is taken");
    expect(screen.getByRole("alert")).toHaveTextContent("is taken");
  });

  it("describes the control with its hint while there is no error", () => {
    render(
      <FormField label="Servings" hint="For how many people">
        {(control) => <input className="input" {...control} />}
      </FormField>,
    );
    const input = screen.getByRole("textbox", { name: "Servings" });
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(input).toHaveAccessibleDescription("For how many people");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the line in place without an error or hint", () => {
    const { container } = render(<FormField label="Notes">{(control) => <textarea {...control} />}</FormField>);
    expect(screen.getByRole("textbox", { name: "Notes" })).not.toHaveAttribute("aria-describedby");
    expect(container.querySelectorAll(".form-field > *")).toHaveLength(3);
  });
});

describe("fieldErrors", () => {
  it("maps a field's message by its path", () => {
    expect(fieldErrors({ kind: "invalid_input", message: "name: is taken", field: { path: "name", message: "is taken" } })).toEqual({ name: "is taken" });
  });

  it("is empty for an error about no field, and for none", () => {
    expect(fieldErrors({ kind: "io", message: "disk is full" })).toEqual({});
    expect(fieldErrors(null)).toEqual({});
  });
});

function NewRecipe({ onSubmit, onCancel = () => {} }: { onSubmit: (name: string) => unknown; onCancel?: () => void }) {
  const [name, setName] = useState("");
  return (
    <SheetForm title="New Recipe" action="Create" canSubmit={name.trim() !== ""} onSubmit={() => onSubmit(name)} onCancel={onCancel}>
      <FormField label="Name">{(control) => <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} {...control} />}</FormField>
    </SheetForm>
  );
}

describe("SheetForm", () => {
  it("is a dialog named by its title that submits on Return", async () => {
    const onSubmit = vi.fn();
    render(<NewRecipe onSubmit={onSubmit} />);
    expect(screen.getByRole("dialog", { name: "New Recipe" })).toBeInTheDocument();

    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Pea soup{Enter}");

    expect(onSubmit).toHaveBeenCalledWith("Pea soup");
  });

  it("holds the action off while the form cannot be submitted", async () => {
    const onSubmit = vi.fn();
    render(<NewRecipe onSubmit={onSubmit} />);
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();

    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "{Enter}");

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("holds the buttons off while a submit runs and keeps the form after a refusal", async () => {
    let refuse: (reason: Error) => void = () => {};
    const onSubmit = vi.fn(() => new Promise((_, reject) => (refuse = reject)));
    render(<NewRecipe onSubmit={onSubmit} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Pea soup");

    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
    await userEvent.keyboard("{Enter}");
    expect(onSubmit).toHaveBeenCalledTimes(1);

    await act(async () => refuse(new Error("taken")));

    expect(screen.getByRole("button", { name: "Create" })).toBeEnabled();
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Pea soup");
  });

  it("cancels on Cancel and on Escape", async () => {
    const onCancel = vi.fn();
    render(<NewRecipe onSubmit={() => {}} onCancel={onCancel} />);

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.keyboard("{Escape}");

    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it("stays open on a press beside it", async () => {
    const onCancel = vi.fn();
    render(<NewRecipe onSubmit={() => {}} onCancel={onCancel} />);

    await userEvent.click(document.querySelector(".overlay")!);

    expect(onCancel).not.toHaveBeenCalled();
  });
});
