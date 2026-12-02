/**
 * Starter tour for a Bot's first conversation. Portions
 * Copyright (c) 2026 CopilotKit (MIT; see legal/third-party-notices.txt).
 *
 * Amble changes: a starter fills the Bot's unsent composer instead of sending, so the Owner reads
 * and edits it first; the interactive-interface starter is left out because Amble Bots do not draw
 * interfaces; the tour is offered while the Bot has no conversation, instead of being claimed in
 * account preferences.
 *
 * Starter requests are ordinary messages from the person, never Bot instructions.
 */
export interface StarterSuggestion {
  id: string;
  title: string;
  message: string;
}

export const STARTER_SUGGESTIONS: readonly StarterSuggestion[] = [
  {
    id: "search",
    title: "Rank Hacker News",
    message:
      "Use web search to find the top 10 stories on the Hacker News front page right now. List them by points, with their points and links.",
  },
  {
    id: "browser",
    title: "Browse Google Maps",
    message:
      "Use your browser to open Google Maps and check the British Museum's Saturday opening hours. Then get walking directions from King's Cross station, list them step by step, and tell me when to leave to arrive at opening time. Don't sign in or change anything.",
  },
  {
    id: "app",
    title: "Triage my inbox",
    message:
      "Use Gmail to read my emails from the past 24 hours and tell me the top 2 that need my attention, and why. Don't mark anything as read or change anything. If Gmail isn't connected, tell me how to connect it in Amble, then continue this request.",
  },
];

/** The tour is for a Bot that has not had a conversation yet; afterwards it stays out of the way. */
export function showStarterTour(chats: readonly { dotId: string }[], dotId: string): boolean {
  return !chats.some((chat) => chat.dotId === dotId);
}
