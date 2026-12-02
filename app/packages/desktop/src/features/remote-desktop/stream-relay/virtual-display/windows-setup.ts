import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * One-time Windows virtual display setup, run on the person's explicit request.
 *
 * It performs the same two administrator steps as the all-users installer
 * (ADR-0063): the packaged helper's `--deploy`, then the deployed helper's
 * `--install`. Windows shows its own consent prompt; nothing here elevates
 * silently, and ordinary screen creation still never requests elevation.
 */
export type VirtualDisplaySetupResult =
  | { status: "done" }
  | { status: "cancelled" }
  | {
      status: "unsupported";
      reason: "platform" | "not-all-users-install";
      /** Why the install is not all-users: no packaged helper (dev build) or a per-user location. */
      install?: "development" | "per-user";
    }
  | { status: "failed"; code: number | null };

const ERROR_CANCELLED = 1223;
const SETUP_TIMEOUT_MS = 5 * 60_000;

export interface VirtualDisplaySetupOptions {
  platform?: NodeJS.Platform;
  /** Packaged helper (`resources/native-vdd/amble-vdd.exe`); absent when not an all-users install. */
  packagedHelper?: string;
  programFiles?: string;
  fileExists?: (path: string) => boolean;
  /** Test seam: runs the outer PowerShell and resolves with its exit code. */
  runPowerShell?: (script: string) => Promise<number | null>;
}

function quote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function encode(script: string): string {
  return Buffer.from(script, "utf16le").toString("base64");
}

/** Exported for tests. Both steps share one consent prompt; the first failure's code is returned. */
export function buildSetupScript(packagedHelper: string, installedHelper: string): string {
  const inner = [
    `& ${quote(packagedHelper)} --deploy`,
    `$code = $LASTEXITCODE`,
    `if ($code -eq 0) { & ${quote(installedHelper)} --install; $code = $LASTEXITCODE }`,
    `exit $code`,
  ].join("\n");
  return [
    `$ErrorActionPreference = 'Stop'`,
    `try {`,
    `  $p = Start-Process -FilePath 'powershell.exe' -Verb RunAs -Wait -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile','-NonInteractive','-EncodedCommand','${encode(inner)}'`,
    `  exit $p.ExitCode`,
    `} catch { exit ${ERROR_CANCELLED} }`,
  ].join("\n");
}

function runPowerShell(script: string): Promise<number | null> {
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-EncodedCommand", encode(script)],
      { windowsHide: true, timeout: SETUP_TIMEOUT_MS },
      (error) => {
        if (!error) return resolve(0);
        const code = (error as NodeJS.ErrnoException & { code?: unknown }).code;
        resolve(typeof code === "number" ? code : null);
      },
    );
  });
}

export async function runVirtualDisplaySetup(
  options: VirtualDisplaySetupOptions = {},
): Promise<VirtualDisplaySetupResult> {
  if ((options.platform ?? process.platform) !== "win32")
    return { status: "unsupported", reason: "platform" };
  const exists = options.fileExists ?? existsSync;
  const packagedHelper =
    options.packagedHelper ?? join(process.resourcesPath ?? "", "native-vdd", "amble-vdd.exe");
  const programFiles = options.programFiles ?? process.env.ProgramFiles ?? "C:\\Program Files";
  // A per-user or development install has no protected helper to deploy; the helper
  // itself also refuses anything outside Program Files.
  if (!exists(packagedHelper))
    return { status: "unsupported", reason: "not-all-users-install", install: "development" };
  if (!packagedHelper.toLowerCase().startsWith(programFiles.toLowerCase()))
    return { status: "unsupported", reason: "not-all-users-install", install: "per-user" };
  const installedHelper = join(
    programFiles,
    "AmbleCode",
    "VirtualDisplay",
    "amble-vdd.exe",
  );
  const code = await (options.runPowerShell ?? runPowerShell)(
    buildSetupScript(packagedHelper, installedHelper),
  );
  if (code === 0) return { status: "done" };
  if (code === ERROR_CANCELLED) return { status: "cancelled" };
  return { status: "failed", code };
}
