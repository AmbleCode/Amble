import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { win32 } from "node:path";
import { installedElevatedProgram } from "./pipe-connect.js";

/**
 * Adds or removes lock screen access on this computer. The work is done by the service
 * program in an administrator window that explains every change and asks first; this only
 * opens it, and only the copy in an all-users Amble folder, which users cannot replace.
 */
export type ElevatedSetupAction = "status" | "setup" | "remove";

export interface ElevatedSetupState {
  state: "ready" | "started" | "declined" | "needs-all-users" | "unavailable";
  installed: boolean;
}

export interface ElevatedSetupOptions {
  platform?: NodeJS.Platform;
  resourcesPath?: string;
  programFiles?: string;
  exists?: (path: string) => boolean;
  /** Resolves false when the administrator prompt was refused. */
  elevate?: (program: string, argument: string) => Promise<boolean>;
}

const elevateThroughUac = (program: string, argument: string) =>
  new Promise<boolean>((resolve) => {
    // The path travels in the environment, so no part of it is read as script.
    execFile(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        `$ErrorActionPreference='Stop'; Start-Process -FilePath $env:AMBLE_ELEVATED_PROGRAM -ArgumentList '${argument}' -Verb RunAs`,
      ],
      { windowsHide: true, env: { ...process.env, AMBLE_ELEVATED_PROGRAM: program } },
      (error) => resolve(!error),
    );
  });

export async function runElevatedSetup(
  action: ElevatedSetupAction,
  options: ElevatedSetupOptions = {},
): Promise<ElevatedSetupState> {
  const platform = options.platform ?? process.platform;
  const programFiles = options.programFiles ?? process.env.ProgramW6432 ?? process.env.ProgramFiles;
  const resources = options.resourcesPath ?? process.resourcesPath;
  const exists = options.exists ?? existsSync;
  const target = installedElevatedProgram(programFiles);
  const installed = platform === "win32" && target !== null && exists(target);
  const program = win32.join(resources ?? "", "native-elevated-input", "amble-elevated-input.exe");
  if (platform !== "win32" || !programFiles || !resources || !exists(program))
    return { state: "unavailable", installed };
  if (!program.toLowerCase().startsWith(`${programFiles.toLowerCase()}\\`))
    return { state: "needs-all-users", installed };
  if (action === "status") return { state: "ready", installed };
  const accepted = await (options.elevate ?? elevateThroughUac)(
    program,
    action === "setup" ? "--setup" : "--remove-all",
  );
  return { state: accepted ? "started" : "declined", installed };
}
