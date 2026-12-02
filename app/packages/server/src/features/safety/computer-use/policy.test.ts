import { describe, expect, it } from "vitest";
import { ComputerUseError } from "./errors.js";
import { decideComputerUseCall, isComputerUseToolName } from "./policy.js";
import type { ComputerUseSettings } from "./settings.js";

const enabled: ComputerUseSettings = { enabled: true, appAllowlist: ["TextEdit"] };

function codeOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof ComputerUseError) return error.code;
    throw error;
  }
  throw new Error("expected a refusal");
}

describe("computer-use policy", () => {
  it("recognizes only the registered tool names", () => {
    expect(isComputerUseToolName("desktop_click")).toBe(true);
    expect(isComputerUseToolName("computer_click")).toBe(false);
    expect(isComputerUseToolName("computer_scroll")).toBe(false);
    expect(isComputerUseToolName("click")).toBe(false);
    expect(isComputerUseToolName("computer_unknown")).toBe(false);
  });

  it("refuses every tool while the switch is off, before any app check", () => {
    const settings = { enabled: false, appAllowlist: ["TextEdit"] };
    expect(
      codeOf(() => decideComputerUseCall(settings, "desktop_click", { app: "TextEdit" })),
    ).toBe("COMPUTER_USE_DISABLED");
    expect(codeOf(() => decideComputerUseCall(settings, "desktop_list_apps", {}))).toBe(
      "COMPUTER_USE_DISABLED",
    );
  });

  it("maps each Amble tool to one helper tool", () => {
    expect(decideComputerUseCall(enabled, "desktop_get_app_state", { app: "TextEdit" })).toEqual({
      ocuTool: "get_app_state",
      app: "TextEdit",
    });
    expect(
      decideComputerUseCall(enabled, "desktop_secondary_action", {
        app: "TextEdit",
        element_index: 3,
      }).ocuTool,
    ).toBe("perform_secondary_action");
    expect(
      decideComputerUseCall(enabled, "desktop_type_text", {
        app: "TextEdit",
        text: "hi",
      }).ocuTool,
    ).toBe("type_text");
  });

  it("requires an app for app-scoped tools", () => {
    expect(codeOf(() => decideComputerUseCall(enabled, "desktop_click", {}))).toBe(
      "COMPUTER_USE_INPUT_INVALID",
    );
    expect(codeOf(() => decideComputerUseCall(enabled, "desktop_click", { app: "   " }))).toBe(
      "COMPUTER_USE_INPUT_INVALID",
    );
    expect(codeOf(() => decideComputerUseCall(enabled, "desktop_click", null))).toBe(
      "COMPUTER_USE_INPUT_INVALID",
    );
  });

  it("refuses an app that is not on the allowlist", () => {
    expect(codeOf(() => decideComputerUseCall(enabled, "desktop_click", { app: "Terminal" }))).toBe(
      "COMPUTER_USE_APP_NOT_ALLOWED",
    );
  });

  it("allows an allowlisted app regardless of case and spacing", () => {
    expect(
      decideComputerUseCall(enabled, "desktop_press_key", {
        app: "textedit",
        key: "Return",
      }),
    ).toEqual({ ocuTool: "press_key", app: "textedit" });
  });

  it("allows list_apps while enabled even with an empty allowlist", () => {
    const settings = { enabled: true, appAllowlist: [] };
    expect(decideComputerUseCall(settings, "desktop_list_apps", {})).toEqual({
      ocuTool: "list_apps",
    });
    expect(
      codeOf(() =>
        decideComputerUseCall(settings, "desktop_get_app_state", {
          app: "TextEdit",
        }),
      ),
    ).toBe("COMPUTER_USE_APP_NOT_ALLOWED");
  });
});
