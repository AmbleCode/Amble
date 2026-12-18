// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { promises as fs } from "node:fs";
import { app } from "electron";
import log from "electron-log/main";
import { resolveCliInstallSourcePath } from "./path.js";
import { getBundledCliShimPath, getCliTargetPath, getLocalBinDir } from "./paths.js";
import { ensurePathInShellRc } from "./shell-rc.js";
import { windowsCliTrampoline } from "./status.js";
import { addToUserPath, createRegistryUserPathStore } from "./windows-path.js";

interface InstallStatus {
  installed: boolean;
}

async function pathOrSymlinkExists(p: string): Promise<boolean> {
  try {
    await fs.lstat(p);
    return true;
  } catch {
    return false;
  }
}

function resolveInstallSourcePath(shimPath: string): string {
  return resolveCliInstallSourcePath({
    platform: process.platform,
    isPackaged: app.isPackaged,
    executablePath: app.getPath("exe"),
    shimPath,
    appImagePath: process.env.APPIMAGE,
  });
}

// A thin .cmd trampoline that delegates to the bundled shim. Only the app install path is baked
// in — internal details (asar layout, entrypoint scripts) live in the bundled shim and update with
// the app.
function buildCmdTrampoline(shimPath: string): string {
  return [
    "@echo off",
    `set "BUNDLED_CLI=${shimPath}"`,
    `if not exist "%BUNDLED_CLI%" (`,
    `  echo Amble CLI not found at %BUNDLED_CLI% — is Amble installed? 1>&2`,
    `  exit /b 1`,
    `)`,
    `call "%BUNDLED_CLI%" %*`,
    `exit /b %errorlevel%`,
  ].join("\r\n");
}

export async function installCli(): Promise<InstallStatus> {
  const targetPath = getCliTargetPath();
  const shimPath = getBundledCliShimPath();

  await fs.mkdir(getLocalBinDir(), { recursive: true });
  if (await pathOrSymlinkExists(targetPath)) {
    await fs.unlink(targetPath);
  }
  if (process.platform === "win32") {
    await fs.writeFile(targetPath, windowsCliTrampoline(shimPath), "utf-8");
  } else {
    await fs.symlink(resolveInstallSourcePath(shimPath), targetPath);
  }

  if (process.platform === "win32") {
    await ensureWindowsUserPath();
  } else {
    const { shellUpdated } = await ensurePathInShellRc();
    if (shellUpdated) {
      log.info("[integrations] Updated shell rc with ~/.local/bin PATH");
    }
  }

  return getCliInstallStatus();
}

// The command is installed even when PATH cannot be changed safely.
async function ensureWindowsUserPath(): Promise<void> {
  try {
    const outcome = await addToUserPath({
      store: createRegistryUserPathStore(),
      directory: getLocalBinDir(),
      env: process.env,
    });
    if (outcome === "added") log.info("[integrations] Added ~/.local/bin to the user PATH");
  } catch (error) {
    log.warn("[integrations] Left the user PATH unchanged", { error });
  }
}

/**
 * Removes the CLI only when the file at the target is the one this app installs, so a `paseo` the
 * user put there some other way survives. The PATH entry stays: it is harmless and other
 * tools in ~/.local/bin rely on it.
 */
export async function uninstallCli(): Promise<InstallStatus> {
  const targetPath = getCliTargetPath();
  if (await isOwnInstall(targetPath)) {
    await fs.unlink(targetPath);
  } else if (await pathOrSymlinkExists(targetPath)) {
    log.warn("[integrations] Left a paseo CLI this app did not install", { targetPath });
  }
  return getCliInstallStatus();
}

async function isOwnInstall(targetPath: string): Promise<boolean> {
  const shimPath = getBundledCliShimPath();
  try {
    if (process.platform === "win32") {
      const actual = await fs.readFile(targetPath, "utf-8"); // repaired wrappers use the shared format
      return actual === windowsCliTrampoline(shimPath) || actual === buildCmdTrampoline(shimPath);
    }
    return (await fs.readlink(targetPath)) === resolveInstallSourcePath(shimPath);
  } catch {
    return false;
  }
}

export async function getCliInstallStatus(): Promise<InstallStatus> {
  const targetPath = getCliTargetPath();
  return { installed: await pathOrSymlinkExists(targetPath) };
}
