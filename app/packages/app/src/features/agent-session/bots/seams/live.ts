// How shared Bots screens stay fresh without host change events: a visible screen re-reads every
// 10 seconds, as the approval card does today, and every screen re-reads on focus, on pull and
// after the person's own change. The pushes Amble already sends re-read their kind at once.
import type { QueryClient, QueryKey } from "@tanstack/react-query";

/** The approval card's interval. */
export const POLL_MS = 10_000;

/** The kinds of Bots data, the first part of every shared query key. */
export const KINDS = {
  bots: ["bots"],
  activity: ["activity"],
  approvals: ["approvals"],
  needsYou: ["needsYou"],
  routines: ["routines"],
  computers: ["computers"],
  conversations: ["conversations"],
} as const;

export type Kind = keyof typeof KINDS;

/**
 * Query options for a shared screen's read: polled only while `visible`, never in the
 * background, and read again when the app comes back to the front.
 */
export function liveOptions(visible: boolean) {
  return {
    refetchInterval: visible ? POLL_MS : (false as const),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  };
}

/** The pushes the host already sends, and the kinds each makes stale. */
const PUSH_KINDS: Record<string, readonly Kind[]> = {
  "song.pets.changed": ["bots"],
  "song.runtime.call-ended": ["activity", "conversations"],
  agent_update: ["activity", "conversations", "needsYou"],
  agent_stream: ["conversations"],
  agent_permission_request: ["approvals", "needsYou"],
  agent_permission_resolved: ["approvals", "needsYou"],
  "agent.reactions.changed": ["conversations"],
};

/** The kinds a host message makes stale, or none. */
export function kindsForPush(type: string): readonly Kind[] {
  return PUSH_KINDS[type] ?? [];
}

/** Re-read every shared query of `kinds`. */
export function readKindsAgain(client: QueryClient, kinds: readonly Kind[]): void {
  for (const kind of kinds) void client.invalidateQueries({ queryKey: KINDS[kind] as QueryKey });
}
