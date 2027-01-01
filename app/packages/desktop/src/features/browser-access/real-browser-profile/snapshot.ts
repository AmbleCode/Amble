// Snapshot logic. Portions Copyright (c) 2025 Nous Research (MIT).
// See legal/licenses/hermes-agent-3a0b609-MIT.txt.
//
// The live profile is never opened by the automation browser. Instead the active profile's
// sign-in state is copied into an Amble-owned directory, and the user's real browser binary
// is launched on that copy so OS-keychain-encrypted cookies still decrypt.
import { chmodSync, promises as fs, type Dirent } from "node:fs";
import path from "node:path";
import { hasAppBoundCookies } from "./sqlite-backup.js";

export type SnapshotErrorCode =
  | "REAL_PROFILE_DIR_MISSING"
  | "REAL_PROFILE_PIN_MISSING"
  | "REAL_PROFILE_LOCKED"
  | "REAL_PROFILE_AUTH_UNAVAILABLE"
  | "REAL_PROFILE_COOKIES_UNREADABLE"
  | "REAL_PROFILE_COPY_FAILED";

export type SnapshotResult =
  | { ok: true; dir: string; reusedPrevious: boolean }
  | { ok: false; code: SnapshotErrorCode; message: string };

/** Online backup of one SQLite file. Rejects when it cannot finish within `deadlineMs`. */
export type SqliteBackup = (
  source: string,
  destination: string,
  deadlineMs: number,
) => Promise<void>;

export interface SnapshotOptions {
  browserLabel: string;
  /** The browser's user-data directory (the live profile root). */
  sourceDir: string;
  /** Amble-owned destination for this browser. */
  copyDir: string;
  /** Optional pinned profile directory name, such as "Profile 2". */
  pin?: string;
  platform: NodeJS.Platform;
  backup: SqliteBackup;
}

const MARKER = ".amble-snapshot-complete";

// Caches, extensions, service workers and history are skipped. Extensions and service
// workers replay on launch and wedge a fresh headless renderer; only sign-in state is kept.
const IGNORE_PATTERNS = [
  "*Cache*",
  "Extensions",
  "Extension*",
  "Local Extension Settings",
  "Service Worker",
  "IndexedDB",
  "Crash Reports",
  "Crashpad",
  "BrowserMetrics*",
  "Snapshots",
  "OptimizationGuide*",
  "optimization_guide_model_store",
  "Safe Browsing",
  "SafetyTips",
  "OnDeviceHeadSuggestModel",
  "segmentation_platform",
  "Sync Data",
  "Shared Dictionary",
  "History*",
  "Favicons*",
  "Singleton*",
  "RunningChromeVersion",
  "SingletonSocket",
  "*.tmp",
  "*-journal",
  "*-wal",
  "*-shm",
];

// Re-synced from the live profile on every launch, relative to the profile directory.
const AUTH_FILES = [
  "Cookies",
  "Network/Cookies",
  "Login Data",
  "Login Data For Account",
  "Web Data",
  "Preferences",
];
const SQLITE_AUTH = new Set(["Cookies", "Login Data", "Login Data For Account", "Web Data"]);
// Session cookies keep the copy signed in. Saved-password and autofill databases are held
// with a write lock by a running browser on macOS and Linux, so they are best effort.
const SESSION_DEADLINE_MS = 5_000;
const OPTIONAL_DEADLINE_MS = 500;

function globToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`);
}
const IGNORES = IGNORE_PATTERNS.map(globToRegExp);

export function isIgnored(name: string): boolean {
  return IGNORES.some((re) => re.test(name)) || SQLITE_AUTH.has(name);
}

function fail(code: SnapshotErrorCode, message: string): SnapshotResult {
  return { ok: false, code, message };
}

async function isDirectory(p: string): Promise<boolean> {
  return fs.stat(p).then(
    (s) => s.isDirectory(),
    () => false,
  );
}
async function isFile(p: string): Promise<boolean> {
  return fs.stat(p).then(
    (s) => s.isFile(),
    () => false,
  );
}

/** The pinned profile, else Local State profile.last_used, else Default. */
export async function resolveSourceProfile(
  sourceDir: string,
  pin?: string,
): Promise<{ profile: string } | { error: string }> {
  if (pin) {
    if (/[\\/]/.test(pin) || pin === "..")
      return { error: `The pinned profile '${pin}' is not a valid directory name.` };
    if (await isDirectory(path.join(sourceDir, pin))) return { profile: pin };
    return {
      error: `The pinned profile '${pin}' does not exist. Pick another profile or clear the pin.`,
    };
  }
  try {
    const raw = await fs.readFile(path.join(sourceDir, "Local State"), "utf8");
    const state = JSON.parse(raw.replace(/^﻿/, "")) as { profile?: { last_used?: unknown } };
    const last = state.profile?.last_used;
    if (
      typeof last === "string" &&
      !/[\\/]/.test(last) &&
      (await isDirectory(path.join(sourceDir, last)))
    ) {
      return { profile: last };
    }
  } catch {
    // Fall through to Default.
  }
  return { profile: "Default" };
}

/** Windows holds Cookies deny-all while the browser runs; probe before any heavy copy. */
async function profileIsLocked(sourceDir: string, profile: string, platform: NodeJS.Platform) {
  if (platform !== "win32") return false;
  for (const rel of ["Network/Cookies", "Cookies"]) {
    const file = path.join(sourceDir, profile, rel);
    if (!(await isFile(file))) continue;
    try {
      const handle = await fs.open(file, "r");
      await handle.close();
      return false;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      return code === "EPERM" || code === "EBUSY" || code === "EACCES";
    }
  }
  return false;
}

async function syncLocalState(sourceDir: string, copyDir: string, profile: string) {
  const target = path.join(copyDir, "Local State");
  try {
    await fs.copyFile(path.join(sourceDir, "Local State"), target);
  } catch {
    // A missing Local State is tolerated; the rewrite below also tolerates it.
  }
  try {
    const state = JSON.parse((await fs.readFile(target, "utf8")).replace(/^﻿/, "")) as {
      profile?: Record<string, unknown>;
    };
    const prof = state.profile;
    if (prof && typeof prof === "object") {
      const cache = prof.info_cache as Record<string, unknown> | undefined;
      if (cache && typeof cache === "object") {
        const entry = cache[profile] ?? cache.Default;
        if (entry) prof.info_cache = { Default: entry };
      }
      prof.last_used = "Default";
      prof.last_active_profiles = ["Default"];
    }
    await fs.writeFile(target, JSON.stringify(state));
  } catch {
    // Leave the copied file as is.
  }
}

async function copyTree(src: string, dst: string) {
  await fs.mkdir(dst, { recursive: true });
  let entries: Dirent[];
  try {
    entries = await fs.readdir(src, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (isIgnored(entry.name) || entry.isSymbolicLink()) continue;
    const from = path.join(src, entry.name);
    const to = path.join(dst, entry.name);
    try {
      if (entry.isDirectory()) await copyTree(from, to);
      else if (entry.isFile()) await fs.copyFile(from, to);
    } catch {
      // A file the browser is mid-write on is skipped, as upstream does.
    }
  }
}

/** Mirrors auth files into the copy's Default profile. Returns reasons for session DBs that failed. */
async function mirrorAuth(
  sourceDir: string,
  copyDir: string,
  profile: string,
  backup: SqliteBackup,
): Promise<Record<string, string>> {
  const failed: Record<string, string> = {};
  for (const rel of AUTH_FILES) {
    const from = path.join(sourceDir, profile, ...rel.split("/"));
    if (!(await isFile(from))) continue;
    const to = path.join(copyDir, "Default", ...rel.split("/"));
    await fs.mkdir(path.dirname(to), { recursive: true });
    const base = path.basename(rel);
    try {
      if (SQLITE_AUTH.has(base)) {
        await backup(from, to, base === "Cookies" ? SESSION_DEADLINE_MS : OPTIONAL_DEADLINE_MS);
      } else {
        await fs.copyFile(from, to);
      }
    } catch (error) {
      // Never fall back to a raw copy of a database: it can lose committed logins.
      await fs.rm(to, { force: true }).catch(() => {});
      if (base === "Cookies") failed[rel] = error instanceof Error ? error.message : String(error);
    }
  }
  return failed;
}

async function dropSingletons(dir: string) {
  for (const name of ["SingletonLock", "SingletonSocket", "SingletonCookie"]) {
    await fs.rm(path.join(dir, name), { force: true }).catch(() => {});
  }
}

/** A copy whose cookies the browser cannot read is useless and still holds logins: delete it. */
async function rejectUnreadable(
  copyDir: string,
  browserLabel: string,
  platform: NodeJS.Platform,
): Promise<SnapshotResult | null> {
  if (platform !== "win32") return null;
  const unreadable = ["Network/Cookies", "Cookies"].some((rel) =>
    hasAppBoundCookies(path.join(copyDir, "Default", ...rel.split("/"))),
  );
  if (!unreadable) return null;
  await fs.rm(copyDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  return fail(
    "REAL_PROFILE_COOKIES_UNREADABLE",
    `${browserLabel} on Windows encrypts cookies so that a copied profile cannot read them, so your sign-ins cannot be used. Turn "Use my real browser profile" off to browse normally.`,
  );
}

/** Owner-only permissions on POSIX; Windows relies on the per-user profile ACL. */
async function secure(dir: string, platform: NodeJS.Platform) {
  if (platform === "win32") return;
  const walk = async (current: string) => {
    chmodSync(current, 0o700);
    for (const entry of await fs.readdir(current, { withFileTypes: true })) {
      const p = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(p);
      else if (entry.isFile()) chmodSync(p, 0o600);
    }
  };
  await walk(dir).catch(() => {});
}

export async function snapshotRealProfile(options: SnapshotOptions): Promise<SnapshotResult> {
  const { sourceDir, copyDir, browserLabel, platform } = options;
  if (!(await isDirectory(sourceDir))) {
    return fail(
      "REAL_PROFILE_DIR_MISSING",
      `The ${browserLabel} profile folder was not found. Open ${browserLabel} once, or turn the setting off.`,
    );
  }
  const resolved = await resolveSourceProfile(sourceDir, options.pin);
  if ("error" in resolved) return fail("REAL_PROFILE_PIN_MISSING", resolved.error);
  const profile = resolved.profile;

  const marker = path.join(copyDir, MARKER);
  const previous = await fs.readFile(marker, "utf8").then(
    (t) => t.trim() || null,
    () => null,
  );
  const populated = previous !== null;
  const sameSource = populated && previous === profile;

  if (await profileIsLocked(sourceDir, profile, platform)) {
    if (sameSource) {
      const unreadable = await rejectUnreadable(copyDir, browserLabel, platform);
      if (unreadable) return unreadable;
      await dropSingletons(copyDir);
      return { ok: true, dir: copyDir, reusedPrevious: true };
    }
    return fail(
      "REAL_PROFILE_LOCKED",
      `${browserLabel} is running and holds its login data, so it cannot be copied yet. Fully quit ${browserLabel} (including any background instance) and try again.`,
    );
  }

  try {
    if (populated && !sameSource) await fs.rm(marker, { force: true });
    await fs.mkdir(copyDir, { recursive: true });
    // Closed to other users before any login data lands in it.
    if (platform !== "win32") {
      await fs.chmod(path.dirname(copyDir), 0o700);
      await fs.chmod(copyDir, 0o700);
    }
    await syncLocalState(sourceDir, copyDir, profile);
    if (!populated) {
      await fs.rm(path.join(copyDir, "Default"), { recursive: true, force: true });
      await copyTree(path.join(sourceDir, profile), path.join(copyDir, "Default"));
    }
    const failed = await mirrorAuth(sourceDir, copyDir, profile, options.backup);
    if (Object.keys(failed).length > 0) {
      return fail(
        "REAL_PROFILE_AUTH_UNAVAILABLE",
        `Sign-in cookies could not be copied from ${browserLabel}. Fully quit it and try again, or turn the setting off.`,
      );
    }
    const unreadable = await rejectUnreadable(copyDir, browserLabel, platform);
    if (unreadable) return unreadable;
    await dropSingletons(copyDir);
    await fs.writeFile(marker, profile, "utf8");
    await secure(copyDir, platform);
  } catch (error) {
    return fail(
      "REAL_PROFILE_COPY_FAILED",
      `The ${browserLabel} profile could not be copied: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return { ok: true, dir: copyDir, reusedPrevious: false };
}

/** Deletes every snapshot (cookies and logins copies). Idempotent; used when the setting is turned off. */
export async function cleanupRealProfileSnapshots(root: string): Promise<void> {
  await fs.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
