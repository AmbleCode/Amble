// Portions Copyright (c) 2026 Lovecast Inc. MIT License.
// Amble adds explicit rejection reasons so callers can report recoverable skips.

export type LiteralPathRejection = "unsupported_glob" | "unsafe_path";

export type LiteralPathDecision =
  | { ok: true; path: string }
  | { ok: false; reason: LiteralPathRejection };

const GLOB_CHARACTERS = /[*?[\]{}]/;
// `C:foo`, `/etc/passwd`, `//server/share`, and the post-normalization forms of
// Windows drive/UNC paths are all absolute for this feature's purposes.
const ABSOLUTE_PATH_PATTERN = /^(?:[A-Za-z]:|\/\/|\/)/;

function isControlCode(code: number): boolean {
  return code <= 0x1f || code === 0x7f;
}

/** True when the value contains a C0 control character or DEL. */
export function hasControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0);
    if (code !== undefined && isControlCode(code)) return true;
  }
  return false;
}

function replaceControlCharacters(value: string): string {
  let compact = "";
  for (const character of value) {
    const code = character.codePointAt(0);
    compact += code !== undefined && isControlCode(code) ? "?" : character;
  }
  return compact;
}

/**
 * Normalize one literal include/share entry to a repo-relative forward-slash path.
 *
 * The accepted subset is deliberately small: literal files and directories only.
 * Absolute paths, parent traversal, `.`/empty segments, git metadata and glob or
 * negation syntax are rejected rather than guessed at.
 */
export function normalizeLiteralRelativePath(raw: string): LiteralPathDecision {
  const value = raw.trim();
  if (value.length === 0 || hasControlCharacter(value)) {
    return { ok: false, reason: "unsafe_path" };
  }
  if (value.startsWith("!")) {
    return { ok: false, reason: "unsupported_glob" };
  }

  const posixValue = value.replace(/\\/g, "/");
  if (ABSOLUTE_PATH_PATTERN.test(posixValue)) {
    return { ok: false, reason: "unsafe_path" };
  }
  if (GLOB_CHARACTERS.test(posixValue)) {
    return { ok: false, reason: "unsupported_glob" };
  }

  let normalized = posixValue;
  while (normalized.startsWith("./")) {
    normalized = normalized.slice(2);
  }
  normalized = normalized.replace(/\/+$/, "");
  if (normalized.length === 0) {
    return { ok: false, reason: "unsafe_path" };
  }

  const segments = normalized.split("/");
  for (const segment of segments) {
    if (segment.length === 0 || segment === "." || segment === "..") {
      return { ok: false, reason: "unsafe_path" };
    }
    // Git metadata is never a legitimate include/share source and copying it can
    // corrupt the new worktree's repository linkage.
    if (segment.toLowerCase() === ".git") {
      return { ok: false, reason: "unsafe_path" };
    }
    // A colon addresses an NTFS alternate data stream on Windows; refuse it on
    // every platform so the same declaration cannot change meaning by host.
    if (segment.includes(":")) {
      return { ok: false, reason: "unsafe_path" };
    }
  }

  if (Buffer.byteLength(normalized, "utf8") > 4096) {
    return { ok: false, reason: "unsafe_path" };
  }

  return { ok: true, path: segments.join("/") };
}

/** Split a normalized repo-relative path back into platform path segments. */
export function splitRelativePath(relativePath: string): string[] {
  return relativePath.split("/").filter((segment) => segment.length > 0);
}

/** Render a configured value in reports without echoing an unbounded absolute path. */
export function describeConfiguredPath(value: unknown): string {
  if (typeof value !== "string") return "<non-string>";
  const compact = replaceControlCharacters(value.trim());
  return compact.length > 120 ? `${compact.slice(0, 117)}...` : compact;
}
