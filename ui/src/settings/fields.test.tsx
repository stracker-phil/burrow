import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DateField, DraftField, NumberField, TextField, TimeField, type FieldVerdict } from "../index";

type Commit = (value: string) => FieldVerdict | Promise<FieldVerdict>;

interface FieldHarnessProps {
  value?: string;
  onCommit?: Commit;
  required?: boolean;
  onEscapeSeen?: () => void;
}

function FieldHarness({ value = "Alpha", onCommit = () => undefined, required, onEscapeSeen }: FieldHarnessProps) {
  return (
    <div
      onKeyDown={(event) => {
        if (event.key === "Escape") onEscapeSeen?.();
      }}
    >
      <TextField label="Project name" value={value} onCommit={onCommit} required={required} />
    </div>
  );
}

const field = () => screen.getByRole("textbox", { name: "Project name" });

async function replaceText(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.clear(field());
  if (text) await user.type(field(), text);
}

describe("DraftField", () => {
  it("shows the saved value", () => {
    render(<DraftField aria-label="Server" value="example.com" onCommit={() => undefined} />);

    expect(screen.getByRole("textbox", { name: "Server" })).toHaveValue("example.com");
  });

  it("adds the app's class to the field's wrapper beside its own", () => {
    render(<DraftField aria-label="Server" className="server-field" value="example.com" onCommit={() => undefined} />);

    const wrapper = screen.getByRole("textbox", { name: "Server" }).closest(".settings-field");
    expect(wrapper).toHaveClass("settings-field", "server-field");
  });

  it("shows a unit after the field", () => {
    render(<DraftField aria-label="Timeout" value="30" suffix="seconds" onCommit={() => undefined} />);

    expect(screen.getByText("seconds")).toBeInTheDocument();
  });

  describe("type number", () => {
    const retype = async (user: ReturnType<typeof userEvent.setup>, typed: string) => {
      const input = screen.getByRole("spinbutton", { name: "Retries" });
      await user.clear(input);
      await user.type(input, typed);
      await user.keyboard("{Enter}");
    };

    it.each([
      ["above the range", "12"],
      ["not a whole number", "2.5"],
    ])("refuses a value %s on Return with the range message", async (_name, typed) => {
      const user = userEvent.setup();
      const onCommit = vi.fn();
      render(<DraftField aria-label="Retries" type="number" min={1} max={9} value="3" onCommit={onCommit} />);

      await retype(user, typed);

      expect(screen.getByRole("alert")).toHaveTextContent("Enter a whole number from 1 to 9.");
      expect(onCommit).not.toHaveBeenCalledWith(typed);
    });

    it("commits a whole number in range as text", async () => {
      const user = userEvent.setup();
      const onCommit = vi.fn();
      render(<DraftField aria-label="Retries" type="number" min={1} max={9} value="3" onCommit={onCommit} />);

      await retype(user, "5");

      expect(onCommit).toHaveBeenCalledWith("5");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("asks only for a whole number without both ends", async () => {
      const user = userEvent.setup();
      render(<DraftField aria-label="Retries" type="number" min={1} value="3" onCommit={() => undefined} />);

      await retype(user, "2.5");

      expect(screen.getByRole("alert")).toHaveTextContent("Enter a whole number.");
    });

    it("shows the app's own range text", async () => {
      const user = userEvent.setup();
      render(
        <DraftField
          aria-label="Retries"
          type="number"
          min={1}
          max={9}
          value="3"
          onCommit={() => undefined}
          texts={{ range: (min, max) => `Zwischen ${min} und ${max}.` }}
        />,
      );

      await retype(user, "12");

      expect(screen.getByRole("alert")).toHaveTextContent("Zwischen 1 und 9.");
    });
  });

  describe("bare", () => {
    it("renders the input without the settings-field wrapper", () => {
      render(<DraftField bare aria-label="Server" value="example.com" onCommit={() => undefined} />);

      const input = screen.getByRole("textbox", { name: "Server" });
      expect(input).toHaveValue("example.com");
      expect(input.closest(".settings-field")).toBeNull();
    });

    it("puts the app's class on the input", () => {
      render(<DraftField bare className="server-input" aria-label="Server" value="example.com" onCommit={() => undefined} />);

      expect(screen.getByRole("textbox", { name: "Server" })).toHaveClass("server-input");
    });

    it("still shows the message for a refused value", async () => {
      const user = userEvent.setup();
      render(<DraftField bare type="number" min={1} max={9} aria-label="Retries" value="3" onCommit={() => undefined} />);

      const input = screen.getByRole("spinbutton", { name: "Retries" });
      await user.clear(input);
      await user.type(input, "12");
      await user.keyboard("{Enter}");

      expect(screen.getByRole("alert")).toHaveTextContent("Enter a whole number from 1 to 9.");
    });
  });
});

describe("TextField", () => {
  it("names the field by the row's label", () => {
    render(<FieldHarness />);

    expect(screen.getByLabelText("Project name")).toBe(field());
  });

  describe("committing", () => {
    it("commits a changed draft on blur", async () => {
      const user = userEvent.setup();
      const onCommit = vi.fn();
      render(<FieldHarness onCommit={onCommit} />);

      await replaceText(user, "Beta");
      expect(onCommit).not.toHaveBeenCalled();
      await user.tab();

      expect(onCommit).toHaveBeenCalledTimes(1);
      expect(onCommit).toHaveBeenCalledWith("Beta");
    });

    it("commits a changed draft on Return", async () => {
      const user = userEvent.setup();
      const onCommit = vi.fn();
      render(<FieldHarness onCommit={onCommit} />);

      await replaceText(user, "Beta");
      await user.keyboard("{Enter}");

      expect(onCommit).toHaveBeenCalledWith("Beta");
    });

    it("commits once when Return is followed by blur", async () => {
      const user = userEvent.setup();
      const onCommit = vi.fn();
      render(<FieldHarness onCommit={onCommit} />);

      await replaceText(user, "Beta");
      await user.keyboard("{Enter}");
      await user.tab();

      expect(onCommit).toHaveBeenCalledTimes(1);
    });

    it("commits once when Return is followed by blur while the save is still pending", async () => {
      const user = userEvent.setup();
      let finish: () => void = () => undefined;
      const pending = new Promise<void>((resolve) => {
        finish = resolve;
      });
      const onCommit = vi.fn(() => pending);
      render(<FieldHarness onCommit={onCommit} />);

      await replaceText(user, "Beta");
      await user.keyboard("{Enter}");
      await user.tab();
      await act(async () => finish());

      expect(onCommit).toHaveBeenCalledTimes(1);
      expect(field()).toHaveValue("Beta");
    });

    it("makes no call when the draft was never changed", async () => {
      const user = userEvent.setup();
      const onCommit = vi.fn();
      render(<FieldHarness onCommit={onCommit} />);

      await user.click(field());
      await user.keyboard("{Enter}");
      await user.tab();

      expect(onCommit).not.toHaveBeenCalled();
    });

    it("makes no call and keeps the saved value when the draft is typed back to it", async () => {
      const user = userEvent.setup();
      const onCommit = vi.fn();
      render(<FieldHarness onCommit={onCommit} />);

      await user.type(field(), "x");
      await user.keyboard("{Backspace}");
      await user.tab();

      expect(onCommit).not.toHaveBeenCalled();
      expect(field()).toHaveValue("Alpha");
    });

    it("does not commit on Return while a composition is going on", async () => {
      const user = userEvent.setup();
      const onCommit = vi.fn();
      render(<FieldHarness onCommit={onCommit} />);

      await replaceText(user, "Beta");
      fireEvent.keyDown(field(), { key: "Enter", isComposing: true });

      expect(onCommit).not.toHaveBeenCalled();
    });
  });

  describe("required", () => {
    it("restores the saved value for an empty draft without a call", async () => {
      const user = userEvent.setup();
      const onCommit = vi.fn();
      render(<FieldHarness required onCommit={onCommit} />);

      await replaceText(user, "");
      await user.tab();

      expect(onCommit).not.toHaveBeenCalled();
      expect(field()).toHaveValue("Alpha");
    });

    it("restores the saved value for a draft of only spaces", async () => {
      const user = userEvent.setup();
      const onCommit = vi.fn();
      render(<FieldHarness required onCommit={onCommit} />);

      await replaceText(user, "   ");
      await user.tab();

      expect(onCommit).not.toHaveBeenCalled();
      expect(field()).toHaveValue("Alpha");
    });

    it("commits an empty draft when the field is not required", async () => {
      const user = userEvent.setup();
      const onCommit = vi.fn();
      render(<FieldHarness onCommit={onCommit} />);

      await replaceText(user, "");
      await user.tab();

      expect(onCommit).toHaveBeenCalledWith("");
    });
  });

  describe.each([
    ["a returned message", (): Commit => () => "That name is taken."],
    ["a message answered by a promise", (): Commit => () => Promise.resolve("That name is taken.")],
  ])("%s", (_name, makeCommit) => {
    it("keeps the typed text and shows the message as an alert", async () => {
      const user = userEvent.setup();
      render(<FieldHarness onCommit={makeCommit()} />);

      await replaceText(user, "Beta");
      await user.tab();

      expect(await screen.findByRole("alert")).toHaveTextContent("That name is taken.");
      expect(field()).toHaveValue("Beta");
    });

    it("marks the field invalid and described by the message", async () => {
      const user = userEvent.setup();
      render(<FieldHarness onCommit={makeCommit()} />);

      await replaceText(user, "Beta");
      await user.tab();

      await screen.findByRole("alert");
      expect(field()).toHaveAttribute("aria-invalid", "true");
      expect(field()).toHaveAccessibleDescription("That name is taken.");
    });

    it("does not ask again when blurred again with the same refused text", async () => {
      const user = userEvent.setup();
      const commit = vi.fn(makeCommit());
      render(<FieldHarness onCommit={commit} />);

      await replaceText(user, "Beta");
      await user.tab();
      await screen.findByRole("alert");
      await user.click(field());
      await user.tab();

      expect(commit).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("alert")).toBeInTheDocument();
    });

    it("clears the message when a corrected value is accepted", async () => {
      const user = userEvent.setup();
      const onCommit = vi.fn((text: string) => (text === "Beta" ? makeCommit()(text) : undefined));
      render(<FieldHarness onCommit={onCommit} />);

      await replaceText(user, "Beta");
      await user.tab();
      await screen.findByRole("alert");
      await user.click(field());
      await replaceText(user, "Gamma");
      await user.tab();

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(field()).not.toHaveAttribute("aria-invalid");
      expect(field()).toHaveValue("Gamma");
    });

    it("restores the saved value and clears the message on Escape", async () => {
      const user = userEvent.setup();
      render(<FieldHarness onCommit={makeCommit()} />);

      await replaceText(user, "Beta");
      await user.tab();
      await screen.findByRole("alert");
      await user.click(field());
      await user.keyboard("{Escape}");

      expect(field()).toHaveValue("Alpha");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  describe("Escape", () => {
    it("restores the saved value while the draft is dirty and keeps the key from the parent", async () => {
      const user = userEvent.setup();
      const onEscapeSeen = vi.fn();
      render(<FieldHarness onEscapeSeen={onEscapeSeen} />);

      await replaceText(user, "Beta");
      await user.keyboard("{Escape}");

      expect(field()).toHaveValue("Alpha");
      expect(onEscapeSeen).not.toHaveBeenCalled();
    });

    it("does nothing while the field is clean and lets the parent see the key", async () => {
      const user = userEvent.setup();
      const onEscapeSeen = vi.fn();
      render(<FieldHarness onEscapeSeen={onEscapeSeen} />);

      await user.click(field());
      await user.keyboard("{Escape}");

      expect(field()).toHaveValue("Alpha");
      expect(onEscapeSeen).toHaveBeenCalled();
    });

    it("lets the parent see the second Escape after the first restored the value", async () => {
      const user = userEvent.setup();
      const onEscapeSeen = vi.fn();
      render(<FieldHarness onEscapeSeen={onEscapeSeen} />);

      await replaceText(user, "Beta");
      await user.keyboard("{Escape}{Escape}");

      expect(onEscapeSeen).toHaveBeenCalledTimes(1);
    });

    it("does not call onCommit for the restored value on blur", async () => {
      const user = userEvent.setup();
      const onCommit = vi.fn();
      render(<FieldHarness onCommit={onCommit} />);

      await replaceText(user, "Beta");
      await user.keyboard("{Escape}");
      await user.tab();

      expect(onCommit).not.toHaveBeenCalled();
    });
  });

  describe("a saved value that changes elsewhere", () => {
    it("is shown while the field is clean", () => {
      const { rerender } = render(<FieldHarness value="Alpha" />);

      rerender(<FieldHarness value="Gamma" />);

      expect(field()).toHaveValue("Gamma");
    });

    it("leaves the draft alone while it is dirty, and Escape then shows the new saved value", async () => {
      const user = userEvent.setup();
      const { rerender } = render(<FieldHarness value="Alpha" />);

      await replaceText(user, "Beta");
      rerender(<FieldHarness value="Gamma" />);
      expect(field()).toHaveValue("Beta");

      await user.keyboard("{Escape}");
      expect(field()).toHaveValue("Gamma");
    });

    it("leaves a refused draft and its message alone, and Escape then shows the new saved value", async () => {
      const user = userEvent.setup();
      const refuse = () => "That name is taken.";
      const { rerender } = render(<FieldHarness value="Alpha" onCommit={refuse} />);

      await replaceText(user, "Beta");
      await user.tab();
      rerender(<FieldHarness value="Gamma" onCommit={refuse} />);
      expect(field()).toHaveValue("Beta");
      expect(screen.getByRole("alert")).toBeInTheDocument();

      await user.click(field());
      await user.keyboard("{Escape}");
      expect(field()).toHaveValue("Gamma");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });
});

interface TimeHarnessProps {
  value?: string;
  onCommit?: (value: string) => FieldVerdict | Promise<FieldVerdict>;
  required?: boolean;
}

function TimeHarness({ value = "22:00", onCommit = () => undefined, required }: TimeHarnessProps) {
  return <TimeField label="Quiet from" value={value} onCommit={onCommit} required={required} />;
}

const timeField = () => screen.getByLabelText("Quiet from");

describe("TimeField", () => {
  it("shows the saved time in a field named by the row's label", () => {
    render(<TimeHarness />);

    expect(timeField()).toHaveValue("22:00");
    expect(timeField()).toHaveAttribute("type", "time");
  });

  it("commits a changed time on blur", async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<TimeHarness onCommit={onCommit} />);

    await user.click(timeField());
    fireEvent.change(timeField(), { target: { value: "23:30" } });
    expect(onCommit).not.toHaveBeenCalled();
    await user.tab();

    expect(onCommit).toHaveBeenCalledWith("23:30");
  });

  it("commits a changed time on Return", async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<TimeHarness onCommit={onCommit} />);

    await user.click(timeField());
    fireEvent.change(timeField(), { target: { value: "23:30" } });
    await user.keyboard("{Enter}");

    expect(onCommit).toHaveBeenCalledWith("23:30");
  });

  it("makes no call when the time was not changed", async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<TimeHarness onCommit={onCommit} />);

    await user.click(timeField());
    await user.tab();

    expect(onCommit).not.toHaveBeenCalled();
  });

  it("commits an empty value when it is cleared without required", async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<TimeHarness onCommit={onCommit} />);

    await user.click(timeField());
    fireEvent.change(timeField(), { target: { value: "" } });
    await user.tab();

    expect(onCommit).toHaveBeenCalledWith("");
  });

  it("restores the saved time for an emptied field with required, without a call", async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<TimeHarness required onCommit={onCommit} />);

    await user.click(timeField());
    fireEvent.change(timeField(), { target: { value: "" } });
    await user.tab();

    expect(onCommit).not.toHaveBeenCalled();
    expect(timeField()).toHaveValue("22:00");
  });

  it("shows a message the app returns", async () => {
    const user = userEvent.setup();
    render(<TimeHarness onCommit={() => "Quiet hours must end after they start."} />);

    await user.click(timeField());
    fireEvent.change(timeField(), { target: { value: "21:00" } });
    await user.tab();

    expect(screen.getByRole("alert")).toHaveTextContent("Quiet hours must end after they start.");
  });
});

interface DateHarnessProps {
  value?: string;
  onCommit?: (value: string) => FieldVerdict | Promise<FieldVerdict>;
  required?: boolean;
  disabled?: boolean;
}

function DateHarness({ value = "2026-03-14", onCommit = () => undefined, required, disabled }: DateHarnessProps) {
  return <DateField label="Release date" value={value} onCommit={onCommit} required={required} disabled={disabled} />;
}

const dateField = () => screen.getByLabelText("Release date");

describe("DateField", () => {
  it("shows the saved date in a date field named by the row's label", () => {
    render(<DateHarness />);

    expect(dateField()).toHaveValue("2026-03-14");
    expect(dateField()).toHaveAttribute("type", "date");
  });

  it("commits a changed date on blur", async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<DateHarness onCommit={onCommit} />);

    await user.click(dateField());
    fireEvent.change(dateField(), { target: { value: "2026-04-01" } });
    expect(onCommit).not.toHaveBeenCalled();
    await user.tab();

    expect(onCommit).toHaveBeenCalledWith("2026-04-01");
  });

  it("commits a changed date on Return", async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<DateHarness onCommit={onCommit} />);

    await user.click(dateField());
    fireEvent.change(dateField(), { target: { value: "2026-04-01" } });
    await user.keyboard("{Enter}");

    expect(onCommit).toHaveBeenCalledWith("2026-04-01");
  });

  it("makes no call when the date was not changed", async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<DateHarness onCommit={onCommit} />);

    await user.click(dateField());
    await user.tab();

    expect(onCommit).not.toHaveBeenCalled();
  });

  it("commits an empty value when it is cleared without required", async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<DateHarness onCommit={onCommit} />);

    await user.click(dateField());
    fireEvent.change(dateField(), { target: { value: "" } });
    await user.tab();

    expect(onCommit).toHaveBeenCalledWith("");
  });

  it("restores the saved date for an emptied field with required, without a call", async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<DateHarness required onCommit={onCommit} />);

    await user.click(dateField());
    fireEvent.change(dateField(), { target: { value: "" } });
    await user.tab();

    expect(onCommit).not.toHaveBeenCalled();
    expect(dateField()).toHaveValue("2026-03-14");
  });

  it("shows a message the app returns and keeps the chosen date", async () => {
    const user = userEvent.setup();
    render(<DateHarness onCommit={() => "The release cannot be in the past."} />);

    await user.click(dateField());
    fireEvent.change(dateField(), { target: { value: "2026-01-02" } });
    await user.tab();

    expect(screen.getByRole("alert")).toHaveTextContent("The release cannot be in the past.");
    expect(dateField()).toHaveValue("2026-01-02");
  });

  it("restores the saved date and clears the message on Escape", async () => {
    const user = userEvent.setup();
    render(<DateHarness onCommit={() => "The release cannot be in the past."} />);

    await user.click(dateField());
    fireEvent.change(dateField(), { target: { value: "2026-01-02" } });
    await user.tab();
    await screen.findByRole("alert");
    await user.click(dateField());
    await user.keyboard("{Escape}");

    expect(dateField()).toHaveValue("2026-03-14");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("restores the saved date on Escape while the draft is dirty", async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<DateHarness onCommit={onCommit} />);

    await user.click(dateField());
    fireEvent.change(dateField(), { target: { value: "2026-04-01" } });
    await user.keyboard("{Escape}");
    await user.tab();

    expect(dateField()).toHaveValue("2026-03-14");
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("disables the input when disabled", () => {
    render(<DateHarness disabled />);

    expect(dateField()).toBeDisabled();
  });
});

interface NumberHarnessProps {
  value?: number;
  onCommit?: (value: number) => FieldVerdict | Promise<FieldVerdict>;
  texts?: Parameters<typeof NumberField>[0]["texts"];
}

function NumberHarness({ value = 8, onCommit = () => undefined, texts }: NumberHarnessProps) {
  return <NumberField label="Parallel jobs" value={value} onCommit={onCommit} min={1} max={64} texts={texts} />;
}

const numberField = () => screen.getByRole("spinbutton", { name: "Parallel jobs" });

describe("NumberField", () => {
  it("shows the saved number in a field named by the row's label", () => {
    render(<NumberHarness value={8} />);

    expect(numberField()).toHaveValue(8);
  });

  it("calls onCommit with the number for a value in range", async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<NumberHarness onCommit={onCommit} />);

    await user.clear(numberField());
    await user.type(numberField(), "42");
    await user.tab();

    expect(onCommit).toHaveBeenCalledWith(42);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    ["above the range", "250"],
    ["below the range", "0"],
    ["not a whole number", "2.5"],
  ])("shows the range and makes no call for a value %s", async (_name, typed) => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<NumberHarness onCommit={onCommit} />);

    await user.clear(numberField());
    await user.type(numberField(), typed);
    await user.tab();

    expect(screen.getByRole("alert")).toHaveTextContent("Enter a whole number from 1 to 64.");
    expect(numberField()).toHaveAttribute("aria-invalid", "true");
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("restores the saved number for an empty field without a call", async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<NumberHarness value={8} onCommit={onCommit} />);

    await user.clear(numberField());
    await user.tab();

    expect(numberField()).toHaveValue(8);
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the app's own range text when it passes one", async () => {
    const user = userEvent.setup();
    render(<NumberHarness texts={{ range: (min, max) => `Zwischen ${min} und ${max}.` }} />);

    await user.clear(numberField());
    await user.type(numberField(), "999");
    await user.tab();

    expect(screen.getByRole("alert")).toHaveTextContent("Zwischen 1 und 64.");
  });

  it("shows a message the app returns", async () => {
    const user = userEvent.setup();
    render(<NumberHarness onCommit={() => "Too many for this machine."} />);

    await user.clear(numberField());
    await user.type(numberField(), "40");
    await user.tab();

    expect(screen.getByRole("alert")).toHaveTextContent("Too many for this machine.");
  });

  describe("without both ends", () => {
    async function typeAndLeave(user: ReturnType<typeof userEvent.setup>, typed: string) {
      await user.clear(numberField());
      await user.type(numberField(), typed);
      await user.tab();
    }

    it.each([
      ["a small number", "7", 7],
      ["a huge number", "1234567890", 1234567890],
      ["a negative number", "-15", -15],
      ["zero", "0", 0],
    ])("commits %s", async (_name, typed, expected) => {
      const user = userEvent.setup();
      const onCommit = vi.fn();
      render(<NumberField label="Parallel jobs" value={8} onCommit={onCommit} />);

      await typeAndLeave(user, typed);

      expect(onCommit).toHaveBeenCalledWith(expected);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it.each([
      ["a fraction", "1.5"],
      ["an exponent that is a fraction", "1e-1"],
    ])("asks for a whole number and makes no call for %s", async (_name, typed) => {
      const user = userEvent.setup();
      const onCommit = vi.fn();
      render(<NumberField label="Parallel jobs" value={8} onCommit={onCommit} />);

      await typeAndLeave(user, typed);

      expect(screen.getByRole("alert")).toHaveTextContent("Enter a whole number.");
      expect(numberField()).toHaveAttribute("aria-invalid", "true");
      expect(onCommit).not.toHaveBeenCalled();
    });

    it("asks for a whole number with only one end set", async () => {
      const user = userEvent.setup();
      const onCommit = vi.fn();
      render(<NumberField label="Parallel jobs" value={8} onCommit={onCommit} min={1} />);

      await typeAndLeave(user, "2.5");

      expect(screen.getByRole("alert")).toHaveTextContent("Enter a whole number.");
      expect(onCommit).not.toHaveBeenCalled();
    });

    it("shows the app's own text for it", async () => {
      const user = userEvent.setup();
      render(<NumberField label="Parallel jobs" value={8} onCommit={() => undefined} texts={{ whole: "Bitte eine ganze Zahl." }} />);

      await typeAndLeave(user, "1.5");

      expect(screen.getByRole("alert")).toHaveTextContent("Bitte eine ganze Zahl.");
    });
  });

  it("shows the saved spelling for a number equal to the saved one, without a commit", async () => {
    const user = userEvent.setup();
    const onCommit = vi.fn();
    render(<NumberHarness value={5} onCommit={onCommit} />);

    await user.clear(numberField());
    await user.type(numberField(), "05");
    await user.tab();

    expect(onCommit).not.toHaveBeenCalled();
    expect(numberField()).toHaveDisplayValue("5");
  });

  describe("when the row goes away", () => {
    it("commits a step that waited for its pause", () => {
      const onCommit = vi.fn();
      const { unmount } = render(<NumberHarness value={8} onCommit={onCommit} />);
      fireEvent.change(numberField(), { target: { value: "9" } });

      unmount();

      expect(onCommit).toHaveBeenCalledWith(9);
    });

    it("drops a draft out of range", () => {
      const onCommit = vi.fn();
      const { unmount } = render(<NumberHarness value={8} onCommit={onCommit} />);
      fireEvent.change(numberField(), { target: { value: "250" } });

      unmount();

      expect(onCommit).not.toHaveBeenCalled();
    });
  });

  describe("steps", () => {
    it("commits a stepped value after 300 ms", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        const onCommit = vi.fn();
        render(<NumberHarness value={8} onCommit={onCommit} />);

        fireEvent.change(numberField(), { target: { value: "9" } });
        await act(async () => {
          vi.advanceTimersByTime(299);
        });
        expect(onCommit).not.toHaveBeenCalled();

        await act(async () => {
          vi.advanceTimersByTime(1);
        });
        expect(onCommit).toHaveBeenCalledWith(9);
      } finally {
        vi.useRealTimers();
      }
    });

    it("commits only the last of several quick steps", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        const onCommit = vi.fn();
        render(<NumberHarness value={8} onCommit={onCommit} />);

        fireEvent.change(numberField(), { target: { value: "9" } });
        await act(async () => {
          vi.advanceTimersByTime(200);
        });
        fireEvent.change(numberField(), { target: { value: "10" } });
        await act(async () => {
          vi.advanceTimersByTime(400);
        });

        expect(onCommit).toHaveBeenCalledTimes(1);
        expect(onCommit).toHaveBeenCalledWith(10);
      } finally {
        vi.useRealTimers();
      }
    });

    it("does not commit a typed value without a blur or Return", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
        const onCommit = vi.fn();
        render(<NumberHarness value={8} onCommit={onCommit} />);

        await user.clear(numberField());
        await user.type(numberField(), "12");
        await act(async () => {
          vi.advanceTimersByTime(1000);
        });

        expect(onCommit).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it("does not commit a stepped value that is out of range", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        const onCommit = vi.fn();
        render(<NumberHarness value={8} onCommit={onCommit} />);

        fireEvent.change(numberField(), { target: { value: "65" } });
        await act(async () => {
          vi.advanceTimersByTime(1000);
        });

        expect(onCommit).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
