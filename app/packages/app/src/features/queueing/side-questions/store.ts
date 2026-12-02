import { useCallback } from "react";
import { create } from "zustand";
import type { SideAnswer } from "@/composer/side-question";

/**
 * `/btw` answers waiting to be read, one per conversation. The host keeps none of them, so a reply
 * that arrives after the person left its chat has to be held here or it is lost. Memory only: the
 * answer is never written to the conversation or to device storage.
 */
export const MAX_KEPT_SIDE_ANSWERS = 20;

const useSideAnswerStore = create<{ answers: ReadonlyMap<string, SideAnswer> }>(() => ({
  answers: new Map(),
}));

function conversationKey(serverId: string, agentId: string): string {
  return JSON.stringify([serverId, agentId]);
}

export function keepSideAnswer(serverId: string, value: SideAnswer): void {
  const key = conversationKey(serverId, value.agentId);
  useSideAnswerStore.setState(({ answers }) => {
    const next = new Map(answers);
    next.delete(key);
    next.set(key, value);
    for (const oldest of next.keys()) {
      if (next.size <= MAX_KEPT_SIDE_ANSWERS) break;
      next.delete(oldest);
    }
    return { answers: next };
  });
}

export function readKeptSideAnswer(serverId: string, agentId: string): SideAnswer | null {
  return useSideAnswerStore.getState().answers.get(conversationKey(serverId, agentId)) ?? null;
}

export function dismissSideAnswer(serverId: string, agentId: string): void {
  useSideAnswerStore.setState(({ answers }) => {
    const next = new Map(answers);
    next.delete(conversationKey(serverId, agentId));
    return { answers: next };
  });
}

/** This conversation's kept answer, and only this conversation's. */
export function useSideAnswer(serverId: string, agentId: string) {
  const value = useSideAnswerStore(
    ({ answers }) => answers.get(conversationKey(serverId, agentId)) ?? null,
  );
  const dismiss = useCallback(() => dismissSideAnswer(serverId, agentId), [serverId, agentId]);
  return { value, dismiss };
}
