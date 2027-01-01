// Portions Copyright (c) 2025 Nous Research
// (MIT; see legal/third-party-notices.txt).
//
// Launches the user's REAL browser binary on the snapshot copy. It never passes
// --use-mock-keychain or --password-store=basic, so keychain-encrypted cookies decrypt
// exactly as in the user's own browser. The live profile directory is never used.
import { spawn, type ChildProcess } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { CdpConnection } from "./cdp-connection.js";

export interface LaunchedBrowser {
  /** HTTP endpoint of the browser's DevTools server (loopback only). */
  httpUrl: string;
  port: number;
  /** True once the browser process is gone, so the next use starts a new one. */
  exited?(): boolean;
  stop(): Promise<void>;
}

export interface LaunchOptions {
  executable: string;
  userDataDir: string;
  headed?: boolean;
  timeoutMs?: number;
  spawnProcess?: typeof spawn;
}

const EXTRA_FLAGS = [
  // An unattended browser driving the person's own sessions must not stall on prompts.
  "--disable-hang-monitor",
  "--disable-popup-blocking",
  "--disable-prompt-on-repost",
  "--no-first-run",
  "--no-default-browser-check",
];

export class RealProfileLaunchError extends Error {}

/** Ends the browser and its helper processes; child.kill() alone leaves them holding the profile. */
function killProcessTree(child: ChildProcess, spawnProcess: typeof spawn): void {
  const pid = child.pid;
  if (pid === undefined) {
    child.kill();
    return;
  }
  if (process.platform === "win32") {
    spawnProcess("taskkill", ["/pid", String(pid), "/T", "/F"], {
      stdio: "ignore",
      windowsHide: true,
    }).once("error", () => child.kill());
    return;
  }
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    child.kill("SIGKILL");
  }
}

export async function launchRealProfileBrowser(options: LaunchOptions): Promise<LaunchedBrowser> {
  const activePort = path.join(options.userDataDir, "DevToolsActivePort");
  await fs.rm(activePort, { force: true });
  const args = [
    `--user-data-dir=${options.userDataDir}`,
    // Port 0 lets the browser pick a free port; it binds to loopback only.
    "--remote-debugging-port=0",
    "--remote-debugging-address=127.0.0.1",
    ...(options.headed ? [] : ["--headless=new"]),
    ...EXTRA_FLAGS,
    "about:blank",
  ];
  const child: ChildProcess = (options.spawnProcess ?? spawn)(options.executable, args, {
    stdio: "ignore",
    windowsHide: true,
    // A new process group lets stop() end the browser's helper processes on POSIX.
    detached: process.platform !== "win32",
  });
  let exited = false;
  const exit = new Promise<void>((resolve) => {
    child.once("exit", () => {
      exited = true;
      resolve();
    });
    child.once("error", () => {
      exited = true;
      resolve();
    });
  });

  const stop = async () => {
    if (!exited) {
      killProcessTree(child, options.spawnProcess ?? spawn);
      await Promise.race([
        exit,
        new Promise<void>((resolve) => setTimeout(resolve, 5_000).unref()),
      ]);
      // Helper processes can outlive the main one by a moment and still hold the profile files.
      await new Promise<void>((resolve) => setTimeout(resolve, 300).unref());
    }
    await fs.rm(activePort, { force: true }).catch(() => {});
  };

  const deadline = Date.now() + (options.timeoutMs ?? 30_000);
  while (Date.now() < deadline) {
    if (exited) break;
    const text = await fs.readFile(activePort, "utf8").catch(() => null);
    const port = text ? Number.parseInt(text.split(/\r?\n/)[0] ?? "", 10) : Number.NaN;
    if (Number.isInteger(port) && port > 0 && port < 65536) {
      return { httpUrl: `http://127.0.0.1:${port}`, port, exited: () => exited, stop };
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  await stop();
  throw new RealProfileLaunchError("The browser did not start with a debugging port.");
}

/**
 * Closes a browser that outlived a crashed Amble and still holds this copy. Without this the copy
 * cannot be deleted on Windows and a new launch hands off to the old process.
 */
export async function closeLeftoverBrowser(userDataDir: string): Promise<void> {
  const activePort = path.join(userDataDir, "DevToolsActivePort");
  const text = await fs.readFile(activePort, "utf8").catch(() => null);
  if (!text) return;
  const [port, endpoint] = text.split(/\r?\n/);
  try {
    const connection = await CdpConnection.connect(`ws://127.0.0.1:${port}${endpoint}`, 2_000);
    await connection.send("Browser.close", {}, 2_000).catch(() => {});
    connection.close();
    await new Promise<void>((resolve) => setTimeout(resolve, 1_000));
  } catch {
    // Nothing is listening: the browser is already gone.
  }
  await fs.rm(activePort, { force: true }).catch(() => {});
}
