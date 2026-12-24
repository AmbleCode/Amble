import { describe, expect, it, vi } from "vitest";
import type { TerminalAppearanceDeviceSettings } from "@amble/plugin/client/terminal-appearance";
import { terminalAppearancePatch, validateTerminalAppearanceUpdate } from "./index";

vi.mock("@/components/settings/search-select", () => ({ SettingsSearchSelect: () => null }));
vi.mock("@/components/settings/text-file-selection", () => ({ TextFileSelection: () => null }));

describe("Terminal Appearance extension persistence", () => {
  it("retains existing device overrides and merges against the latest saved value", () => {
    const saved = {
      terminalAppearance: { fontSize: 16, colors: { red: "#aabbcc" } },
      theme: "dark",
    };
    expect(
      terminalAppearancePatch(saved, (current) => ({
        terminalAppearance: { ...current.terminalAppearance, fontSize: 14.5 },
      })),
    ).toEqual({ terminalAppearance: { fontSize: 14.5, colors: { red: "#aabbcc" } } });
    expect(saved.terminalAppearance.fontSize).toBe(16);
    expect(terminalAppearancePatch(saved, { terminalAppearance: {} })).toEqual({
      terminalAppearance: {},
    });
    expect(saved.theme).toBe("dark");
  });

  it.each([
    null,
    [],
    { fontSize: 23 },
    { fontSize: 8 },
    { fontSize: Infinity },
    { fontFamily: "url(https://invalid)" },
    { colors: { red: "private content" } },
    { colors: { unknown: "#123456" } },
    { colors: [] },
    { command: "execute" },
  ])("rejects malformed appearance writes: %j", (input) => {
    expect(() => validateTerminalAppearanceUpdate(input)).toThrow("TERMINAL_APPEARANCE_INVALID");
  });

  it("normalizes valid colors and rejects writes to other device preferences", () => {
    expect(validateTerminalAppearanceUpdate({ colors: { red: "#AbC" } })).toEqual({
      colors: { red: "#aabbcc" },
    });
    expect(() => terminalAppearancePatch({}, { theme: "light" } as never)).toThrow(
      "TERMINAL_APPEARANCE_INVALID",
    );
  });

  it("keeps saved overrides intact when a rejected updater changes its input", () => {
    const saved = { terminalAppearance: { colors: { red: "#123456" } } };
    const corrupt = (current: TerminalAppearanceDeviceSettings) => {
      current.terminalAppearance!.colors!.red = "invalid";
      return current;
    };
    expect(() => terminalAppearancePatch(saved, corrupt)).toThrow("TERMINAL_APPEARANCE_INVALID");
    expect(saved.terminalAppearance.colors.red).toBe("#123456");
  });
});
