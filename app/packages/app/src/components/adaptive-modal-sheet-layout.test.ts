// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import { presentsAsCompactSheet } from "@/components/adaptive-modal-sheet-layout";

describe("presentsAsCompactSheet", () => {
  it("keeps the compact sheet in a phone-sized preview webview with webOverlay sheets", () => {
    expect(
      presentsAsCompactSheet({
        compact: true,
        isWeb: true,
        webOverlay: true,
        isElectronHost: false,
      }),
    ).toBe(true);
  });

  it("keeps the overlay card for compact webOverlay sheets in the Electron host", () => {
    expect(
      presentsAsCompactSheet({
        compact: true,
        isWeb: true,
        webOverlay: true,
        isElectronHost: true,
      }),
    ).toBe(false);
  });

  it("keeps the compact sheet for Electron sheets that never cover a resident preview", () => {
    expect(
      presentsAsCompactSheet({
        compact: true,
        isWeb: true,
        webOverlay: false,
        isElectronHost: true,
      }),
    ).toBe(true);
  });

  it("presents the compact sheet on native", () => {
    expect(
      presentsAsCompactSheet({
        compact: true,
        isWeb: false,
        webOverlay: false,
        isElectronHost: false,
      }),
    ).toBe(true);
  });

  it("keeps the desktop card above the compact breakpoint", () => {
    expect(
      presentsAsCompactSheet({
        compact: false,
        isWeb: true,
        webOverlay: false,
        isElectronHost: false,
      }),
    ).toBe(false);
  });
});
