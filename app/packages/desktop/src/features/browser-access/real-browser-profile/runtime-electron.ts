import { execFile, execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { app } from "electron";
import { getDesktopSettingsStore } from "../../../settings/desktop-settings-electron.js";
import type { DesktopCommandHandler } from "../../../settings/desktop-settings-commands.js";
import type { BrowserEnvironment, PlatformName } from "./browsers.js";
import { launchRealProfileBrowser } from "./launcher.js";
import { RealProfileRuntime } from "./runtime.js";
import { nodeSqliteBackup } from "./sqlite-backup.js";

let runtime: RealProfileRuntime | null = null;

function platformName(): PlatformName {
  return process.platform === "win32" || process.platform === "darwin" ? process.platform : "linux";
}

function nodeEnvironment(): BrowserEnvironment {
  return {
    platform: platformName(),
    env: process.env,
    homedir: os.homedir(),
    isDirectory: (p) => {
      try {
        return statSync(p).isDirectory();
      } catch {
        return false;
      }
    },
    isFile: (p) => existsSync(p) && statSync(p).isFile(),
    which: (name) => {
      try {
        const finder = process.platform === "win32" ? "where" : "which";
        const out = execFileSync(finder, [name], {
          encoding: "utf8",
          timeout: 3000,
          windowsHide: true,
        });
        return out.split(/\r?\n/)[0]?.trim() || null;
      } catch {
        return null;
      }
    },
    runStdout: (file, args) =>
      new Promise((resolve) => {
        execFile(
          file,
          args,
          { encoding: "utf8", timeout: 5000, windowsHide: true },
          (error, stdout) => resolve(error ? null : stdout),
        );
      }),
  };
}

export function getRealProfileRuntime(): RealProfileRuntime {
  runtime ??= new RealProfileRuntime({
    // Read on every use so turning the setting off applies immediately.
    isEnabled: async () => (await getDesktopSettingsStore().get()).browser.useRealProfile,
    env: nodeEnvironment(),
    snapshotRoot: path.join(app.getPath("userData"), "real-browser-profile"),
    backup: nodeSqliteBackup,
    launch: ({ executable, userDataDir }) => launchRealProfileBrowser({ executable, userDataDir }),
  });
  void runtime.sweep().catch(() => {});
  return runtime;
}

/**
 * Commands for the local app window. Opening a tab is refused unless the person has turned the
 * setting on and the asking host is this computer's own, and turning it off through the settings
 * command revokes the copies.
 */
export function createRealProfileCommandHandlers(
  base: Record<string, DesktopCommandHandler>,
  options: { localServerId(): Promise<string | null> },
): Record<string, DesktopCommandHandler> {
  const patchSettings = base.patch_desktop_settings;
  return {
    patch_desktop_settings: async (args) => {
      const result = (await patchSettings?.(args)) as { browser?: { useRealProfile?: boolean } };
      if (result?.browser?.useRealProfile === false) {
        await getRealProfileRuntime().onSettingChanged(false);
      }
      return result;
    },
    real_profile_open_tab: async (args) => {
      const serverId = typeof args?.serverId === "string" ? args.serverId.trim() : "";
      const workspaceId = typeof args?.workspaceId === "string" ? args.workspaceId.trim() : "";
      const url = typeof args?.url === "string" ? args.url : "";
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        return {
          ok: false,
          code: "REAL_PROFILE_URL_INVALID",
          message: "Enter a valid web address.",
        };
      }
      if (
        !serverId ||
        !workspaceId ||
        (parsed.protocol !== "https:" && parsed.protocol !== "http:")
      ) {
        return {
          ok: false,
          code: "REAL_PROFILE_URL_INVALID",
          message: "Only http(s) pages can be opened.",
        };
      }
      // Agents on another computer must never browse with this person's logins.
      const local = await options.localServerId().catch(() => null);
      if (serverId !== local) {
        return {
          ok: false,
          code: "REAL_PROFILE_OTHER_COMPUTER",
          message: "Your real browser profile is only used by agents on this computer.",
        };
      }
      return getRealProfileRuntime().openTab({ serverId, workspaceId, url: parsed.href });
    },
    real_profile_enabled: () => getRealProfileRuntime().isEnabled(),
    real_profile_close_tab: (args) =>
      typeof args?.browserId === "string"
        ? getRealProfileRuntime().closeTab(args.browserId)
        : false,
    real_profile_resize_tab: (args) => {
      const { browserId, width, height } = args ?? {};
      return typeof browserId === "string" &&
        Number.isInteger(width) &&
        Number.isInteger(height) &&
        (width as number) > 0 &&
        (height as number) > 0 &&
        (width as number) <= 10_000 &&
        (height as number) <= 10_000
        ? getRealProfileRuntime().resizeTab(browserId, width as number, height as number)
        : false;
    },
  };
}
