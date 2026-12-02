import type { ActivityAvailability, ActivitySection } from "./model";

/** What the Activity headline says: how many agents need the person, and what else is going on. */
export interface ActivityHeadline {
  needs: number;
  review: number;
  working: number;
}

function sectionSize(sections: readonly ActivitySection[], id: ActivitySection["id"]): number {
  return sections.find((section) => section.id === id)?.items.length ?? 0;
}

/**
 * The counts behind the headline, from the same sections the page draws. It stays silent (returns
 * `null`) until every selected computer has loaded and is reachable: while loading, offline or
 * showing last-known data, "nothing needs you" would claim more than the page knows.
 */
export function buildActivityHeadline(
  sections: readonly ActivitySection[],
  availability: ActivityAvailability,
): ActivityHeadline | null {
  if (availability !== "ready" && availability !== "empty") return null;
  return {
    needs: sectionSize(sections, "needs_input"),
    review: sectionSize(sections, "review"),
    working: sectionSize(sections, "working"),
  };
}
