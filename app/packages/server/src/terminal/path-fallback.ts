import path from "node:path";

function flavor(platform: NodeJS.Platform): path.PlatformPath {
  return platform === "win32" ? path.win32 : path.posix;
}

function comparable(entry: string, platform: NodeJS.Platform): string {
  let normalized = flavor(platform).normalize(entry);
  while (normalized.endsWith("/") || normalized.endsWith("\\")) {
    normalized = normalized.slice(0, -1);
  }
  return platform === "win32" ? normalized.toLowerCase() : normalized;
}

/**
 * Append Amble-managed tool directories to one terminal's PATH. Existing entries keep
 * their order and priority, so a user's own Node, npm or git wins over the managed
 * copy. Only the returned environment changes; the daemon's process.env, the machine
 * and user PATH, the registry and shell profiles are never touched.
 */
export function appendFallbackPathEntries(
  env: Record<string, string>,
  entries: readonly string[] | undefined,
  platform: NodeJS.Platform = process.platform,
): Record<string, string> {
  if (!entries?.length) {
    return env;
  }

  const { isAbsolute, delimiter } = flavor(platform);
  const pathKey =
    platform === "win32"
      ? (Object.keys(env).find((key) => key.toLowerCase() === "path") ?? "PATH")
      : "PATH";
  const current = env[pathKey] === undefined ? [] : env[pathKey].split(delimiter);
  const seen = new Set(current.map((entry) => comparable(entry, platform)));
  const added: string[] = [];
  for (const entry of entries) {
    // A managed entry is one absolute directory; anything that would split or
    // quote the PATH value is dropped rather than interpreted.
    if (
      typeof entry !== "string" ||
      !isAbsolute(entry) ||
      entry.includes(delimiter) ||
      ['"', "\0", "\r", "\n"].some((character) => entry.includes(character))
    ) {
      continue;
    }
    const key = comparable(entry, platform);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    added.push(entry);
  }
  if (!added.length) {
    return env;
  }
  return { ...env, [pathKey]: [...current, ...added].join(delimiter) };
}
