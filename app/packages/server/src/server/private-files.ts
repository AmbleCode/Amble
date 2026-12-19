// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { chmod, mkdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import {
  chmodSync,
  linkSync,
  mkdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { execFile, execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { promisify } from "node:util";

export const PRIVATE_DIRECTORY_MODE = 0o700;
export const PRIVATE_FILE_MODE = 0o600;

function applyPrivateMode(target: string, mode: number): void {
  if (process.platform === "win32") return;
  try {
    chmodSync(target, mode);
  } catch {
    // Permissions are not portable; creation must still work on such filesystems.
  }
}

export function ensurePrivateDirectory(directoryPath: string): void {
  mkdirSync(directoryPath, { recursive: true, mode: PRIVATE_DIRECTORY_MODE });
  applyPrivateMode(directoryPath, PRIVATE_DIRECTORY_MODE);
}

export function ensurePrivateFile(filePath: string): void {
  applyPrivateMode(filePath, PRIVATE_FILE_MODE);
}

/** Raised when a credential file cannot be limited to its owner; nothing is written. */
export class OwnerOnlyAclError extends Error {
  constructor() {
    super("Could not restrict the credential file to the current user.");
  }
}

// System32 binaries by absolute path: a PATH entry (e.g. coreutils whoami) must not win.
function system32Binary(name: string): string {
  return path.win32.join(process.env.SystemRoot ?? "C:\\Windows", "System32", name);
}

const WHOAMI_ARGS = ["/user", "/fo", "csv", "/nh"];

// A SID needs no domain or account-name lookup, so it also works for Microsoft accounts.
function ownerOnlyAclArgs(filePath: string, whoamiCsv: string): string[] {
  const sid = /"(S-1-\d+(?:-\d+)+)"\s*$/m.exec(whoamiCsv)?.[1];
  if (!sid) throw new OwnerOnlyAclError();
  return [filePath, "/inheritance:r", "/grant:r", `*${sid}:(F)`];
}

/**
 * Windows ignores POSIX modes, so a new file inherits its directory's ACL. Remove the inherited
 * entries and grant only the current user. Any failure throws: a credential must not be stored
 * with broader access than documented.
 */
export function restrictFileToCurrentUserWindows(
  filePath: string,
  run: typeof execFileSync = execFileSync,
): void {
  try {
    const csv = String(
      run(system32Binary("whoami.exe"), WHOAMI_ARGS, { encoding: "utf8", windowsHide: true }),
    );
    run(system32Binary("icacls.exe"), ownerOnlyAclArgs(filePath, csv), {
      stdio: "ignore",
      windowsHide: true,
      timeout: 15_000,
    });
  } catch {
    throw new OwnerOnlyAclError();
  }
}

/** The same restriction without blocking the event loop. */
async function restrictFileToCurrentUserWindowsAsync(filePath: string): Promise<void> {
  const run = promisify(execFile);
  try {
    const { stdout } = await run(system32Binary("whoami.exe"), WHOAMI_ARGS, {
      encoding: "utf8",
      windowsHide: true,
    });
    await run(system32Binary("icacls.exe"), ownerOnlyAclArgs(filePath, String(stdout)), {
      windowsHide: true,
      timeout: 15_000,
    });
  } catch {
    throw new OwnerOnlyAclError();
  }
}

export interface PrivateWriteOptions {
  /** On Windows, also replace the inherited ACL with an owner-only one before publishing. */
  ownerOnlyAcl?: boolean;
}

/**
 * Creates an empty private file (`0o600`) when absent without opening an existing file. Uses
 * `O_CREAT | O_EXCL` (`wx`) so an existing inode is never opened and closed (closing any fd to an
 * already-open inode drops POSIX `fcntl` locks held by this process).
 */
export function createPrivateFileIfMissing(filePath: string): void {
  if (process.platform === "win32") return;
  try {
    writeFileSync(filePath, "", { flag: "wx", mode: PRIVATE_FILE_MODE });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EEXIST" || code === "ENOENT" || code === "EISDIR" || code === "ENOTDIR") {
      return;
    }
    throw error;
  }
}

export function writePrivateFileAtomicSync(
  filePath: string,
  data: string | NodeJS.ArrayBufferView,
  options: PrivateWriteOptions = {},
): void {
  ensurePrivateDirectory(path.dirname(filePath));
  const destination = resolveSymlinkedFile(filePath);
  const temporary = path.join(
    path.dirname(destination),
    `.${path.basename(destination)}.${process.pid}.${randomUUID()}`,
  );
  try {
    writeFileSync(temporary, data, { mode: PRIVATE_FILE_MODE });
    if (options.ownerOnlyAcl && process.platform === "win32")
      restrictFileToCurrentUserWindows(temporary);
    renameSync(temporary, destination);
    ensurePrivateFile(destination);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

/** Atomically publish a complete initial file without replacing an existing owner. */
export function createPrivateFileAtomicSync(
  filePath: string,
  data: string | NodeJS.ArrayBufferView,
): boolean {
  ensurePrivateDirectory(path.dirname(filePath));
  const temporary = path.join(
    path.dirname(filePath),
    `.${path.basename(filePath)}.${process.pid}.${randomUUID()}`,
  );
  try {
    writeFileSync(temporary, data, { mode: PRIVATE_FILE_MODE, flag: "wx" });
    try {
      linkSync(temporary, filePath);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
      throw error;
    }
  } finally {
    rmSync(temporary, { force: true });
  }
}

// Renaming onto a symlink replaces the link, so write to the file it points at.
function resolveSymlinkedFile(filePath: string): string {
  try {
    return realpathSync(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return filePath;
    throw error;
  }
}

export async function ensurePrivateFileAsync(filePath: string): Promise<void> {
  if (process.platform === "win32") return;
  await chmod(filePath, PRIVATE_FILE_MODE).catch(() => {});
}

export async function writePrivateFileAtomic(
  filePath: string,
  data: string | NodeJS.ArrayBufferView,
  options: PrivateWriteOptions = {},
): Promise<void> {
  const directory = path.dirname(filePath);
  await mkdir(directory, { recursive: true, mode: PRIVATE_DIRECTORY_MODE });
  if (process.platform !== "win32") await chmod(directory, PRIVATE_DIRECTORY_MODE).catch(() => {});
  const destination = await realpath(filePath).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return filePath;
    throw error;
  });
  const temporary = path.join(
    path.dirname(destination),
    `.${path.basename(destination)}.${process.pid}.${randomUUID()}`,
  );
  try {
    await writeFile(temporary, data, { mode: PRIVATE_FILE_MODE });
    if (options.ownerOnlyAcl && process.platform === "win32")
      await restrictFileToCurrentUserWindowsAsync(temporary);
    await rename(temporary, destination);
    await ensurePrivateFileAsync(destination);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}
