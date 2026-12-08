import { statSync } from "node:fs";
import { stat } from "node:fs/promises";
import { win32 } from "node:path";

/**
 * Amble-only: memoized Windows executable lookup used by the spawn path.
 *
 * The lookup order is exactly the one `resolveWindowsExecutable` always had:
 * the working directory first, then each PATH entry in order, and inside each
 * directory each PATHEXT value in order. What changed is cost: results are
 * cached (positive and negative), a hit costs one `stat`, the asynchronous
 * variant never blocks the event loop, and a cold synchronous walk is bounded
 * by a deadline instead of running unbounded on the daemon main thread.
 */

export interface WindowsLaunchOptions {
  cwd: string;
  env: Record<string, string | undefined>;
}

export const POSITIVE_TTL_MS = 60_000;
export const NEGATIVE_TTL_MS = 5_000;
export const RESOLUTION_DEADLINE_MS = 2_000;
export const STAT_CONCURRENCY = 8;
const MAX_ENTRIES = 512;

export interface ResolverDependencies {
  /** Returns true when `file` is a regular file. Must not throw. */
  isFileSync: (file: string) => boolean;
  isFileAsync: (file: string) => Promise<boolean>;
  now: () => number;
}

function defaultIsFileSync(file: string): boolean {
  try {
    return statSync(file, { throwIfNoEntry: false })?.isFile() === true;
  } catch {
    return false;
  }
}

async function defaultIsFileAsync(file: string): Promise<boolean> {
  try {
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
}

export function environmentValue(env: NodeJS.ProcessEnv, name: string): string | undefined {
  // Match Node's case-insensitive Windows environment selection.
  const key = Object.keys(env)
    .sort()
    .find((entry) => entry.toUpperCase() === name);
  return key === undefined ? undefined : env[key];
}

interface Plan {
  hasPath: boolean;
  /** Candidate files in the working directory, always checked first and fresh. */
  cwdCandidates: string[];
  /** Candidate files from each PATH entry, in PATH then PATHEXT order. */
  pathCandidates: string[];
  /** Cache key: command, PATH, PATHEXT, plus cwd only when a PATH entry is cwd-relative. */
  pathKey: string;
}

function isDriveAbsolute(entry: string): boolean {
  return /^(?:[a-zA-Z]:[\\/]|[\\/]{2})/u.test(entry);
}

function buildPlan(command: string, options: WindowsLaunchOptions): Plan {
  const hasPath = /[\\/]/u.test(command) || win32.isAbsolute(command);
  const pathValue = environmentValue(options.env, "PATH") ?? "";
  const pathExtValue = environmentValue(options.env, "PATHEXT") ?? ".COM;.EXE;.BAT;.CMD";
  const pathEntries = hasPath ? [] : pathValue.split(";");
  const extensions = win32.extname(command)
    ? [""]
    : pathExtValue.split(";").filter((extension) => /^\.(?:com|exe|bat|cmd)$/iu.test(extension));
  const candidatesFor = (directory: string): string[] => {
    const base = win32.resolve(options.cwd, directory.replace(/^"(.*)"$/u, "$1"), command);
    return extensions.map((extension) => base + extension);
  };
  const dependsOnCwd = pathEntries.some(
    (entry) => !isDriveAbsolute(entry.replace(/^"(.*)"$/u, "$1")),
  );
  return {
    hasPath,
    cwdCandidates: candidatesFor(options.cwd),
    pathCandidates: pathEntries.flatMap(candidatesFor),
    pathKey: JSON.stringify([command, pathValue, pathExtValue, dependsOnCwd ? options.cwd : null]),
  };
}

interface CacheEntry {
  /** The resolved file, or null for a cached miss. */
  result: string | null;
  expiresAt: number;
  kind: "hit" | "miss" | "deadline";
}

export class WindowsExecutableResolver {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inflight = new Map<string, Promise<string | null>>();
  private readonly deps: ResolverDependencies;

  constructor(deps: Partial<ResolverDependencies> = {}) {
    this.deps = {
      isFileSync: deps.isFileSync ?? defaultIsFileSync,
      isFileAsync: deps.isFileAsync ?? defaultIsFileAsync,
      now: deps.now ?? Date.now,
    };
  }

  invalidate(): void {
    this.cache.clear();
  }

  /** Forget one command (any PATH/cwd), e.g. after a spawn ENOENT. */
  invalidateCommand(command: string): void {
    for (const key of this.cache.keys()) {
      if ((JSON.parse(key) as unknown[])[0] === command) this.cache.delete(key);
    }
  }

  private read(key: string): CacheEntry | undefined {
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.deps.now()) {
      this.cache.delete(key);
      return undefined;
    }
    // A cached hit must still exist; this is one stat, not a PATH walk.
    if (entry.kind === "hit" && !this.deps.isFileSync(entry.result!)) {
      this.cache.delete(key);
      return undefined;
    }
    return entry;
  }

  private write(key: string, result: string | null, kind: CacheEntry["kind"]): void {
    if (this.cache.size >= MAX_ENTRIES) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.delete(key);
    this.cache.set(key, {
      result,
      kind,
      expiresAt: this.deps.now() + (kind === "hit" ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS),
    });
  }

  private firstCwdFileSync(plan: Plan): string | null {
    return plan.cwdCandidates.find((candidate) => this.deps.isFileSync(candidate)) ?? null;
  }

  /**
   * Synchronous entry point for callers that cannot await (`spawn`). The
   * working-directory candidates are always checked fresh (a few stats). The
   * PATH part is cached, so a hit costs one stat. A cold PATH walk is bounded by
   * `deadlineMs`; on timeout the plain command name is returned, remembered for
   * the negative TTL, and an asynchronous resolution is started so the next
   * call finds the real answer in the cache.
   */
  resolveSync(
    command: string,
    options: WindowsLaunchOptions,
    deadlineMs = RESOLUTION_DEADLINE_MS,
  ): string | null {
    const plan = buildPlan(command, options);
    const fromCwd = this.firstCwdFileSync(plan);
    if (fromCwd !== null || plan.hasPath) return fromCwd;

    const cached = this.read(plan.pathKey);
    if (cached) return cached.kind === "deadline" ? command : cached.result;

    const startedAt = this.deps.now();
    for (const candidate of plan.pathCandidates) {
      if (this.deps.now() - startedAt > deadlineMs) {
        this.write(plan.pathKey, command, "deadline");
        void this.resolveAsyncPath(command, plan, deadlineMs).catch(() => undefined);
        return command;
      }
      if (this.deps.isFileSync(candidate)) {
        this.write(plan.pathKey, candidate, "hit");
        return candidate;
      }
    }
    this.write(plan.pathKey, null, "miss");
    return null;
  }

  /**
   * Asynchronous lookup: never blocks the event loop, probes PATH candidates in
   * ordered batches of `STAT_CONCURRENCY`, is single-flight per key and falls
   * back to the plain command name after `deadlineMs`.
   */
  async resolve(
    command: string,
    options: WindowsLaunchOptions,
    deadlineMs = RESOLUTION_DEADLINE_MS,
  ): Promise<string | null> {
    const plan = buildPlan(command, options);
    const deadlineAt = this.deps.now() + deadlineMs;
    const fromCwd = await this.firstFile(plan.cwdCandidates, deadlineAt);
    if (fromCwd.file !== null) return fromCwd.file;
    if (!fromCwd.complete) return command;
    if (plan.hasPath) return null;
    const cached = this.read(plan.pathKey);
    if (cached && cached.kind !== "deadline") return cached.result;
    return this.resolveAsyncPath(command, plan, deadlineMs);
  }

  private resolveAsyncPath(
    command: string,
    plan: Plan,
    deadlineMs: number,
  ): Promise<string | null> {
    const running = this.inflight.get(plan.pathKey);
    if (running) return running;
    const promise = this.walkPathAsync(command, plan, deadlineMs).finally(() => {
      this.inflight.delete(plan.pathKey);
    });
    this.inflight.set(plan.pathKey, promise);
    return promise;
  }

  private async firstFile(
    candidates: string[],
    deadlineAt: number,
  ): Promise<{ file: string | null; complete: boolean }> {
    for (let index = 0; index < candidates.length; index += STAT_CONCURRENCY) {
      if (this.deps.now() > deadlineAt) return { file: null, complete: false };
      const batch = candidates.slice(index, index + STAT_CONCURRENCY);
      const found = await Promise.all(batch.map((candidate) => this.deps.isFileAsync(candidate)));
      const hit = found.indexOf(true);
      if (hit >= 0) return { file: batch[hit]!, complete: true };
    }
    return { file: null, complete: true };
  }

  private async walkPathAsync(
    command: string,
    plan: Plan,
    deadlineMs: number,
  ): Promise<string | null> {
    const part = await this.firstFile(plan.pathCandidates, this.deps.now() + deadlineMs);
    if (!part.complete) {
      this.write(plan.pathKey, command, "deadline");
      return command;
    }
    this.write(plan.pathKey, part.file, part.file === null ? "miss" : "hit");
    return part.file;
  }
}

export const defaultWindowsExecutableResolver = new WindowsExecutableResolver();
