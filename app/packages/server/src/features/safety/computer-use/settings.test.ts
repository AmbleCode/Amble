import { describe, expect, it } from "vitest";
import {
  isAppAllowlisted,
  MAX_ALLOWED_APPS,
  normalizeAppName,
  normalizeComputerUseSettings,
} from "./settings.js";

describe("computer-use settings", () => {
  it("is off with an empty allowlist when nothing was stored", () => {
    expect(normalizeComputerUseSettings(undefined)).toEqual({
      enabled: false,
      appAllowlist: [],
    });
  });

  it("treats only an explicit true as enabled", () => {
    expect(normalizeComputerUseSettings({ enabled: "yes" }).enabled).toBe(false);
    expect(normalizeComputerUseSettings({ enabled: 1 }).enabled).toBe(false);
    expect(normalizeComputerUseSettings({ enabled: true }).enabled).toBe(true);
  });

  it("trims, collapses whitespace, drops blanks and deduplicates case-insensitively", () => {
    const settings = normalizeComputerUseSettings({
      enabled: true,
      appAllowlist: ["  Google   Chrome ", "", "   ", "google chrome", "TextEdit", null, 42],
    });
    expect(settings.appAllowlist).toEqual(["Google Chrome", "TextEdit"]);
  });

  it("bounds the allowlist and rejects over-long names", () => {
    const names = Array.from({ length: MAX_ALLOWED_APPS + 10 }, (_value, index) => `App ${index}`);
    names.push("x".repeat(500));
    const settings = normalizeComputerUseSettings({ enabled: true, appAllowlist: names });
    expect(settings.appAllowlist).toHaveLength(MAX_ALLOWED_APPS);
    expect(settings.appAllowlist).not.toContain("x".repeat(500));
  });

  it("matches app names without case or spacing sensitivity", () => {
    const settings = { enabled: true, appAllowlist: ["Google Chrome"] };
    expect(isAppAllowlisted(settings, "google chrome")).toBe(true);
    expect(isAppAllowlisted(settings, "  Google   Chrome ")).toBe(true);
    expect(isAppAllowlisted(settings, "Google Chrome Canary")).toBe(false);
    expect(isAppAllowlisted(settings, "")).toBe(false);
  });

  it("treats a Windows .exe suffix as the same application", () => {
    const settings = { enabled: true, appAllowlist: ["Notepad"] };
    expect(isAppAllowlisted(settings, "notepad.exe")).toBe(true);
    expect(normalizeAppName("Notepad.EXE")).toBe("notepad");
    expect(
      normalizeComputerUseSettings({ enabled: true, appAllowlist: ["Notepad", "notepad.exe"] })
        .appAllowlist,
    ).toEqual(["Notepad"]);
  });

  it("does not treat a prefix or glob as a match", () => {
    const settings = { enabled: true, appAllowlist: ["Code"] };
    expect(isAppAllowlisted(settings, "Code*")).toBe(false);
    expect(isAppAllowlisted(settings, "Visual Studio Code")).toBe(false);
    expect(normalizeAppName("  A   B  ")).toBe("a b");
  });
});
