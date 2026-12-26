import type { Logger } from "pino";

export type WorktreeChangeReason = "created" | "archived";
type Trigger = (reason: WorktreeChangeReason) => void;

let installed: Trigger | null = null;

/** The daemon installs this once at startup; pass null to remove it. */
export function setWorktreeRetentionTrigger(trigger: Trigger | null): void {
  installed = trigger;
}

export function getWorktreeRetentionTrigger(): Trigger | null {
  return installed;
}

/**
 * The single call made after a worktree is created or archived. Does nothing until a trigger is
 * installed, and never throws, so it cannot fail the create or archive that called it.
 */
export function notifyWorktreeChanged(reason: WorktreeChangeReason): void {
  try {
    installed?.(reason);
  } catch {
    // Cleanup is best effort.
  }
}

/**
 * Wraps a cleanup run so triggers never overlap: one that arrives mid-run asks for a single
 * follow-up run. Failures are logged and swallowed.
 */
export function createWorktreeRetentionTrigger(options: {
  run: () => Promise<unknown>;
  logger?: Pick<Logger, "warn">;
}): Trigger {
  let running = false;
  let again = false;
  const loop = async (): Promise<void> => {
    running = true;
    try {
      do {
        again = false;
        try {
          await options.run();
        } catch (error) {
          options.logger?.warn({ err: error }, "Worktree cleanup failed");
        }
      } while (again);
    } finally {
      running = false;
    }
  };
  return () => {
    if (running) {
      again = true;
      return;
    }
    void loop();
  };
}
