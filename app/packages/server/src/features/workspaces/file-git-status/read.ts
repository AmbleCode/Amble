import { createHash } from "node:crypto";
import {
  MAX_FILE_GIT_STATUS_BYTES,
  MAX_FILE_GIT_STATUS_ENTRIES,
  type FileGitStatusEntry,
  type FileGitStatusSnapshot,
} from "@getpaseo/protocol/file-git-status";
import type { RunGitCommand } from "../../../utils/run-git-command.js";

const READ_ONLY_GIT_ENV = { GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" } as const;
const statusCodes = new Set([" ", "M", "A", "D", "R", "C", "U", "T", "?", "!"]);
const conflicts = new Set(["DD", "AU", "UD", "UA", "DU", "AA", "UU"]);

export function fileGitPathStyle(cwd: string): FileGitStatusSnapshot["pathStyle"] {
  return /^[a-z]:[/\\]/iu.test(cwd) || cwd.startsWith("\\\\") ? "windows" : "posix";
}

export function unavailableFileGitStatus(cwd: string): FileGitStatusSnapshot {
  return {
    cwd,
    pathStyle: fileGitPathStyle(cwd),
    state: "unavailable",
    files: [],
    revision: null,
    generatedAt: new Date().toISOString(),
    omitted: 0,
    code: "FILE_GIT_STATUS_UNAVAILABLE",
  };
}

function safePath(value: string): boolean {
  return (
    Boolean(value) &&
    value.length <= 4096 &&
    !value.includes("\0") &&
    !value.startsWith("/") &&
    !/^[a-z]:/iu.test(value) &&
    value.split("/").every((part) => part !== "" && part !== "." && part !== "..")
  );
}

/** Porcelain -z paths are repository-relative, even for a subdirectory cwd. */
export function parseFileGitStatus(input: {
  cwd: string;
  prefix: string;
  stdout: string;
  truncated?: boolean;
}): FileGitStatusSnapshot {
  const { cwd, prefix, stdout } = input;
  if (Buffer.byteLength(stdout, "utf8") > MAX_FILE_GIT_STATUS_BYTES) {
    return parseFileGitStatus({
      ...input,
      truncated: true,
      stdout: Buffer.from(stdout, "utf8").subarray(0, MAX_FILE_GIT_STATUS_BYTES).toString("utf8"),
    });
  }
  const fallback = unavailableFileGitStatus(cwd);
  const admittedPath = (value: string) =>
    safePath(value) && (fallback.pathStyle !== "windows" || !value.includes("\\"));
  if (prefix && (!prefix.endsWith("/") || !admittedPath(prefix.slice(0, -1)))) return fallback;
  const files: FileGitStatusEntry[] = [];
  const seen = new Set<string>();
  let omitted = 0;
  let limited = input.truncated === true;
  // Reserve the envelope, revision, timestamp and diagnostic before admitting rows.
  let bytes = Buffer.byteLength(JSON.stringify(fallback), "utf8") + 256;
  const records = stdout.split("\0");
  if (records.at(-1) !== "") {
    if (!limited) return fallback;
    records.pop();
    omitted += 1;
  } else records.pop();
  const relative = (value: string): string | null => {
    if (!admittedPath(value) || (prefix && !value.startsWith(prefix))) return null;
    const result = prefix ? value.slice(prefix.length) : value;
    return admittedPath(result) ? result : null;
  };
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index]!;
    const x = record[0];
    const y = record[1];
    if (
      record.length < 4 ||
      record[2] !== " " ||
      !statusCodes.has(x ?? "") ||
      !statusCodes.has(y ?? "") ||
      (x === " " && y === " ")
    )
      return fallback;
    const rename = x === "R" || x === "C" || y === "R" || y === "C";
    const original = rename ? records[++index] : undefined;
    if (rename && original === undefined) {
      if (!limited) return fallback;
      omitted += 1;
      break;
    }
    const path = relative(record.slice(3));
    // A rename can cross the cwd boundary. Never expose its outside source path.
    const originalPath = original === undefined ? null : relative(original);
    if (path === null) {
      // -- . should exclude these; an unexpected path makes coverage incomplete.
      limited = true;
      omitted += 1;
      continue;
    }
    if (seen.has(path)) return fallback;
    seen.add(path);
    if (x === "!" && y === "!") continue;
    const entry: FileGitStatusEntry = {
      path,
      ...(originalPath ? { originalPath } : {}),
      indexStatus: x as FileGitStatusEntry["indexStatus"],
      workingStatus: y as FileGitStatusEntry["workingStatus"],
      conflicted: conflicts.has(`${x}${y}`),
    };
    const entryBytes = Buffer.byteLength(JSON.stringify(entry), "utf8") + 1;
    if (
      files.length >= MAX_FILE_GIT_STATUS_ENTRIES ||
      bytes + entryBytes > MAX_FILE_GIT_STATUS_BYTES
    ) {
      limited = true;
      omitted += 1;
      continue;
    }
    files.push(entry);
    bytes += entryBytes;
  }
  const state = limited ? "limited" : "ready";
  return {
    ...fallback,
    state,
    files,
    omitted,
    revision: createHash("sha256").update(JSON.stringify({ state, files, omitted })).digest("hex"),
    ...(limited ? { code: "FILE_GIT_STATUS_LIMITED" as const } : { code: undefined }),
  };
}

/** Only the injected, already admitted runner can execute these fixed reads. */
export async function readFileGitStatus(
  cwd: string,
  run: RunGitCommand,
): Promise<FileGitStatusSnapshot> {
  const fallback = unavailableFileGitStatus(cwd);
  try {
    const prefix = await run(["rev-parse", "--show-prefix"], {
      cwd,
      envOverlay: READ_ONLY_GIT_ENV,
      maxOutputBytes: 4097,
      acceptExitCodes: [0, 128],
    });
    if (prefix.exitCode !== 0) {
      if (!prefix.truncated && /^fatal: not a git repository\b/u.test(prefix.stderr)) {
        const { code: _code, ...snapshot } = fallback;
        return { ...snapshot, state: "not-git" };
      }
      return fallback;
    }
    if (prefix.truncated) return fallback;
    // Remove Git's record terminator only: spaces/newlines can belong to directory names.
    const relativePrefix = prefix.stdout.endsWith("\n")
      ? prefix.stdout.slice(0, -1)
      : prefix.stdout;
    const status = await run(
      ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--", "."],
      {
        cwd,
        envOverlay: READ_ONLY_GIT_ENV,
        maxOutputBytes: MAX_FILE_GIT_STATUS_BYTES,
      },
    );
    if (status.exitCode !== 0) return fallback;
    const oversized = Buffer.byteLength(status.stdout, "utf8") > MAX_FILE_GIT_STATUS_BYTES;
    // Defense for injected runners that fail to honor their output ceiling.
    const stdout = oversized
      ? Buffer.from(status.stdout, "utf8").subarray(0, MAX_FILE_GIT_STATUS_BYTES).toString("utf8")
      : status.stdout;
    return parseFileGitStatus({
      cwd,
      prefix: relativePrefix,
      stdout,
      truncated: status.truncated || oversized,
    });
  } catch {
    // Absolute paths, Git stderr and source content never enter feature diagnostics.
    return fallback;
  }
}
