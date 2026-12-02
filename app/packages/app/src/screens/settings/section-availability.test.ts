import { describe, expect, it } from "vitest";
import { isSectionListed, resolveSectionAccess } from "./section-availability";

const shortcuts = { hardwareKeyboardOnly: true };
const watch = { requiresWatchCompanion: true };
const desktop = {
  isDesktopApp: true,
  isWeb: true,
  hardwareKeyboardPresent: false,
  watchCompanionAvailable: false,
};
const touch = {
  isDesktopApp: false,
  isWeb: false,
  hardwareKeyboardPresent: false,
  watchCompanionAvailable: false,
};

describe("resolveSectionAccess", () => {
  it("offers hardware-keyboard pages on desktop before any key event", () => {
    expect(resolveSectionAccess(shortcuts, desktop)).toBe("available");
    expect(isSectionListed(shortcuts, desktop)).toBe(true);
  });

  it("keeps keyboard-only pages hidden on devices without a keyboard", () => {
    expect(resolveSectionAccess(shortcuts, touch)).toBe("needs-keyboard");
    expect(isSectionListed(shortcuts, touch)).toBe(false);
  });

  it("offers them once a keyboard is detected", () => {
    expect(resolveSectionAccess(shortcuts, { ...touch, hardwareKeyboardPresent: true })).toBe(
      "available",
    );
  });

  it("redirects pages from the wrong kind of device instead of rendering nothing", () => {
    expect(resolveSectionAccess({ desktopOnly: true }, touch)).toBe("redirect");
    expect(resolveSectionAccess({ webOnly: true }, touch)).toBe("redirect");
    expect(resolveSectionAccess({ desktopOnly: true }, desktop)).toBe("available");
  });

  it("lists the Apple Watch page only where the companion module exists", () => {
    expect(resolveSectionAccess(watch, touch)).toBe("redirect");
    expect(isSectionListed(watch, touch)).toBe(false);
    expect(resolveSectionAccess(watch, { ...desktop, watchCompanionAvailable: true })).toBe(
      "available",
    );
    expect(isSectionListed(watch, { ...desktop, watchCompanionAvailable: true })).toBe(true);
  });
});
