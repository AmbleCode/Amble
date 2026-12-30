import { parseDraftGuessesRequest } from "../draft-guesses/index.js";
import { isPromptSuggestionsRequest } from "../prompt-suggestions/index.js";
import { isSuggestedRepliesRequest } from "../suggested-replies/index.js";
import type { BusyBehavior } from "./preferences.js";

/**
 * The saved `/busy` default for a message a person typed, or undefined to keep what was sent.
 * A choice made for the message itself always wins.
 */
export async function savedDefaultForTyped(input: {
  message: {
    text: string;
    activeTurnBehavior?: string;
    behaviorFromSettings?: boolean;
    sourceAgentId?: string;
    safeFollowup?: boolean;
    sessionMode?: string;
    taskMode?: string;
  };
  /** A turn is running and it is not waiting on a permission question. */
  busy: boolean;
  savedDefault(): Promise<BusyBehavior | undefined>;
}): Promise<BusyBehavior | undefined> {
  const { message } = input;
  if (message.sourceAgentId || message.safeFollowup || !input.busy) return undefined;
  if (message.activeTurnBehavior && !message.behaviorFromSettings) return undefined;
  // Commands act on their own, busy or not.
  if (
    message.text.trimStart().startsWith("/") ||
    isSuggestedRepliesRequest(message.text) ||
    isPromptSuggestionsRequest(message.text) ||
    parseDraftGuessesRequest(message.text) !== undefined
  ) {
    return undefined;
  }
  const saved = await input.savedDefault();
  // The queue cannot keep these, so they go as sent.
  if (saved === "queue" && (message.sessionMode || message.taskMode === "manager"))
    return undefined;
  return saved;
}
