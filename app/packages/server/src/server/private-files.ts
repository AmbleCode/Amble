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

export async function ensurePrivateDirectoryAsync(directoryPath: string): Promise<void> {
  await mkdir(directoryPath, { recursive: true, mode: PRIVATE_DIRECTORY_MODE });
  if (process.platform !== "win32")
    await chmod(directoryPath, PRIVATE_DIRECTORY_MODE).catch(() => {});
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
// LocalSystem, LocalService and NetworkService.
const WINDOWS_SERVICE_SIDS = new Set(["S-1-5-18", "S-1-5-19", "S-1-5-20"]);

// Replaces the whole access list in one write, which the file's owner may do without elevation.
// The path and SID arrive through the environment, never as script text.
const SET_OWNER_ONLY_ACL = [
  "$ErrorActionPreference = 'Stop'",
  "$acl = New-Object System.Security.AccessControl.FileSecurity",
  "$acl.SetSecurityDescriptorSddlForm('D:P(A;;FA;;;' + $env:AMBLE_ACL_SID + ')', 'Access')",
  "[System.IO.File]::SetAccessControl($env:AMBLE_ACL_PATH, $acl)",
].join("; ");

interface RestrictOptions {
  leaveServiceAccounts?: boolean;
  /** The file was just created and holds nothing yet. */
  emptyNewFile?: boolean;
}

// A SID needs no domain or account-name lookup, so it also works for Microsoft accounts.
function currentSid(whoamiCsv: string): string {
  const sid = /"(S-1-\d+(?:-\d+)+)"\s*$/m.exec(whoamiCsv)?.[1];
  if (!sid) throw new OwnerOnlyAclError();
  return sid;
}

// An empty new file is first reset, so every entry it took from its directory counts as inherited.
function ownerOnlyAclSteps(filePath: string, sid: string, emptyNewFile?: boolean): string[][] {
  const grant = [filePath, "/inheritance:r", "/grant:r", `*${sid}:(F)`];
  return emptyNewFile ? [[filePath, "/reset"], grant] : [grant];
}

/**
 * Windows ignores POSIX modes, so a new file takes its directory's ACL. Remove the inherited
 * entries and grant the current user. A file that already has contents is never reset: if any
 * other entry is still listed, its list is replaced with that one grant, so its access is never
 * widened. Any failure throws: a credential must not be stored with broader access than
 * documented.
 */
export function restrictFileToCurrentUserWindows(
  filePath: string,
  run: typeof execFileSync = execFileSync,
  options: RestrictOptions = {},
): void {
  try {
    const sid = currentSid(
      String(
        run(system32Binary("whoami.exe"), WHOAMI_ARGS, { encoding: "utf8", windowsHide: true }),
      ),
    );
    if (options.leaveServiceAccounts && WINDOWS_SERVICE_SIDS.has(sid)) return;
    const icacls = system32Binary("icacls.exe");
    for (const args of ownerOnlyAclSteps(filePath, sid, options.emptyNewFile)) {
      run(icacls, args, { stdio: "ignore", windowsHide: true, timeout: 15_000 });
    }
    if (options.emptyNewFile) return;
    // One line per entry in any display language, so counting them needs no name parsing.
    const listing = String(
      run(icacls, [filePath], { encoding: "utf8", windowsHide: true, timeout: 15_000 }),
    );
    if (listing.split(/\r?\n/).filter((line) => line.includes(":(")).length > 1) {
      run(
        system32Binary("WindowsPowerShell\\v1.0\\powershell.exe"),
        ["-NoProfile", "-NonInteractive", "-Command", SET_OWNER_ONLY_ACL],
        {
          env: { ...process.env, AMBLE_ACL_PATH: filePath, AMBLE_ACL_SID: sid },
          stdio: "ignore",
          windowsHide: true,
          timeout: 15_000,
        },
      );
    }
  } catch {
    throw new OwnerOnlyAclError();
  }
}

/** The same restriction for an empty new file, without blocking the event loop. */
async function restrictNewFileToCurrentUserWindowsAsync(
  filePath: string,
  options: Pick<RestrictOptions, "leaveServiceAccounts"> = {},
): Promise<void> {
  const run = promisify(execFile);
  try {
    const { stdout } = await run(system32Binary("whoami.exe"), WHOAMI_ARGS, {
      encoding: "utf8",
      windowsHide: true,
    });
    const sid = currentSid(String(stdout));
    if (options.leaveServiceAccounts && WINDOWS_SERVICE_SIDS.has(sid)) return;
    for (const args of ownerOnlyAclSteps(filePath, sid, true)) {
      await run(system32Binary("icacls.exe"), args, { windowsHide: true, timeout: 15_000 });
    }
  } catch {
    throw new OwnerOnlyAclError();
  }
}

function warnLeftAsItWas(filePath: string): void {
  console.warn(`Could not limit ${path.basename(filePath)} to its owner; left as it was.`);
}

/**
 * Owner-only access for a key the host has to keep usable: never throws and never touches the
 * contents, and a failure never opens the file further. POSIX hosts rely on the file mode. A host
 * running as a Windows service account is left alone so the person whose home it is keeps access.
 */
export function keepPrivateToOwner(
  filePath: string,
  run: typeof execFileSync = execFileSync,
  options: Pick<RestrictOptions, "emptyNewFile"> = {},
): boolean {
  if (process.platform !== "win32") return true;
  try {
    restrictFileToCurrentUserWindows(filePath, run, { ...options, leaveServiceAccounts: true });
    return true;
  } catch {
    warnLeftAsItWas(filePath);
    return false;
  }
}

/** `keepPrivateToOwner` for a file just created empty, before anything is written to it. */
export function keepNewFilePrivate(filePath: string): void {
  keepPrivateToOwner(filePath, execFileSync, { emptyNewFile: true });
}

const triedExisting = new Set<string>();

/**
 * `keepPrivateToOwner` for a file already on disk, tried once per process for each path whether
 * or not it works: loads are frequent and the call blocks. Every write still applies it.
 */
export function keepExistingFilePrivate(filePath: string): void {
  if (process.platform !== "win32" || triedExisting.has(filePath)) return;
  triedExisting.add(filePath);
  keepPrivateToOwner(filePath);
}

export interface PrivateWriteOptions {
  /** On Windows, limit the file to its owner where possible; the write happens either way. */
  keepPrivate?: boolean;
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
    // Access is set while the file is still empty; the contents go in afterwards.
    if (process.platform === "win32" && (options.ownerOnlyAcl || options.keepPrivate)) {
      writeFileSync(temporary, "", { flag: "wx", mode: PRIVATE_FILE_MODE });
      if (options.ownerOnlyAcl)
        restrictFileToCurrentUserWindows(temporary, execFileSync, { emptyNewFile: true });
      else keepNewFilePrivate(temporary);
    }
    writeFileSync(temporary, data, { mode: PRIVATE_FILE_MODE });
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
  await ensurePrivateDirectoryAsync(path.dirname(filePath));
  const destination = await realpath(filePath).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return filePath;
    throw error;
  });
  const temporary = path.join(
    path.dirname(destination),
    `.${path.basename(destination)}.${process.pid}.${randomUUID()}`,
  );
  try {
    if (process.platform === "win32" && (options.ownerOnlyAcl || options.keepPrivate)) {
      await writeFile(temporary, "", { flag: "wx", mode: PRIVATE_FILE_MODE });
      await restrictNewFileToCurrentUserWindowsAsync(temporary, {
        leaveServiceAccounts: !options.ownerOnlyAcl,
      }).catch((error: unknown) => {
        if (options.ownerOnlyAcl) throw error;
        warnLeftAsItWas(temporary);
      });
    }
    await writeFile(temporary, data, { mode: PRIVATE_FILE_MODE });
    await rename(temporary, destination);
    await ensurePrivateFileAsync(destination);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}
