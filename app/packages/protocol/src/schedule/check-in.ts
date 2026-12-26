/**
 * Check-in rules the app and the host share. A check-in is a schedule with a fixed name marker
 * whose runs end with a "Needs you:" line. The 14 day pause for unanswered items is adapted from
 * CopilotKit/OpenBot's proactivity (MIT).
 */
export const CHECK_IN_NAME_PREFIX = "Check-in: ";
/** The line a check-in ends with when something needs the Owner; an item is read from it. */
export const CHECK_IN_NEEDS_LABEL = "Needs you:";
export const CHECK_IN_UNANSWERED_PAUSE_MS = 14 * 24 * 60 * 60 * 1000;

const NEEDS_LINE = /^[ \t>*-]*needs you:[ \t]*(.*)$/gim;
const NOTHING = /^(?:nothing|none|n\/a|no action)(?![\p{L}\p{N}])|^-+$/iu;

/** The last "Needs you:" line of run output, or null when there is none or it says nothing. */
export function checkInNeedsLine(output: string | null | undefined): string | null {
  if (!output) return null;
  let found: string | null = null;
  for (const match of output.matchAll(NEEDS_LINE)) found = (match[1] ?? "").trim();
  if (!found || NOTHING.test(found)) return null;
  return found;
}

export interface CheckInPauseInput {
  name: string | null;
  createdAt: string;
  checkInAnsweredAt?: string;
  runs: ReadonlyArray<{ status: string; endedAt: string | null; output: string | null }>;
}

/**
 * True when the oldest item raised since the Owner last answered has waited 14 days. Only
 * periodic check-ins count; one that raised nothing is never paused.
 */
export function isCheckInUnanswered(schedule: CheckInPauseInput, nowMs: number): boolean {
  if (!schedule.name?.startsWith(CHECK_IN_NAME_PREFIX)) return false;
  const since = Date.parse(schedule.checkInAnsweredAt ?? schedule.createdAt);
  return schedule.runs.some((run) => {
    if (run.status !== "succeeded" || !run.endedAt) return false;
    const at = Date.parse(run.endedAt);
    return (
      at > since && nowMs - at >= CHECK_IN_UNANSWERED_PAUSE_MS && !!checkInNeedsLine(run.output)
    );
  });
}
