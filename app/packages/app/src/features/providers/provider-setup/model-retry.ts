import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";

/**
 * A freshly installed provider (OpenCode in particular) can take longer than one
 * catalog request to start on the host. After an install completes, the sheet keeps
 * re-checking its models for this long before it hands the decision back to the person.
 */
export const MODEL_RETRY_WINDOW_MS = 90_000;
const MODEL_RETRY_FIRST_DELAY_MS = 1_000;
const MODEL_RETRY_MAX_DELAY_MS = 2_000;

/** Bounded backoff: 1s, 1.5s, then every 2s. */
export function modelRetryDelayMs(attempt: number): number {
  return Math.min(MODEL_RETRY_FIRST_DELAY_MS + attempt * 500, MODEL_RETRY_MAX_DELAY_MS);
}

// Retrying cannot fix a provider that started but has nothing to offer yet, such as
// no connected account. Anything else (loading, unavailable, a startup timeout) may
// resolve once the provider finishes starting.
const DEFINITE_FAILURE = /no connected providers|auth(?:enticate| login)|not authenticated/i;

export function isDefiniteModelFailure(
  entry: Pick<ProviderSnapshotEntry, "status" | "error"> | undefined,
): boolean {
  return entry?.status === "error" && DEFINITE_FAILURE.test(entry.error ?? "");
}
