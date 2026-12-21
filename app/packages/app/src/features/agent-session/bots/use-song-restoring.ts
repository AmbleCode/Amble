import { useEffect } from "react";
import type { DotChat } from "./model";
import { isRestoringSavedBots, restoredBotsChat } from "./startup-view";

const RESTORE_TIMEOUT_MS = 5000;

/** Neutral "opening" state for a saved conversation, bounded so it can never stick. */
export function useBotsRestoring(
  input: Parameters<typeof isRestoringSavedBots>[0] & { settle(chat: DotChat): void },
): boolean {
  const { settle, data } = input;
  const restoring = isRestoringSavedBots(input);
  const chat =
    (restoring && data.selectedDotId ? restoredBotsChat(data, data.selectedDotId) : null) ??
    undefined;
  useEffect(() => {
    if (!chat) return undefined;
    const timer = setTimeout(() => settle(chat), RESTORE_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [chat, settle]);
  return restoring;
}
