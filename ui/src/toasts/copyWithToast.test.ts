import { afterEach, describe, expect, it, vi } from "vitest";
import { copyWithToast, resetToasts, shownToasts } from "../index";

const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");

function stubClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
}

afterEach(() => {
  resetToasts();
  if (original) Object.defineProperty(navigator, "clipboard", original);
  else Reflect.deleteProperty(navigator, "clipboard");
});

describe("copyWithToast", () => {
  describe("when the clipboard accepts the text", () => {
    it("hands the text to the clipboard", async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      stubClipboard(writeText);

      await copyWithToast("invoice-2041", "Copied invoice number");

      expect(writeText).toHaveBeenCalledWith("invoice-2041");
    });

    it("shows a success toast with the done text", async () => {
      stubClipboard(vi.fn().mockResolvedValue(undefined));

      await copyWithToast("invoice-2041", "Copied invoice number");

      expect(shownToasts()).toEqual([expect.objectContaining({ kind: "success", message: "Copied invoice number" })]);
    });

    it("resolves true", async () => {
      stubClipboard(vi.fn().mockResolvedValue(undefined));

      await expect(copyWithToast("invoice-2041", "Copied invoice number")).resolves.toBe(true);
    });
  });

  describe("when the clipboard refuses", () => {
    it("shows an error toast with the failed text the app passes", async () => {
      stubClipboard(vi.fn().mockRejectedValue(new Error("denied")));

      await copyWithToast("invoice-2041", "Kopiert", "Kopieren fehlgeschlagen");

      expect(shownToasts()).toEqual([expect.objectContaining({ kind: "error", message: "Kopieren fehlgeschlagen" })]);
    });

    it("says \"Could not copy\" without a failed text", async () => {
      stubClipboard(vi.fn().mockRejectedValue(new Error("denied")));

      await copyWithToast("invoice-2041", "Copied invoice number");

      expect(shownToasts()).toEqual([expect.objectContaining({ kind: "error", message: "Could not copy" })]);
    });

    it("resolves false and shows no success toast", async () => {
      stubClipboard(vi.fn().mockRejectedValue(new Error("denied")));

      await expect(copyWithToast("invoice-2041", "Copied invoice number")).resolves.toBe(false);
      expect(shownToasts().map((t) => t.kind)).toEqual(["error"]);
    });
  });
});
