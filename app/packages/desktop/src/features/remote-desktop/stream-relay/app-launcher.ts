import { spawn } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { extname, isAbsolute, join } from "node:path";
import { shell } from "electron";
import type { ConfiguredStreamApp } from "./source-registry.js";
import { findWindowsAppShortcut } from "./app-icons.js";
import type { StreamResolvedAppLaunchDocument } from "@getpaseo/protocol/remote-desktop";
import {
  canLaunchConfiguredDocument,
  resolveConfiguredDocumentLaunch,
} from "./native-tool-adapter.js";

const COMMAND_NAME = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;

export function canLaunchConfiguredApp(app: ConfiguredStreamApp): boolean {
  const target = app.targetRef.trim();
  return isAbsolute(target) || (app.kind === "command" && COMMAND_NAME.test(target));
}

/** Runs only the saved target, without interpreting remote input as shell syntax. */
export async function launchConfiguredApp(
  app: ConfiguredStreamApp,
  isCurrent: () => boolean,
  document?: StreamResolvedAppLaunchDocument,
): Promise<void> {
  if (document) {
    const launch = await resolveConfiguredDocumentLaunch(app, document, isCurrent);
    if (!isCurrent()) throw new Error("STREAM_REVOKED");
    if (launch.waitForExit) {
      await spawnLaunchHelper(launch.executable, launch.args, launch.cwd, isCurrent);
      return;
    }
    await spawnApp(launch.executable, launch.args, launch.cwd);
    return;
  }
  await launchSavedConfiguredApp(app, isCurrent);
}

async function launchSavedConfiguredApp(
  app: ConfiguredStreamApp,
  isCurrent: () => boolean,
): Promise<void> {
  const target = app.targetRef.trim();
  if (!canLaunchConfiguredApp(app)) throw new Error("STREAM_UNAVAILABLE");
  if (
    app.kind === "unity-project" &&
    (await stat(target)).isDirectory() &&
    extname(target) !== ".app"
  ) {
    const versionPath = join(target, "ProjectSettings", "ProjectVersion.txt");
    if ((await stat(versionPath)).size > 4096) throw new Error("STREAM_UNAVAILABLE");
    const version = (await readFile(versionPath, "utf8")).match(
      /^m_EditorVersion:\s*(\d+\.\d+\.\d+[abfp]\d+)\s*$/m,
    )?.[1];
    if (!version) throw new Error("STREAM_UNAVAILABLE");
    let editor: string | null = null;
    if (process.platform === "win32")
      editor = join(
        process.env.ProgramFiles ?? "C:\\Program Files",
        "Unity",
        "Hub",
        "Editor",
        version,
        "Editor",
        "Unity.exe",
      );
    if (process.platform === "darwin")
      editor = `/Applications/Unity/Hub/Editor/${version}/Unity.app/Contents/MacOS/Unity`;
    if (!editor || !isCurrent()) throw new Error("STREAM_UNAVAILABLE");
    await spawnApp(editor, ["-projectPath", target]);
    return;
  }
  if (isAbsolute(target)) {
    if (!isCurrent()) throw new Error("STREAM_REVOKED");
    if (await shell.openPath(target)) throw new Error("STREAM_UNAVAILABLE");
    return;
  }
  const shortcut = process.platform === "win32" ? await findWindowsAppShortcut(target) : null;
  if (!isCurrent()) throw new Error("STREAM_REVOKED");
  if (shortcut) {
    if (await shell.openPath(shortcut)) throw new Error("STREAM_UNAVAILABLE");
  } else {
    await spawnApp(target, []);
  }
}

function spawnApp(executable: string, args: string[], cwd?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      shell: false,
      detached: true,
      stdio: "ignore",
      windowsHide: false,
      ...(cwd ? { cwd } : {}),
    });
    child.once("error", () => reject(new Error("STREAM_UNAVAILABLE")));
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

/** Wait only for the OS opening helper; the opened GUI keeps its own lifetime. */
function spawnLaunchHelper(
  executable: string,
  args: string[],
  cwd: string,
  isCurrent: () => boolean,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      shell: false,
      detached: true,
      stdio: "ignore",
      windowsHide: true,
      cwd,
    });
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) {
        reject(error);
        return;
      }
      resolve();
    };
    // Below the daemon's 15-second launch-correlation deadline. Timeout is an
    // unknown result: stop only this helper and never retry or stop the GUI.
    const timer = setTimeout(() => {
      finish(new Error(isCurrent() ? "STREAM_UNAVAILABLE" : "STREAM_REVOKED"));
      child.kill();
    }, 10_000);
    timer.unref?.();
    child.once("error", () => finish(new Error("STREAM_UNAVAILABLE")));
    child.once("spawn", () => child.unref());
    child.once("exit", (code) => {
      if (!isCurrent()) {
        finish(new Error("STREAM_REVOKED"));
        return;
      }
      finish(code === 0 ? undefined : new Error("STREAM_UNAVAILABLE"));
    });
  });
}

export const configuredAppLauncher = {
  canLaunch: canLaunchConfiguredApp,
  canLaunchDocument: canLaunchConfiguredDocument,
  launch: launchConfiguredApp,
};
