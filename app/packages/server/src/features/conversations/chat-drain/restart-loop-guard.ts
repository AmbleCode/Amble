import { readFile, rm } from "node:fs/promises";
import { writePrivateFileAtomic } from "../../../server/private-files.js";

/**
 * Restart-loop breaker. Portions Copyright (c) 2025 Nous Research
 * (MIT; see legal/third-party-notices.txt).
 *
 * A supervisor that respawns the host after a stop can turn "resume what the restart interrupted"
 * into a loop: the resumed turn does whatever stopped the host. Each boot that has something to
 * resume is recorded, and boots CHAIN while the gap between them stays within `maxGapMs` (a slow
 * loop trips like a fast one; real quiet breaks the chain). When the chain reaches `maxRestarts`
 * the caller skips auto-resume and the home-channel notice. Any I/O failure fails OPEN: a broken
 * file must never wedge startup, and the user-message-driven resume note cannot loop.
 */
export const RESTART_LOOP_MAX_RESTARTS = 3;
export const RESTART_LOOP_WINDOW_MS = 60_000;
export const RESTART_LOOP_MAX_GAP_MS = 300_000;
const MAX_STORED_BOOTS = 50;

async function load(file: string): Promise<number[]> {
  try {
    const data: unknown = JSON.parse((await readFile(file, "utf8")).replace(/^﻿/u, ""));
    const boots = (data as { boots?: unknown } | null)?.boots;
    return Array.isArray(boots)
      ? boots.filter(
          (value): value is number => typeof value === "number" && Number.isFinite(value),
        )
      : [];
  } catch {
    return [];
  }
}

/** Unbroken chain of boots up to `at` (oldest first); a wider gap ends it. */
function chainEndingAt(boots: number[], at: number, gap: number): number[] {
  const chain: number[] = [];
  let previous = at;
  for (const boot of [...boots].sort((a, b) => b - a)) {
    // A clock step backwards leaves a future entry; it is adjacent, not a break.
    if (boot > at) {
      chain.unshift(boot);
      continue;
    }
    if (previous - boot > gap) break;
    chain.unshift(boot);
    previous = boot;
  }
  return chain;
}

export function createRestartLoopGuard(options: {
  file: string;
  now?: () => number;
  maxRestarts?: number;
  windowMs?: number;
  maxGapMs?: number;
}) {
  const now = options.now ?? Date.now;
  const maxRestarts = options.maxRestarts ?? RESTART_LOOP_MAX_RESTARTS;
  const gap = Math.max(
    1,
    options.windowMs ?? RESTART_LOOP_WINDOW_MS,
    options.maxGapMs ?? RESTART_LOOP_MAX_GAP_MS,
  );
  return {
    /** Record this boot; true when the chain reached the limit and auto-resume must be skipped. */
    async checkAndRecord(): Promise<boolean> {
      const at = now();
      const boots = [...chainEndingAt(await load(options.file), at, gap), at];
      try {
        await writePrivateFileAtomic(
          options.file,
          `${JSON.stringify({ boots: boots.slice(-MAX_STORED_BOOTS) })}\n`,
        );
      } catch {
        // Fail open.
      }
      return maxRestarts > 0 && boots.length >= maxRestarts;
    },
    /** Forget the chain (a clean, long-lived run, or a test). */
    async clear(): Promise<void> {
      try {
        await rm(options.file);
      } catch {
        // Already gone.
      }
    },
  };
}
export type RestartLoopGuard = ReturnType<typeof createRestartLoopGuard>;
