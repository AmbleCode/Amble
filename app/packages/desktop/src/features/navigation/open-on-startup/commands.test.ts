import { describe, expect, it, vi } from "vitest";
import { createOpenOnStartupCommandHandlers } from "./index";

function fixture(platform = "win32", isPackaged = true) {
  const state: Electron.LoginItemSettings = {
    openAtLogin: false,
    executableWillLaunchAtLogin: false,
    status: "not-registered",
    wasOpenedAtLogin: false,
    launchItems: [],
  };
  const loginItems = {
    getLoginItemSettings: vi.fn((_options?: Electron.LoginItemSettingsOptions) => ({ ...state })),
    setLoginItemSettings: vi.fn((value: { openAtLogin?: boolean }) => {
      state.openAtLogin = value.openAtLogin ?? false;
      state.executableWillLaunchAtLogin = state.openAtLogin;
      state.status = state.openAtLogin ? "enabled" : "not-registered";
    }),
  };
  const handlers = createOpenOnStartupCommandHandlers({
    platform,
    isPackaged,
    executablePath: "C:\\Program Files\\Amble Studio\\Amble Foundation.exe",
    loginItems,
  });
  return { state, loginItems, handlers };
}

describe("open on startup", () => {
  it.each(["win32", "darwin"])("reads native state without registering on %s", (platform) => {
    const { state, handlers, loginItems } = fixture(platform);
    expect(handlers.get_open_on_startup()).toEqual({
      available: true,
      enabled: false,
      status: "disabled",
    });
    state.openAtLogin = true;
    state.executableWillLaunchAtLogin = true;
    state.status = "enabled";
    expect(handlers.get_open_on_startup()).toEqual({
      available: true,
      enabled: true,
      status: "enabled",
    });
    expect(loginItems.setLoginItemSettings).not.toHaveBeenCalled();
  });

  it.each(["win32", "darwin"])("enables and removes the native registration on %s", (platform) => {
    const { handlers, loginItems } = fixture(platform);
    for (const enabled of [true, false]) {
      expect(handlers.set_open_on_startup({ enabled })).toEqual({
        available: true,
        enabled,
        status: enabled ? "enabled" : "disabled",
      });
      const options =
        platform === "win32"
          ? {
              path: '"C:\\Program Files\\Amble Studio\\Amble Foundation.exe"',
              args: [],
              enabled,
            }
          : {};
      expect(loginItems.setLoginItemSettings).toHaveBeenLastCalledWith({
        ...options,
        openAtLogin: enabled,
      });
      const { enabled: _enabled, ...readOptions } = options as Record<string, unknown>;
      expect(loginItems.getLoginItemSettings).toHaveBeenLastCalledWith(readOptions);
    }
  });

  it("reads Windows approval for an enabled installation whose path contains spaces", () => {
    const { handlers, loginItems, state } = fixture();
    state.openAtLogin = true;
    // Electron 44.2.0's approval lookup parses an unquoted path as a command line.
    // The native read-only reproduction is recorded in the feature's repair evidence.
    loginItems.getLoginItemSettings.mockImplementation((options) => ({
      ...state,
      executableWillLaunchAtLogin:
        options?.path === '"C:\\Program Files\\Amble Studio\\Amble Foundation.exe"',
    }));
    expect(handlers.get_open_on_startup()).toEqual({
      available: true,
      enabled: true,
      status: "enabled",
    });
    expect(loginItems.setLoginItemSettings).not.toHaveBeenCalled();
  });

  it.each([undefined, {}, { enabled: "true" }, { enabled: 1 }, { enabled: true, path: "other" }])(
    "rejects invalid or executable-selecting input %j before native operations",
    (args) => {
      const { handlers, loginItems } = fixture();
      expect(() => handlers.set_open_on_startup(args)).toThrow("DESKTOP_STARTUP_INVALID_INPUT");
      expect(loginItems.setLoginItemSettings).not.toHaveBeenCalled();
      expect(loginItems.getLoginItemSettings).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["linux", true, "unsupported-platform"],
    ["win32", false, "development"],
    ["darwin", false, "development"],
  ] as const)(
    "does not register an unsupported/development binary on %s",
    (platform, packaged, reason) => {
      const { handlers, loginItems } = fixture(platform, packaged);
      expect(handlers.get_open_on_startup()).toEqual({ available: false, reason });
      expect(() => handlers.set_open_on_startup({ enabled: true })).toThrow(
        "DESKTOP_STARTUP_UNAVAILABLE",
      );
      expect(loginItems.getLoginItemSettings).not.toHaveBeenCalled();
      expect(loginItems.setLoginItemSettings).not.toHaveBeenCalled();
    },
  );

  it("reports macOS approval separately from enabled", () => {
    const { handlers, state } = fixture("darwin");
    state.openAtLogin = true;
    state.status = "requires-approval";
    expect(handlers.get_open_on_startup()).toEqual({
      available: true,
      enabled: false,
      status: "requires-approval",
    });
  });

  it("reports Windows Startup Apps disabling an existing registration", () => {
    const { handlers, state } = fixture();
    state.openAtLogin = true;
    expect(handlers.get_open_on_startup()).toEqual({
      available: true,
      enabled: false,
      status: "blocked",
    });
  });

  it("redacts native read/write failures", () => {
    const { handlers, loginItems } = fixture();
    loginItems.getLoginItemSettings.mockImplementation(() => {
      throw new Error("private filesystem path");
    });
    expect(() => handlers.get_open_on_startup()).toThrow(/^DESKTOP_STARTUP_READ_FAILED$/);
    loginItems.setLoginItemSettings.mockImplementation(() => {
      throw new Error("private filesystem path");
    });
    expect(() => handlers.set_open_on_startup({ enabled: true })).toThrow(
      /^DESKTOP_STARTUP_SAVE_FAILED$/,
    );
  });

  it("does not report a silently ignored native save as success", () => {
    const { handlers, loginItems } = fixture();
    loginItems.setLoginItemSettings.mockImplementation(() => {});
    expect(() => handlers.set_open_on_startup({ enabled: true })).toThrow(
      "DESKTOP_STARTUP_SAVE_FAILED",
    );
  });

  it("does not report removal when native registration remains blocked", () => {
    const { handlers, loginItems, state } = fixture();
    state.openAtLogin = true;
    loginItems.setLoginItemSettings.mockImplementation(() => {});
    expect(() => handlers.set_open_on_startup({ enabled: false })).toThrow(
      "DESKTOP_STARTUP_SAVE_FAILED",
    );
  });
});
