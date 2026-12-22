import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "../index";

let broken = true;

function Bomb() {
  if (broken) throw new Error("Demo failure");
  return <p>All fine</p>;
}

function renderBoundary(props: Omit<ComponentProps<typeof ErrorBoundary>, "children"> = {}) {
  render(
    <ErrorBoundary {...props}>
      <Bomb />
    </ErrorBoundary>,
  );
}

beforeEach(() => {
  broken = true;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ErrorBoundary", () => {
  it("renders its children while nothing fails", () => {
    broken = false;

    renderBoundary();

    expect(screen.getByText("All fine")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows an alert with the English title and the error message instead of a crashing child", () => {
    renderBoundary();

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Something went wrong");
    expect(alert).toHaveTextContent("Demo failure");
    expect(screen.queryByText("All fine")).not.toBeInTheDocument();
  });

  it("hands the crash to onCrash as a report that starts with the message", () => {
    const onCrash = vi.fn();

    renderBoundary({ onCrash });

    expect(onCrash).toHaveBeenCalledWith(expect.stringMatching(/^UI crash: Demo failure/));
  });

  it("shows the fallback without an onCrash callback", () => {
    renderBoundary();

    expect(screen.getByRole("alert")).toHaveTextContent("Demo failure");
  });

  it("renders the children again on Try again once the cause is gone", async () => {
    renderBoundary();
    broken = false;

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(screen.getByText("All fine")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the crash screen again when Try again meets the same failure", async () => {
    renderBoundary();

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Demo failure");
  });

  it.each([
    ["null", null, "null"],
    ["undefined", undefined, "undefined"],
    ["a string", "Demo string failure", "Demo string failure"],
  ])("shows the crash screen for a thrown %s", (_case, thrown, shown) => {
    function Thrower(): never {
      // A non-Error is what this case is about.
      // eslint-disable-next-line @typescript-eslint/only-throw-error
      throw thrown;
    }
    const onCrash = vi.fn();

    render(
      <ErrorBoundary onCrash={onCrash}>
        <Thrower />
      </ErrorBoundary>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(shown);
    expect(onCrash).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^UI crash: ${shown}`)));
  });

  describe("resetKey", () => {
    function Page({ resetKey }: { resetKey: string }) {
      return (
        <ErrorBoundary resetKey={resetKey}>
          <Bomb />
        </ErrorBoundary>
      );
    }

    it("renders the children again when it changes", () => {
      const { rerender } = render(<Page resetKey="inbox" />);
      broken = false;

      rerender(<Page resetKey="archive" />);

      expect(screen.getByText("All fine")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("keeps the crash screen while it stays the same", () => {
      const { rerender } = render(<Page resetKey="inbox" />);
      broken = false;

      rerender(<Page resetKey="inbox" />);

      expect(screen.getByRole("alert")).toHaveTextContent("Demo failure");
    });
  });

  describe("the log", () => {
    it("shows no hint and no log button without onOpenLog", () => {
      renderBoundary();

      expect(screen.queryByText("The error was written to the log.")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Open Log Folder" })).not.toBeInTheDocument();
    });

    it("shows the hint and a log button that calls onOpenLog when the app passes it", async () => {
      const onOpenLog = vi.fn();
      renderBoundary({ onOpenLog });

      expect(screen.getByText("The error was written to the log.")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Open Log Folder" }));

      expect(onOpenLog).toHaveBeenCalled();
    });
  });

  describe("texts", () => {
    it("shows the app's texts instead of the English ones", () => {
      renderBoundary({
        onOpenLog: () => {},
        texts: {
          title: "Etwas ist schiefgelaufen",
          hint: "Der Fehler steht im Protokoll.",
          tryAgain: "Erneut versuchen",
          openLog: "Protokollordner öffnen",
        },
      });

      expect(screen.getByRole("alert")).toHaveTextContent("Etwas ist schiefgelaufen");
      expect(screen.getByText("Der Fehler steht im Protokoll.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Protokollordner öffnen" })).toBeInTheDocument();
    });

    it("keeps the English defaults for the texts the app leaves out", () => {
      renderBoundary({ onOpenLog: () => {}, texts: { title: "Etwas ist schiefgelaufen", tryAgain: "Erneut versuchen" } });

      expect(screen.getByRole("alert")).toHaveTextContent("Etwas ist schiefgelaufen");
      expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeInTheDocument();
      expect(screen.getByText("The error was written to the log.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Open Log Folder" })).toBeInTheDocument();
    });
  });
});
