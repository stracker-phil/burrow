import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetToasts, shownToasts, StatusValue, type StatusTone } from "../index";

const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");

function stubClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
}

afterEach(() => {
  resetToasts();
  if (original) Object.defineProperty(navigator, "clipboard", original);
  else Reflect.deleteProperty(navigator, "clipboard");
});

const status = () => screen.getByRole("button", { name: /1\.4\.2/ });

describe("StatusValue", () => {
  describe("copying", () => {
    it("copies the value and says so in a success toast", async () => {
      const user = userEvent.setup();
      const writeText = vi.fn().mockResolvedValue(undefined);
      stubClipboard(writeText);
      render(<StatusValue label="Version" value="1.4.2" />);

      await user.click(status());

      await waitFor(() => expect(shownToasts()).toEqual([expect.objectContaining({ kind: "success", message: "Copied Version" })]));
      expect(writeText).toHaveBeenCalledWith("1.4.2");
    });

    it("copies copyText in place of the shown value", async () => {
      const user = userEvent.setup();
      const writeText = vi.fn().mockResolvedValue(undefined);
      stubClipboard(writeText);
      render(<StatusValue label="Data folder" value="1.4.2" copyText="/srv/example/data/1.4.2" />);

      await user.click(status());

      await waitFor(() => expect(shownToasts()).toHaveLength(1));
      expect(writeText).toHaveBeenCalledWith("/srv/example/data/1.4.2");
    });

    it("shows an error toast when the clipboard refuses", async () => {
      const user = userEvent.setup();
      stubClipboard(vi.fn().mockRejectedValue(new Error("denied")));
      render(<StatusValue label="Version" value="1.4.2" />);

      await user.click(status());

      await waitFor(() => expect(shownToasts()).toEqual([expect.objectContaining({ kind: "error", message: "Could not copy" })]));
    });
  });

  describe("tone", () => {
    it.each([
      ["ok", "OK"],
      ["warning", "Warning"],
      ["error", "Error"],
    ] as const)("%s shows an icon named %s", (tone, name) => {
      render(<StatusValue label="Version" value="1.4.2" tone={tone} />);

      expect(screen.getByRole("img", { name })).toBeInTheDocument();
    });

    it("info shows no icon", () => {
      render(<StatusValue label="Version" value="1.4.2" tone="info" />);

      expect(screen.queryByRole("img")).not.toBeInTheDocument();
    });

    it("is info without a tone", () => {
      render(<StatusValue label="Version" value="1.4.2" />);

      expect(screen.queryByRole("img")).not.toBeInTheDocument();
      expect(status()).toHaveAttribute("data-tone", "info");
    });

    it.each<StatusTone>(["ok", "warning", "error", "info"])("carries %s as data-tone", (tone) => {
      render(<StatusValue label="Version" value="1.4.2" tone={tone} />);

      expect(status()).toHaveAttribute("data-tone", tone);
    });
  });

  it("tells that a click copies", () => {
    render(<StatusValue label="Version" value="1.4.2" />);

    expect(status()).toHaveAttribute("title", "Click to copy");
  });

  it("shows the value", () => {
    render(<StatusValue label="Version" value="1.4.2" />);

    expect(screen.getByText("1.4.2")).toBeInTheDocument();
  });

  it("uses the texts the app passes", async () => {
    const user = userEvent.setup();
    stubClipboard(vi.fn().mockResolvedValue(undefined));
    render(
      <StatusValue
        label="Version"
        value="1.4.2"
        tone="ok"
        texts={{ ok: "In Ordnung", clickToCopy: "Zum Kopieren klicken", copied: (label) => `${label} kopiert` }}
      />,
    );

    expect(screen.getByRole("img", { name: "In Ordnung" })).toBeInTheDocument();
    expect(status()).toHaveAttribute("title", "Zum Kopieren klicken");

    await user.click(status());

    await waitFor(() => expect(shownToasts()).toEqual([expect.objectContaining({ message: "Version kopiert" })]));
  });

  it("uses the app's text for a failed copy", async () => {
    const user = userEvent.setup();
    stubClipboard(vi.fn().mockRejectedValue(new Error("denied")));
    render(<StatusValue label="Version" value="1.4.2" texts={{ copyFailed: "Kopieren fehlgeschlagen" }} />);

    await user.click(status());

    await waitFor(() => expect(shownToasts()).toEqual([expect.objectContaining({ message: "Kopieren fehlgeschlagen" })]));
  });
});
