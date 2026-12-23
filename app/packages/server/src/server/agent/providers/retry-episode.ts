// Based on hermes-agent agent/turn_retry_receipt.py (MIT), Copyright (c) 2025 Nous Research.
// One retry episode is one status row. While it is open the row shows the latest attempt; when it
// closes, the row records how many attempts the episode took, the seconds spent waiting, and how it
// ended: repaired (the request got an answer), exhausted (the turn failed) or stopped (the turn was
// canceled). Counts only, never the response or error text, so exporting a chat replays nothing.

export type RetryResolution = "repaired" | "exhausted" | "stopped";

export interface RetryEpisodeCounts {
  attempts: number;
  waitedSeconds: number;
}

export function resolutionFor(status: "completed" | "failed" | "canceled"): RetryResolution {
  if (status === "completed") return "repaired";
  return status === "failed" ? "exhausted" : "stopped";
}

/** The counts an open episode carries into its closing row. */
export function addAttempt(
  counts: RetryEpisodeCounts | undefined,
  delaySeconds: number,
): RetryEpisodeCounts {
  return {
    attempts: (counts?.attempts ?? 0) + 1,
    waitedSeconds: (counts?.waitedSeconds ?? 0) + Math.max(0, delaySeconds),
  };
}

export function episodeMetadata(
  counts: RetryEpisodeCounts,
  status: "running" | "completed" | "failed" | "canceled",
): { attempts: number; waitedSeconds: number; resolution?: RetryResolution } {
  return {
    attempts: counts.attempts,
    waitedSeconds: counts.waitedSeconds,
    ...(status === "running" ? {} : { resolution: resolutionFor(status) }),
  };
}
