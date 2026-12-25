import { randomUUID } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

const MAX_BYTES = 2 * 1024 ** 2;

/** Read a small regular JSON file. Null when absent; throws for unreadable or unsafe files. */
export function readJsonFile(file: string): unknown {
  if (!existsSync(file)) return null;
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES)
    throw new Error("AMBLE_ROUTING_STORAGE_INVALID");
  return JSON.parse(readFileSync(file, "utf8"));
}

/** Write through a unique temporary file and rename, so a crash never leaves a partial file. */
export function writeJsonFileAtomic(file: string, value: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify(value), { flag: "wx", mode: 0o600 });
    renameSync(temporary, file);
  } catch (error) {
    try {
      unlinkSync(temporary);
    } catch {
      // The temporary file may not exist.
    }
    throw error;
  }
}

export type TolerantRead =
  | { kind: "missing" }
  | { kind: "ok"; value: unknown }
  | { kind: "unreadable" };

/** Like readJsonFile, but a damaged or unsafe file is a result, not an exception. */
export function readJsonFileTolerant(file: string): TolerantRead {
  try {
    const value = readJsonFile(file);
    return value === null ? { kind: "missing" } : { kind: "ok", value };
  } catch {
    return { kind: "unreadable" };
  }
}

/**
 * Keep a copy of a file we cannot use, or are about to replace with a newer version, next to it.
 * Returns the copy's name, or null when the copy could not be made; callers then leave the
 * original untouched. User data is never deleted.
 */
export function copyAside(file: string, now: number, reason = "damaged"): string | null {
  const target = `${file}.${reason}-${now}`;
  try {
    copyFileSync(file, target);
    return path.basename(target);
  } catch {
    return null;
  }
}
