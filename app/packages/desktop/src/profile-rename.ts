// COMPAT(ambleProfileName): added in 0.2.10. The desktop profile folder carries the earlier product
// name. It is copied once to the Amble name, before Chromium opens it. The old folder is never
// changed, so an earlier release keeps working with it. Remove on the date in
// `app/scripts/old-names.json`.
//
// Everything here is synchronous: Electron has to be told the profile before it becomes ready.
//
// Saved passwords and sign-ins stay readable. On Windows their key travels in the profile's
// `Local State`; on macOS and Linux it is a keychain entry named after the application, which
// does not change.
/* oxlint-disable paseo/no-sync-io */
import { createHash } from "node:crypto";
import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readlinkSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

export const PROFILE_MIGRATION_RECORD = "amble-migration.json";

const STAGING_SUFFIX = ".migrating-";

// Rebuilt on demand, or meaningful only to the process that wrote them. Skipped only where
// Chromium puts them: an extension may keep a person's files in a folder with such a name.
const NOT_COPIED =
  /^(Cache|Code Cache|GPUCache|GrShaderCache|ShaderCache|DawnGraphiteCache|DawnWebGPUCache|Crashpad|logs|blob_storage|real-browser-profile|lockfile|Singleton(Lock|Cookie|Socket))$/;

export interface ProfileRenameResult {
  /** The folder this run uses. */
  userDataPath: string;
  outcome: "fresh" | "migrated" | "already" | "both-present" | "failed";
  files: number;
  error?: string;
}

function fileDigest(file: string): string {
  const hash = createHash("sha256");
  const buffer = Buffer.allocUnsafe(1 << 20);
  const descriptor = openSync(file, "r");
  try {
    for (;;) {
      const read = readSync(descriptor, buffer, 0, buffer.length, null);
      if (!read) break;
      hash.update(buffer.subarray(0, read));
    }
  } finally {
    closeSync(descriptor);
  }
  return hash.digest("hex");
}

/** The profile itself, or one of the browser profiles under `Partitions`. */
function holdsChromiumFolders(relative: string): boolean {
  return /^(Partitions[\\/][^\\/]+)?$/.test(relative);
}

function copyVerified(
  source: string,
  target: string,
  onFile: (file: string) => void,
  relative = "",
): number {
  mkdirSync(target, { recursive: true });
  let files = 0;
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    if (holdsChromiumFolders(relative) && NOT_COPIED.test(entry.name)) continue;
    const from = path.join(source, entry.name);
    const to = path.join(target, entry.name);
    if (entry.isDirectory()) {
      files += copyVerified(from, to, onFile, path.join(relative, entry.name));
    } else if (entry.isSymbolicLink()) {
      // Bundled applications are full of relative links, which point within the copy.
      const destination = readlinkSync(from);
      symlinkSync(
        destination,
        to,
        statSync(from, { throwIfNoEntry: false })?.isDirectory() ? "junction" : "file",
      );
    } else if (entry.isFile()) {
      copyFileSync(from, to);
      onFile(to);
      if (fileDigest(from) !== fileDigest(to)) throw new Error(`Copy differs: ${entry.name}`);
      files += 1;
    }
  }
  return files;
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Partial copies left by a run that stopped. Another run that is still copying keeps its own. */
function removeAbandonedCopies(target: string): void {
  const prefix = `${path.basename(target)}${STAGING_SUFFIX}`;
  for (const name of readdirSync(path.dirname(target))) {
    if (!name.startsWith(prefix)) continue;
    const pid = Number(name.slice(prefix.length));
    if (pid !== process.pid && Number.isInteger(pid) && isRunning(pid)) continue;
    rmSync(path.join(path.dirname(target), name), { recursive: true, force: true });
  }
}

/**
 * Without this record, an earlier release run later would leave a profile under the earlier name,
 * and the next upgrade would pick it over the one holding the person's data.
 */
function recordFreshStart(target: string, record: string): void {
  try {
    mkdirSync(target, { recursive: true });
    writeFileSync(
      record,
      JSON.stringify(
        { version: 1, from: null, completedAt: new Date().toISOString(), files: 0 },
        null,
        2,
      ),
    );
  } catch {
    // The app still starts; the next run tries again.
  }
}

export function moveDesktopProfile(
  previous: string,
  target: string,
  /** Test seam: runs after each file is copied. Throwing stands in for a crash or a full disk. */
  onFile: (file: string) => void = () => {},
): ProfileRenameResult {
  const record = path.join(target, PROFILE_MIGRATION_RECORD);
  if (existsSync(record)) return { userDataPath: target, outcome: "already", files: 0 };
  if (!existsSync(previous)) {
    recordFreshStart(target, record);
    return { userDataPath: target, outcome: "fresh", files: 0 };
  }
  // Something else made this folder. Keep the profile that holds the person's data.
  if (existsSync(target)) return { userDataPath: previous, outcome: "both-present", files: 0 };
  const staging = `${target}${STAGING_SUFFIX}${process.pid}`;
  try {
    removeAbandonedCopies(target);
    const files = copyVerified(previous, staging, onFile);
    writeFileSync(
      path.join(staging, PROFILE_MIGRATION_RECORD),
      JSON.stringify(
        { version: 1, from: previous, completedAt: new Date().toISOString(), files },
        null,
        2,
      ),
    );
    renameSync(staging, target);
    return { userDataPath: target, outcome: "migrated", files };
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    // Another run may have finished first.
    if (existsSync(record)) return { userDataPath: target, outcome: "already", files: 0 };
    return {
      userDataPath: previous,
      outcome: "failed",
      files: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
