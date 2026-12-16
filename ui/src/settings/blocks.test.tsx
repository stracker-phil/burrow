import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Group, Row, SegmentedRow, Switch, SwitchInput } from "../index";

function SwitchHarness({ disabled, onChange }: { disabled?: boolean; onChange?: (on: boolean) => void }) {
  const [on, setOn] = useState(false);
  return (
    <Switch
      label="Dark mode"
      description="Follow the evening"
      checked={on}
      disabled={disabled}
      onChange={(next) => {
        setOn(next);
        onChange?.(next);
      }}
    />
  );
}

describe("Switch", () => {
  it("is a switch named by its label", () => {
    render(<SwitchHarness />);

    const control = screen.getByRole("switch", { name: "Dark mode" });
    expect(control).not.toBeChecked();
  });

  it("reports true and then false as it is toggled", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<SwitchHarness onChange={onChange} />);

    await user.click(screen.getByRole("switch", { name: "Dark mode" }));
    expect(onChange).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole("switch", { name: "Dark mode" })).toBeChecked();

    await user.click(screen.getByRole("switch", { name: "Dark mode" }));
    expect(onChange).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole("switch", { name: "Dark mode" })).not.toBeChecked();
  });

  it("can be toggled by clicking its label", async () => {
    const user = userEvent.setup();
    render(<SwitchHarness />);

    await user.click(screen.getByText("Dark mode"));

    expect(screen.getByRole("switch", { name: "Dark mode" })).toBeChecked();
  });

  it("does not react when disabled", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<SwitchHarness disabled onChange={onChange} />);

    const control = screen.getByRole("switch", { name: "Dark mode" });
    await user.click(control);

    expect(control).toBeDisabled();
    expect(control).not.toBeChecked();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("shows its description", () => {
    render(<SwitchHarness />);

    expect(screen.getByText("Follow the evening")).toBeInTheDocument();
  });

  it("is indented under the switch above with nested", () => {
    const { container } = render(<Switch label="Sound" checked={false} nested onChange={() => undefined} />);

    expect(container.firstElementChild).toHaveClass("settings-row--nested");
  });

  it("is not indented without nested", () => {
    const { container } = render(<Switch label="Sound" checked={false} onChange={() => undefined} />);

    expect(container.firstElementChild).not.toHaveClass("settings-row--nested");
  });
});

describe("SwitchInput", () => {
  it("is a switch with the label the app gives it and reports changes", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<SwitchInput aria-label="Show tray icon" checked={false} onChange={onChange} />);

    await user.click(screen.getByRole("switch", { name: "Show tray icon" }));

    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("shows the checked state it is given", () => {
    render(<SwitchInput aria-label="Show tray icon" checked onChange={() => undefined} />);

    expect(screen.getByRole("switch", { name: "Show tray icon" })).toBeChecked();
  });

  it("does not react when disabled", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<SwitchInput aria-label="Show tray icon" checked={false} disabled onChange={onChange} />);

    await user.click(screen.getByRole("switch", { name: "Show tray icon" }));

    expect(screen.getByRole("switch", { name: "Show tray icon" })).toBeDisabled();
    expect(onChange).not.toHaveBeenCalled();
  });

  describe("readOnly", () => {
    it("is marked read-only and stays enabled", () => {
      render(<SwitchInput aria-label="Show tray icon" checked readOnly onChange={() => undefined} />);

      const control = screen.getByRole("switch", { name: "Show tray icon" });
      expect(control).toBeEnabled();
      expect(control).toHaveAttribute("aria-readonly", "true");
      expect(control).toBeChecked();
    });

    it("can take the focus", async () => {
      const user = userEvent.setup();
      render(<SwitchInput aria-label="Show tray icon" checked readOnly onChange={() => undefined} />);

      await user.tab();

      expect(screen.getByRole("switch", { name: "Show tray icon" })).toHaveFocus();
    });

    it("stays checked when clicked while on", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<SwitchInput aria-label="Show tray icon" checked readOnly onChange={onChange} />);

      await user.click(screen.getByRole("switch", { name: "Show tray icon" }));

      expect(screen.getByRole("switch", { name: "Show tray icon" })).toBeChecked();
      expect(onChange).not.toHaveBeenCalled();
    });

    it("does not toggle when clicked", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<SwitchInput aria-label="Show tray icon" checked={false} readOnly onChange={onChange} />);

      await user.click(screen.getByRole("switch", { name: "Show tray icon" }));

      expect(screen.getByRole("switch", { name: "Show tray icon" })).not.toBeChecked();
      expect(onChange).not.toHaveBeenCalled();
    });

    it("is not marked read-only without it", () => {
      render(<SwitchInput aria-label="Show tray icon" checked onChange={() => undefined} />);

      expect(screen.getByRole("switch", { name: "Show tray icon" })).not.toHaveAttribute("aria-readonly");
    });
  });
});

describe("Row", () => {
  it("renders a label for the control named by htmlFor", () => {
    render(
      <Row label="Display name" htmlFor="display-name">
        <input id="display-name" />
      </Row>,
    );

    expect(screen.getByLabelText("Display name")).toBe(screen.getByRole("textbox"));
  });

  it("renders a plain label without a control to name when htmlFor is left out", () => {
    render(
      <Row label="Version">
        <span>1.4.0</span>
      </Row>,
    );

    expect(screen.getByText("Version")).toBeInTheDocument();
    expect(screen.queryByLabelText("Version")).not.toBeInTheDocument();
  });

  it("carries the anchor as data-anchor", () => {
    render(
      <Row label="Display name" anchor="profile-name" htmlFor="display-name">
        <input id="display-name" />
      </Row>,
    );

    expect(screen.getByLabelText("Display name").closest("[data-anchor]")).toHaveAttribute("data-anchor", "profile-name");
  });

  it("shows its description and its control", () => {
    render(
      <Row label="Backup" description="Once a week">
        <button type="button">Run now</button>
      </Row>,
    );

    expect(screen.getByText("Once a week")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run now" })).toBeInTheDocument();
  });

  it("is indented under the switch above with nested", () => {
    const { container } = render(<Row label="Volume" nested />);

    expect(container.firstElementChild).toHaveClass("settings-row--nested");
  });

  it("is not indented without nested", () => {
    const { container } = render(<Row label="Volume" />);

    expect(container.firstElementChild).not.toHaveClass("settings-row--nested");
  });

  it("draws its icon before the label and keeps the label's name", () => {
    render(
      <Row label="Volume" icon={<span>speaker</span>} htmlFor="volume">
        <input id="volume" />
      </Row>,
    );

    expect(screen.getByText("speaker")).toBeInTheDocument();
    expect(screen.getByLabelText("Volume")).toBe(screen.getByRole("textbox"));
  });

  it("hides its icon from assistive tech", () => {
    render(<Row label="Volume" icon={<span>speaker</span>} />);

    expect(screen.getByText("speaker").closest("[aria-hidden]")).toHaveAttribute("aria-hidden", "true");
  });

  it("marks a row as dimmed when disabled", () => {
    const { container } = render(<Row label="Volume" disabled />);

    expect(container.firstElementChild).toHaveAttribute("data-disabled");
  });
});

describe("Group", () => {
  it("is a section named by its title with a heading", () => {
    render(
      <Group title="Appearance">
        <Row label="Density" />
      </Group>,
    );

    expect(screen.getByRole("region", { name: "Appearance" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Appearance" })).toBeInTheDocument();
  });

  it("carries the anchor as data-anchor", () => {
    render(
      <Group title="Appearance" anchor="appearance">
        <Row label="Density" />
      </Group>,
    );

    expect(screen.getByRole("region", { name: "Appearance" })).toHaveAttribute("data-anchor", "appearance");
  });

  it("shows its description and its rows", () => {
    render(
      <Group title="Appearance" description="How the window looks">
        <Row label="Density" />
      </Group>,
    );

    expect(screen.getByText("How the window looks")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Appearance" })).toContainElement(screen.getByText("Density"));
  });

  it("marks a group whose rows come from data with list", () => {
    render(
      <Group title="Accounts" list>
        <Row label="Work" />
      </Group>,
    );

    expect(screen.getByRole("region", { name: "Accounts" })).toHaveAttribute("data-list");
  });

  it("is not marked as a list by default", () => {
    render(
      <Group title="Accounts">
        <Row label="Work" />
      </Group>,
    );

    expect(screen.getByRole("region", { name: "Accounts" })).not.toHaveAttribute("data-list");
  });

  it("has no heading when it has no title", () => {
    render(
      <Group>
        <Row label="Density" />
      </Group>,
    );

    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });
});

describe("SegmentedRow", () => {
  it("renders a group named by its label with one button per option", () => {
    render(<SegmentedRow label="Density" options={["compact", "roomy"]} value="roomy" onChange={() => undefined} />);

    const group = screen.getByRole("group", { name: "Density" });
    expect(group).toContainElement(screen.getByRole("button", { name: "Compact" }));
    expect(screen.getByRole("button", { name: "Roomy" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Compact" })).toHaveAttribute("aria-pressed", "false");
  });

  it("reports the option that was picked", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<SegmentedRow label="Density" options={["compact", "roomy"]} value="roomy" onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "Compact" }));

    expect(onChange).toHaveBeenCalledWith("compact");
  });

  it("shows its description and the anchor", () => {
    render(<SegmentedRow label="Density" description="Row spacing" anchor="density" options={["compact", "roomy"]} value={null} onChange={() => undefined} />);

    expect(screen.getByText("Row spacing")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Density" }).closest("[data-anchor]")).toHaveAttribute("data-anchor", "density");
  });

  it("disables its buttons when disabled", () => {
    render(<SegmentedRow label="Density" options={["compact", "roomy"]} value="roomy" disabled onChange={() => undefined} />);

    expect(screen.getByRole("button", { name: "Compact" })).toBeDisabled();
  });

  it("disables only the options it is told to", () => {
    render(<SegmentedRow label="Density" options={["compact", "roomy"]} value="roomy" disabledOptions={["compact"]} onChange={() => undefined} />);

    expect(screen.getByRole("button", { name: "Compact" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Roomy" })).toBeEnabled();
  });
});
