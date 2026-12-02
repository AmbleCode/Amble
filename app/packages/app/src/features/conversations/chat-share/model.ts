export const CHAT_SHARE_DURATIONS = [
  { minutes: 15, labelKey: "chatShare.minutes15" },
  { minutes: 60, labelKey: "chatShare.hour1" },
  { minutes: 240, labelKey: "chatShare.hours4" },
] as const;

export const CHAT_SHARE_DEFAULT_MINUTES = 60;

/** The sentence a person pastes into the other chat; the agent reads the code from it. */
export function chatSharePrompt(code: string): string {
  return `Read chat ${code}`;
}

export type ChatShareErrorKey = "unavailable" | "limit" | "signIn" | "failed";

/** Host codes arrive as `Error.message`; anything unrecognised is a generic failure. */
export function chatShareErrorKey(error: unknown): ChatShareErrorKey {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("CHAT_SHARE_UNAVAILABLE")) return "unavailable";
  if (message.includes("CHAT_SHARE_LIMIT")) return "limit";
  if (message.includes("CHAT_SHARE_SIGN_IN_REQUIRED")) return "signIn";
  return "failed";
}
