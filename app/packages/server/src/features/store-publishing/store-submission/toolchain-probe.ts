import type { StoreReleaseEnvironment } from "./inspect.js";

/**
 * How long a toolchain answer is trusted. Whether Java, Ruby or Xcode is installed does not change
 * between two looks at the Publish page, but it is the slowest part of opening it: each probe starts
 * a process, and Ruby tools load their gems first. A tool that is present is remembered for two
 * minutes; one that is missing only long enough to share one answer between the inspections a single
 * page opening starts together, so installing it and pressing "check again" shows the change at once.
 */
export const TOOL_FOUND_TTL_MS = 120_000;
export const TOOL_MISSING_TTL_MS = 5_000;

interface CachedProbe {
  expiresAt: number;
  result: Promise<{ ok: boolean }>;
  settled: boolean;
}

const cacheByEnvironment = new WeakMap<object, Map<string, CachedProbe>>();

/**
 * Run a read-only toolchain probe at most once per environment and key, sharing the answer with
 * concurrent callers. Never use it for facts that change under the user (git state, connected devices).
 */
export function probeToolchainOnce<T extends { ok: boolean }>(
  env: object,
  key: string,
  run: () => Promise<T>,
  now: () => number = Date.now,
): Promise<T> {
  let cache = cacheByEnvironment.get(env);
  if (!cache) {
    cache = new Map();
    cacheByEnvironment.set(env, cache);
  }
  const existing = cache.get(key);
  if (existing && (!existing.settled || existing.expiresAt > now()))
    return existing.result as Promise<T>;
  const result = run();
  const entry: CachedProbe = { expiresAt: Number.POSITIVE_INFINITY, result, settled: false };
  cache.set(key, entry);
  void result.then(
    (probeResult) => {
      entry.settled = true;
      entry.expiresAt = now() + (probeResult.ok ? TOOL_FOUND_TTL_MS : TOOL_MISSING_TTL_MS);
      return undefined;
    },
    () => {
      entry.settled = true;
      entry.expiresAt = 0;
      return undefined;
    },
  );
  return result;
}

/**
 * Whether an executable is on the PATH, answered by looking at the file system. Starting the tool to
 * ask for its version costs seconds for Ruby tools such as fastlane and answers a different question
 * ("does it start") than the one Publish asks ("is it installed"). A tool this cannot find may still
 * be found by the host's own PATH additions, so the caller falls back to running it.
 */
export function findExecutableOnPath(
  env: Pick<StoreReleaseEnvironment, "env" | "exists" | "join" | "platform">,
  command: string,
): boolean {
  const windows = (env.platform ?? process.platform) === "win32";
  const pathValue = env.env.PATH ?? env.env.Path ?? env.env.path ?? "";
  const delimiter = windows ? ";" : ":";
  const names = windows
    ? [`${command}.exe`, `${command}.bat`, `${command}.cmd`, command]
    : [command];
  for (const directory of pathValue.split(delimiter)) {
    if (!directory) continue;
    for (const name of names) {
      if (env.exists(env.join(directory, name))) return true;
    }
  }
  return false;
}
