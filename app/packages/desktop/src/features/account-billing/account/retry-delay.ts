const FIRST_RETRY_MS = 15_000;
const BUSY_RETRY_MS = 60_000;
const MAX_RETRY_MS = 300_000;

/**
 * How long to wait after a failed account service attempt. Every attempt counts against a
 * registration limit shared by all of the account's computers, so a computer that keeps failing
 * slows down. The first retry stays prompt; a busy service is left alone for longer.
 * `failures` counts consecutive failures including this one.
 */
export function accountRetryDelayMs(failures: number, code: string, random: () => number): number {
  const floor = code === "ACCOUNT_ACCESS_BUSY" ? BUSY_RETRY_MS : FIRST_RETRY_MS;
  const delay = Math.min(MAX_RETRY_MS, floor * 2 ** Math.max(0, failures - 1));
  // Jitter downwards so computers that failed together do not return together.
  return delay === FIRST_RETRY_MS ? delay : Math.round(delay * (1 - 0.2 * random()));
}

const ACCOUNT_CODE =
  /^ACCOUNT_(AUTH_REQUIRED|ACCESS_(SETUP_REQUIRED|REQUEST_INVALID|PROOF_INVALID|BUSY|UNAVAILABLE))$/;

/** The fixed code to report for a failure. Unmapped provider text is never surfaced. */
export function accountErrorCode(cause: unknown): string {
  return cause instanceof Error && ACCOUNT_CODE.test(cause.message)
    ? cause.message
    : "ACCOUNT_ACCESS_UNAVAILABLE";
}
