import { describe, expect, it } from "vitest";
import {
  ambleControlOf,
  isAppAllowlisted,
  normalizeAmbleControl,
  widensAmbleControl,
  MAX_ALLOWED_APPS,
  normalizeAppName,
  normalizeComputerUseSettings,
} from "./settings.js";

describe("computer-use settings", () => {
  it("is off with an empty allowlist when nothing was stored", () => {
    expect(normalizeComputerUseSettings(undefined)).toEqual({
      enabled: false,
      appAllowlist: [],
      ambleControl: { enabled: false, mode: "ask", bots: false },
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

describe("Amble control setting", () => {
  const isAmble = (name: string) => normalizeAppName(name) === "amble";

  it("stays off for an older stored config that has no such field", () => {
    const settings = normalizeComputerUseSettings({ enabled: true, appAllowlist: ["Amble"] });
    expect(settings.ambleControl).toEqual({ enabled: false, mode: "ask", bots: false });
    expect(ambleControlOf({ enabled: true, appAllowlist: [] })).toEqual({
      enabled: false,
      mode: "ask",
      bots: false,
    });
  });

  it("turns on only for an explicit true and falls back to the stricter mode", () => {
    expect(normalizeAmbleControl({ enabled: "yes", mode: "allowed_apps" }).enabled).toBe(false);
    expect(normalizeAmbleControl({ enabled: true, mode: "anything" })).toEqual({
      enabled: true,
      mode: "ask",
      bots: false,
    });
    expect(normalizeAmbleControl({ enabled: true, mode: "allowed_apps" })).toEqual({
      enabled: true,
      mode: "allowed_apps",
      bots: false,
    });
    expect(normalizeAmbleControl("on")).toEqual({ enabled: false, mode: "ask", bots: false });
  });

  it("turns the Bots switch on only for an explicit true", () => {
    expect(normalizeAmbleControl({ enabled: true, mode: "ask", bots: "yes" }).bots).toBe(false);
    expect(normalizeAmbleControl({ enabled: true, mode: "ask" }).bots).toBe(false);
    expect(normalizeAmbleControl({ enabled: true, mode: "ask", bots: true }).bots).toBe(true);
  });

  it("calls newly allowing Bots a widening", () => {
    const state = (bots: boolean) =>
      normalizeComputerUseSettings({
        enabled: true,
        ambleControl: { enabled: true, mode: "ask", bots },
      });
    expect(widensAmbleControl(state(false), state(true), (n) => n === "Amble")).toBe(true);
    expect(widensAmbleControl(state(true), state(false), (n) => n === "Amble")).toBe(false);
  });

  it("drops unknown keys and keeps the mode while the switch is off", () => {
    expect(normalizeAmbleControl({ enabled: false, mode: "allowed_apps", extra: 1 })).toEqual({
      enabled: false,
      mode: "allowed_apps",
      bots: false,
    });
  });

  it("calls only more reach over Amble widening", () => {
    const base = normalizeComputerUseSettings({ enabled: true, appAllowlist: [] });
    const on = (mode: "ask" | "allowed_apps", list: string[] = []) =>
      normalizeComputerUseSettings({
        enabled: true,
        appAllowlist: list,
        ambleControl: { enabled: true, mode },
      });
    expect(widensAmbleControl(base, on("ask"), isAmble)).toBe(true);
    expect(widensAmbleControl(on("ask"), on("allowed_apps"), isAmble)).toBe(true);
    expect(widensAmbleControl(on("allowed_apps"), on("allowed_apps", ["Amble"]), isAmble)).toBe(
      true,
    );
    expect(widensAmbleControl(on("allowed_apps", ["Amble"]), on("ask"), isAmble)).toBe(false);
    expect(widensAmbleControl(on("allowed_apps", ["Amble"]), base, isAmble)).toBe(false);
    expect(widensAmbleControl(on("ask"), on("ask", ["Notepad"]), isAmble)).toBe(false);
  });
});
