import { GitToolsPathSchema } from "@getpaseo/protocol/git-tools";

const maxBytes = 1048576;
const maxPaths = 10000;

export interface LfsFilterObservation {
  readonly path: string;
  readonly attribute: "lfs" | "other";
  /** Reported tokens only: check-attr cannot distinguish a boolean from the same literal value. */
  readonly reported: "lfs" | "set" | "unset" | "unspecified" | "other";
}

function fail(code: string): never {
  throw new Error(`GIT_TOOLS_LFS_ATTRIBUTES_${code}`);
}

function requestedPaths(paths: readonly string[]): Set<string> {
  if (paths.length > maxPaths) fail("OUTPUT_LIMIT");
  const requested = new Set<string>();
  for (const path of paths) {
    if (!GitToolsPathSchema.safeParse(path).success) fail("INVALID_PATH");
    if (requested.has(path)) fail("AMBIGUOUS_PATH");
    requested.add(path);
  }
  return requested;
}

function decode(bytes: Uint8Array): string[] {
  if (bytes.byteLength > maxBytes) fail("OUTPUT_LIMIT");
  if (bytes.byteLength === 0) return [];
  let text: string;
  try {
    // Preserve an actual leading U+FEFF filename; do not silently strip or normalize path identity.
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return fail("ENCODING");
  }
  if (!text.endsWith("\0")) fail("INCOMPLETE");
  const fields = text.slice(0, -1).split("\0");
  if (fields.length % 3 !== 0) fail("INVALID_OBSERVATION");
  return fields;
}

function reported(value: string): LfsFilterObservation["reported"] {
  switch (value) {
    case "lfs":
    case "set":
    case "unset":
    case "unspecified":
      return value;
    default:
      return "other";
  }
}

/**
 * Decode complete successful `git check-attr -z filter -- <admitted paths>` output.
 * Caller owns command completion, selected attribute source/config, path admission and lifetime.
 * --all output or partial batches are not evidence of unspecified attributes. No I/O or grant.
 */
export function parseLfsFilterAttributes(
  bytes: Uint8Array,
  paths: readonly string[],
  complete: boolean,
): LfsFilterObservation[] {
  if (!complete) fail("INCOMPLETE");
  const requested = requestedPaths(paths);
  const fields = decode(bytes);
  if (fields.length !== paths.length * 3) fail("INVALID_OBSERVATION");
  const found = new Map<string, LfsFilterObservation>();
  for (let index = 0; index < fields.length; index += 3) {
    const path = fields[index],
      name = fields[index + 1],
      value = fields[index + 2];
    if (!requested.has(path) || found.has(path) || name !== "filter" || value.length > 4096)
      fail("INVALID_OBSERVATION");
    found.set(path, {
      path,
      attribute: value === "lfs" ? "lfs" : "other",
      reported: reported(value),
    });
  }
  return paths.map((path) => found.get(path)!);
}
