import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { StreamItem } from "@/types/stream";
import { appendPromptToDraft, collectRecentPrompts, type RecentPrompt } from "./model";

export interface RecentPromptsScope {
  serverId: string;
  agentId: string;
}

export interface RecentPromptsSnapshot {
  scope: RecentPromptsScope;
  /** Bumped on every open/close/scope change so an old picker's callback is stale forever. */
  generation: number;
  items: readonly RecentPrompt[];
}

export interface UseRecentPromptsOptions {
  serverId: string;
  agentId: string;
  /** False for new-agent drafts, terminal, read-only, and every busy/locked path. */
  enabled: boolean;
  /** Injected so the hook never subscribes to the stream; called only on explicit open. */
  readTimelineItems: (scope: RecentPromptsScope) => readonly StreamItem[];
  readDraft: () => string;
  replaceDraft: (text: string) => void;
  focus: () => void;
}

export interface RecentPromptsController {
  isOpen: boolean;
  items: readonly RecentPrompt[];
  canOpen: boolean;
  open: () => void;
  close: () => void;
  setOpen: (open: boolean) => void;
  selectPrompt: (promptId: string) => void;
}

const EMPTY_ITEMS: readonly RecentPrompt[] = [];

export function useRecentPrompts({
  serverId,
  agentId,
  enabled,
  readTimelineItems,
  readDraft,
  replaceDraft,
  focus,
}: UseRecentPromptsOptions): RecentPromptsController {
  const [snapshot, setSnapshot] = useState<RecentPromptsSnapshot | null>(null);
  const generationRef = useRef(0);
  const scopeRef = useRef<RecentPromptsScope>({ serverId, agentId });
  const enabledRef = useRef(enabled);
  const readTimelineRef = useRef(readTimelineItems);
  const readDraftRef = useRef(readDraft);
  const replaceDraftRef = useRef(replaceDraft);
  const focusRef = useRef(focus);

  scopeRef.current = { serverId, agentId };
  enabledRef.current = enabled;
  readTimelineRef.current = readTimelineItems;
  readDraftRef.current = readDraft;
  replaceDraftRef.current = replaceDraft;
  focusRef.current = focus;

  const close = useCallback(() => {
    generationRef.current += 1;
    setSnapshot(null);
  }, []);

  const open = useCallback(() => {
    if (!enabledRef.current) return;
    const scope = scopeRef.current;
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    setSnapshot({
      scope,
      generation,
      items: collectRecentPrompts(readTimelineRef.current(scope)),
    });
  }, []);

  const setOpen = useCallback(
    (openNext: boolean) => {
      if (openNext) open();
      else close();
    },
    [close, open],
  );

  const selectPrompt = useCallback(
    (promptId: string) => {
      if (!snapshot) return;
      if (!enabledRef.current) return;
      if (snapshot.generation !== generationRef.current) return;
      const currentScope = scopeRef.current;
      if (
        snapshot.scope.serverId !== currentScope.serverId ||
        snapshot.scope.agentId !== currentScope.agentId
      ) {
        return;
      }
      const prompt = snapshot.items.find((item) => item.id === promptId);
      if (!prompt) return;
      replaceDraftRef.current(appendPromptToDraft(readDraftRef.current(), prompt.text));
      focusRef.current();
      close();
    },
    [close, snapshot],
  );

  // A host/agent switch retires the picker; the generation bump also rejects any
  // selection callback captured under the previous scope.
  useEffect(() => {
    generationRef.current += 1;
    setSnapshot(null);
  }, [serverId, agentId]);

  useEffect(() => {
    if (!enabled) close();
  }, [close, enabled]);

  // An unmount retires any callback still holding this picker's snapshot.
  useEffect(
    () => () => {
      generationRef.current += 1;
    },
    [],
  );

  return useMemo(
    () => ({
      isOpen: snapshot !== null,
      items: snapshot?.items ?? EMPTY_ITEMS,
      canOpen: enabled,
      open,
      close,
      setOpen,
      selectPrompt,
    }),
    [close, enabled, open, selectPrompt, setOpen, snapshot],
  );
}
