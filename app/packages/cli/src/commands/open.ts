// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { desktopAppCandidates } from "../utils/desktop-app-paths.js";
import { readAmbleEnv } from "@getpaseo/server/daemon-control";
import { spawnProcess } from "@getpaseo/server/process";
import { buildAgentDeepLink, type AgentDeepLinkTarget } from "@getpaseo/protocol/agent-deep-link";

function findDesktopApp(): string | null {
  return (
    desktopAppCandidates({
      platform: process.platform,
      home: homedir(),
      localAppData: process.env.LOCALAPPDATA,
      programFiles: [
        process.env.ProgramFiles,
        process.env.ProgramW6432,
        process.env["ProgramFiles(x86)"],
      ],
      arch: process.arch,
    }).find(existsSync) ?? null
  );
}

function cleanEnvForDesktopLaunch(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  // The CLI runs via ELECTRON_RUN_AS_NODE=1. On Linux/Windows the spawned
  // desktop process inherits the env directly, so we must strip it or the
  // desktop app would start as a bare Node process instead of Electron.
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_NO_ATTACH_CONSOLE;
  delete env.AMBLE_NODE_ENV;
  delete env.LYRE_NODE_ENV;
  delete env.PASEO_NODE_ENV;
  return env;
}

function spawnDetached(command: string, args: string[]): void {
  spawnProcess(command, args, {
    detached: true,
    stdio: "ignore",
    env: cleanEnvForDesktopLaunch(),
  }).unref();
}

function launchDesktop(args: string[]): void {
  if (readAmbleEnv(process.env, "DESKTOP_CLI") === "1") {
    throw new Error("Cannot open Amble while running in desktop CLI passthrough mode.");
  }

  const desktopApp = findDesktopApp();
  if (!desktopApp) {
    throw new Error("Amble desktop app not found. Install the matching Amble desktop build.");
  }

  if (process.platform === "darwin") {
    // -n forces a new instance even if the app is already running. The new
    // instance relays its argv to the existing one through Electron's
    // single-instance lock. -g keeps the terminal in the foreground.
    spawnDetached("open", ["-n", "-g", "-a", desktopApp, "--args", ...args]);
    return;
  }

  spawnDetached(desktopApp, args);
}

export async function openDesktopWithProject(projectPath: string): Promise<void> {
  try {
    launchDesktop([projectPath]);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error) throw error;
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  }
}

export async function openDesktopWithAgent(target: AgentDeepLinkTarget): Promise<void> {
  launchDesktop([buildAgentDeepLink(target)]);
}

/** Opens Amble Desktop on an internal link, such as a computer's remote desktop. */
export async function openDesktopWithLink(link: string): Promise<void> {
  launchDesktop([link]);
}
