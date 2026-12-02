import { performance } from "node:perf_hooks";
import type { Logger } from "pino";

export const PROVIDER_SETUP_TIMEOUT_MS = 10_000;
export const PROVIDER_SETUP_TIMEOUT_CODE = "PROVIDER_SETUP_TIMEOUT";
/** A timer that fires this much later than scheduled means the event loop, not the check, stalled. */
export const STALL_LAG_MS = 250;

/**
 * PROVIDER_SETUP_TIMEOUT, noting whether this host's own event loop was blocked while it
 * waited. A blocked loop says nothing about the CLI that was being looked for.
 */
export class InstallationCheckTimeoutError extends Error {
  constructor(readonly eventLoopStalled: boolean) {
    super(PROVIDER_SETUP_TIMEOUT_CODE);
  }
}

interface InstallationCheckOptions {
  logger: Logger;
  provider: string;
  label?: string;
  timeoutMs?: number;
  /** Monotonic millisecond clock. */
  now?: () => number;
}

/**
 * Bounds a provider installation check. The check is filesystem-only, so a timeout is more
 * often a blocked event loop than a slow check: when the timer fired late, the check gets one
 * more window (the same promise, not a second probe) before PROVIDER_SETUP_TIMEOUT is raised.
 * The error code and message are unchanged; the cause is logged.
 */
export function runInstallationCheck(
  check: Promise<boolean>,
  options: InstallationCheckOptions,
): Promise<boolean> {
  const timeoutMs = options.timeoutMs ?? PROVIDER_SETUP_TIMEOUT_MS;
  const now = options.now ?? (() => performance.now());
  const startedAt = now();
  let attempt = 0;
  let anyStalled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Same promise shape as withTimeout, so settle ordering for callers is unchanged.
  const timeout = new Promise<never>((_, reject) => {
    const arm = (): void => {
      attempt += 1;
      const windowStartedAt = now();
      timer = setTimeout(() => {
        const timerLagMs = Math.max(0, Math.round(now() - windowStartedAt - timeoutMs));
        const stalled = timerLagMs > STALL_LAG_MS;
        anyStalled ||= stalled;
        const willRetry = stalled && attempt === 1;
        options.logger.warn(
          {
            provider: options.provider,
            label: options.label,
            elapsedMs: Math.round(now() - startedAt),
            timerLagMs,
            attempt,
            eventLoopStalled: stalled,
            willRetry,
          },
          "Provider installation check timed out",
        );
        if (willRetry) arm();
        else reject(new InstallationCheckTimeoutError(anyStalled));
      }, timeoutMs);
    };
    arm();
  });
  return Promise.race([check, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}
