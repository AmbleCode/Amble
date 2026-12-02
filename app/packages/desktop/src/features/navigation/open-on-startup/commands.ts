type LoginItems = Pick<Electron.App, "getLoginItemSettings" | "setLoginItemSettings">;

/** Only Main supplies the executable and native API; renderer input is a boolean. */
export function createOpenOnStartupCommandHandlers({
  platform,
  isPackaged,
  executablePath,
  loginItems,
}: {
  platform: string;
  isPackaged: boolean;
  executablePath: string;
  loginItems: LoginItems;
}) {
  let unavailable: "unsupported-platform" | "development" | null = null;
  if (platform !== "win32" && platform !== "darwin") unavailable = "unsupported-platform";
  else if (!isPackaged) unavailable = "development";
  // NSIS installs in a stable directory. Never register the development Electron binary.
  // Electron 44.2.0 parses the Windows approval lookup path as a command line.
  // Quote it so installations under Program Files or a spaced user path match.
  // The native writer accepts the same quoted path without changing registration.
  const options = platform === "win32" ? { path: `"${executablePath}"`, args: [] } : {};

  function read() {
    if (unavailable) return { available: false as const, reason: unavailable };
    const settings = loginItems.getLoginItemSettings(options);
    let status: "enabled" | "disabled" | "requires-approval" | "blocked" = settings.openAtLogin
      ? "enabled"
      : "disabled";
    if (platform === "darwin" && settings.status === "requires-approval") {
      status = "requires-approval";
    } else if (
      platform === "win32" &&
      settings.openAtLogin &&
      !settings.executableWillLaunchAtLogin
    ) {
      status = "blocked";
    }
    return { available: true as const, enabled: status === "enabled", status };
  }

  return {
    get_open_on_startup: () => {
      try {
        return read();
      } catch {
        throw new Error("DESKTOP_STARTUP_READ_FAILED");
      }
    },
    set_open_on_startup: (args?: Record<string, unknown>) => {
      if (typeof args?.enabled !== "boolean" || Object.keys(args).length !== 1) {
        throw new Error("DESKTOP_STARTUP_INVALID_INPUT");
      }
      if (unavailable) throw new Error("DESKTOP_STARTUP_UNAVAILABLE");
      try {
        loginItems.setLoginItemSettings({
          ...options,
          openAtLogin: args.enabled,
          ...(platform === "win32" ? { enabled: args.enabled } : {}),
        });
        const state = read();
        if (state.available && state.status === "disabled" && args.enabled) {
          throw new Error("DESKTOP_STARTUP_SAVE_FAILED");
        }
        if (state.available && state.status !== "disabled" && !args.enabled) {
          throw new Error("DESKTOP_STARTUP_SAVE_FAILED");
        }
        return state;
      } catch {
        throw new Error("DESKTOP_STARTUP_SAVE_FAILED");
      }
    },
  };
}
