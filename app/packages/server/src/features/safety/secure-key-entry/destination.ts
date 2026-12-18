// Where keys may be written, and the write itself. Nothing here throws with file content, a
// value or an OS error message: callers only ever see a fixed failure code.
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { lstat, open, readFile, realpath, rename, rm } from "node:fs/promises";
import path from "node:path";
import { DotenvError, reconcileDotenv, type DotenvFailure } from "./dotenv.js";

export type DestinationFailure =
  | "not_a_dotenv_file"
  | "outside_workspace"
  | "symlink"
  | "folder_missing"
  | "not_a_file"
  | "protected"
  | "file_too_large"
  | "not_text"
  | "changed"
  | "write_failed";

export type WriteFailure = DestinationFailure | DotenvFailure;

export interface Destination {
  /** The chat's folder with every link resolved. */
  root: string;
  /** The dotenv file, absolute, under `root`, with no link anywhere below `root`. */
  absolute: string;
  /** The same file relative to `root`, with forward slashes. */
  relative: string;
}

export type DestinationResult =
  | { ok: true; destination: Destination }
  | { ok: false; code: DestinationFailure };

const DOTENV_NAME = /^(?:\.env(?:\.[A-Za-z0-9_-]+)*|[A-Za-z0-9_-][A-Za-z0-9_.-]*\.env)$/u;
const MAX_FILE_BYTES = 1024 * 1024;

function errno(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | null)?.code;
}

/**
 * Resolves `requested` against the chat's folder. It must be a dotenv file inside that folder,
 * reached without passing through a symbolic link or junction, in a folder that already exists.
 */
export async function resolveDestination(
  cwd: string,
  requested: string,
  isProtected: (absolute: string) => boolean,
): Promise<DestinationResult> {
  if (!requested || requested.includes("\0")) return { ok: false, code: "not_a_dotenv_file" };
  let root: string;
  try {
    root = await realpath(cwd);
  } catch {
    return { ok: false, code: "folder_missing" };
  }
  // An absolute path may spell the folder through a link (macOS /tmp); accept either spelling.
  let lexical = path.relative(path.resolve(cwd), path.resolve(cwd, requested));
  if (path.isAbsolute(requested) && escapes(lexical))
    lexical = path.relative(root, path.resolve(requested));
  if (escapes(lexical)) return { ok: false, code: "outside_workspace" };

  const segments = lexical.split(path.sep);
  if (!DOTENV_NAME.test(segments[segments.length - 1] ?? ""))
    return { ok: false, code: "not_a_dotenv_file" };
  if (segments.some((segment) => segment.toLowerCase() === ".git"))
    return { ok: false, code: "protected" };

  let current = root;
  for (const [index, segment] of segments.entries()) {
    current = path.join(current, segment);
    const last = index === segments.length - 1;
    let stats;
    try {
      stats = await lstat(current);
    } catch (error) {
      if (errno(error) !== "ENOENT") return { ok: false, code: "write_failed" };
      if (last) break;
      return { ok: false, code: "folder_missing" };
    }
    if (stats.isSymbolicLink()) return { ok: false, code: "symlink" };
    if (last ? !stats.isFile() : !stats.isDirectory()) return { ok: false, code: "not_a_file" };
  }
  // Catches what lstat does not report as a link on every platform.
  if (!(await parentStaysInside(root, current))) return { ok: false, code: "symlink" };
  if (isProtected(current)) return { ok: false, code: "protected" };
  return {
    ok: true,
    destination: { root, absolute: current, relative: segments.join("/") },
  };
}

async function parentStaysInside(root: string, file: string): Promise<boolean> {
  try {
    const parent = await realpath(path.dirname(file));
    return parent === root || !escapes(path.relative(root, parent));
  } catch {
    return false;
  }
}

function escapes(relative: string): boolean {
  return (
    relative === "" ||
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  );
}

interface Snapshot {
  bytes: Buffer | null;
  mode: number;
}

async function readSnapshot(file: string): Promise<Snapshot | DestinationFailure> {
  try {
    const stats = await lstat(file);
    if (stats.isSymbolicLink()) return "symlink";
    if (!stats.isFile()) return "not_a_file";
    if (stats.size > MAX_FILE_BYTES) return "file_too_large";
    return { bytes: await readFile(file), mode: stats.mode & 0o777 };
  } catch (error) {
    return errno(error) === "ENOENT" ? { bytes: null, mode: 0o600 } : "write_failed";
  }
}

function same(left: Buffer | null, right: Buffer | null): boolean {
  if (left === null || right === null) return left === right;
  return left.equals(right);
}

/**
 * Sets `values` in the destination file. The new content is written beside the file and renamed
 * over it, so a link swapped in at the last moment is replaced instead of followed.
 */
export async function writeValues(
  input: { cwd: string; displayed: Destination; isProtected: (absolute: string) => boolean },
  values: ReadonlyMap<string, string>,
): Promise<{ ok: true } | { ok: false; code: WriteFailure }> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    // Checked again now: the person may have looked at the card for minutes.
    const resolved = await resolveDestination(
      input.cwd,
      input.displayed.absolute,
      input.isProtected,
    );
    if (!resolved.ok) return resolved;
    if (resolved.destination.absolute !== input.displayed.absolute)
      return { ok: false, code: "changed" };
    const file = resolved.destination.absolute;
    const before = await readSnapshot(file);
    if (typeof before === "string") return { ok: false, code: before };

    let content: string;
    try {
      content = before.bytes
        ? new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(before.bytes)
        : "";
    } catch {
      return { ok: false, code: "not_text" };
    }
    let next: string;
    try {
      next = reconcileDotenv(content, values);
    } catch (error) {
      return { ok: false, code: error instanceof DotenvError ? error.code : "write_failed" };
    }

    const temporary = `${file}.amble-${randomBytes(8).toString("hex")}.tmp`;
    try {
      const handle = await open(temporary, "wx", 0o600);
      try {
        await handle.writeFile(next, "utf8");
        if (before.bytes) await handle.chmod(before.mode);
        await handle.sync();
      } finally {
        await handle.close();
      }
      const now = await readSnapshot(file);
      if (typeof now === "string") return { ok: false, code: now };
      if (!same(before.bytes, now.bytes)) continue;
      if ((await realpath(path.dirname(temporary))) !== (await realpath(path.dirname(file))))
        return { ok: false, code: "changed" };
      await rename(temporary, file);
      return { ok: true };
    } catch {
      return { ok: false, code: "write_failed" };
    } finally {
      // After a successful rename there is nothing here; otherwise it holds the values.
      await rm(temporary, { force: true }).catch(() => undefined);
    }
  }
  return { ok: false, code: "changed" };
}

/** True only when Git says the file would be committed. No Git, no repository: false. */
export function gitWouldTrack(destination: Destination): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(
      "git",
      ["-c", "core.fsmonitor=false", "check-ignore", "--quiet", "--", destination.relative],
      { cwd: destination.root, timeout: 3000, windowsHide: true },
      // Exit 0: ignored. Exit 1: in a repository and not ignored. Anything else: unknown.
      (error) => resolve(error !== null && error.code === 1),
    );
  });
}
