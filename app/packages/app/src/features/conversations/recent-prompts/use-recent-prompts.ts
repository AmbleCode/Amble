import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { StreamItem } from "@/types/stream";
import {
  appendPromptToDraft,
  buildPromptSearchItems,
  collectRecentPrompts,
  type RecentPrompt,
} from "./model";
import { useStarredPromptsStore, type PromptSearchScope } from "./starred-store";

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
  workspaceId?: string;
  projectId?: string;
  hasAgent?: boolean;
  /** False for terminal, read-only, command drafts, and every busy/locked path. */
  enabled: boolean;
  /** Injected so the hook never subscribes to the stream; called only on explicit open. */
  readTimelineItems: (scope: RecentPromptsScope) => readonly StreamItem[];
  /** Optional cross-chat local reader (e.g. other loaded conversations on this host). */
  readAllPrompts?: () => readonly RecentPrompt[];
  /** Optional daemon fetcher for persisted history across chats. */
  fetchRemotePrompts?: (scope: PromptSearchScope) => Promise<readonly RecentPrompt[]>;
  readDraft: () => string;
  replaceDraft: (text: string) => void;
  focus: () => void;
}

export interface RecentPromptsController {
  isOpen: boolean;
  items: readonly RecentPrompt[];
  canOpen: boolean;
  scope: PromptSearchScope;
  availableScopes: readonly PromptSearchScope[];
  isLoadingHistory: boolean;
  canStarDraft: boolean;
  setScope: (scope: PromptSearchScope) => void;
  toggleStar: (prompt: RecentPrompt) => void;
  starDraft: () => boolean;
  open: () => void;
  close: () => void;
  setOpen: (open: boolean) => void;
  selectPrompt: (promptId: string) => void;
}

const EMPTY_ITEMS: readonly RecentPrompt[] = [];

export function getAvailablePromptScopes(options: {
  hasAgent: boolean;
  hasProject: boolean;
}): readonly PromptSearchScope[] {
  if (!options.hasAgent) {
    return options.hasProject ? ["project", "all"] : ["all"];
  }
  return options.hasProject ? ["thread", "project", "all"] : ["thread", "all"];
}

export function resolveEffectivePromptScope(
  preferred: PromptSearchScope,
  available: readonly PromptSearchScope[],
): PromptSearchScope {
  if (available.includes(preferred)) return preferred;
  return available[available.length - 1] ?? "all";
}

export function useRecentPrompts({
  serverId,
  agentId,
  workspaceId,
  projectId,
  hasAgent = true,
  enabled,
  readTimelineItems,
  readAllPrompts,
  fetchRemotePrompts,
  readDraft,
  replaceDraft,
  focus,
}: UseRecentPromptsOptions): RecentPromptsController {
  const [snapshot, setSnapshot] = useState<RecentPromptsSnapshot | null>(null);
  const [remotePrompts, setRemotePrompts] = useState<readonly RecentPrompt[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [canStarDraft, setCanStarDraft] = useState(false);

  const starred = useStarredPromptsStore((state) => state.starred);
  const preferredScope = useStarredPromptsStore((state) => state.preferredScope);
  const setPreferredScope = useStarredPromptsStore((state) => state.setPreferredScope);
  const starPrompt = useStarredPromptsStore((state) => state.starPrompt);
  const unstarPrompt = useStarredPromptsStore((state) => state.unstarPrompt);
  const markPromptUsed = useStarredPromptsStore((state) => state.markPromptUsed);

  const availableScopes = useMemo(
    () =>
      getAvailablePromptScopes({
        hasAgent,
        hasProject: Boolean(workspaceId || projectId),
      }),
    [hasAgent, projectId, workspaceId],
  );

  // Only expose scope switcher once cross-chat or multi-scope data sources are wired.
  const exposeScopes = Boolean(readAllPrompts || fetchRemotePrompts);
  const scope = useMemo(
    () => (exposeScopes ? resolveEffectivePromptScope(preferredScope, availableScopes) : "thread"),
    [availableScopes, exposeScopes, preferredScope],
  );

  const generationRef = useRef(0);
  const scopeRef = useRef<RecentPromptsScope>({ serverId, agentId });
  const workspaceIdRef = useRef(workspaceId);
  const projectIdRef = useRef(projectId);
  const enabledRef = useRef(enabled);
  const readTimelineRef = useRef(readTimelineItems);
  const readAllPromptsRef = useRef(readAllPrompts);
  const fetchRemotePromptsRef = useRef(fetchRemotePrompts);
  const readDraftRef = useRef(readDraft);
  const replaceDraftRef = useRef(replaceDraft);
  const focusRef = useRef(focus);

  scopeRef.current = { serverId, agentId };
  workspaceIdRef.current = workspaceId;
  projectIdRef.current = projectId;
  enabledRef.current = enabled;
  readTimelineRef.current = readTimelineItems;
  readAllPromptsRef.current = readAllPrompts;
  fetchRemotePromptsRef.current = fetchRemotePrompts;
  readDraftRef.current = readDraft;
  replaceDraftRef.current = replaceDraft;
  focusRef.current = focus;

  const loadRemote = useCallback((nextScope: PromptSearchScope, generation: number) => {
    const fetcher = fetchRemotePromptsRef.current;
    if (!fetcher) {
      setIsLoadingHistory(false);
      return;
    }
    setIsLoadingHistory(true);
    void (async () => {
      try {
        const prompts = await fetcher(nextScope);
        if (generationRef.current === generation) {
          setRemotePrompts(prompts);
        }
      } catch {
        // Keep locally collected prompts usable if host history fetch fails.
      } finally {
        if (generationRef.current === generation) {
          setIsLoadingHistory(false);
        }
      }
    })();
  }, []);

  const close = useCallback(() => {
    generationRef.current += 1;
    setSnapshot(null);
    setRemotePrompts([]);
    setIsLoadingHistory(false);
    setCanStarDraft(false);
  }, []);

  const open = useCallback(() => {
    if (!enabledRef.current) return;
    const currentScope = scopeRef.current;
    const generation = generationRef.current + 1;
    generationRef.current = generation;

    const currentThreadItems = hasAgent
      ? collectRecentPrompts(readTimelineRef.current(currentScope), undefined, {
          agentId: currentScope.agentId,
          workspaceId: workspaceIdRef.current,
          projectId: projectIdRef.current,
        })
      : [];
    const crossThreadItems = readAllPromptsRef.current ? readAllPromptsRef.current() : [];
    const mergedMap = new Map<string, RecentPrompt>();
    for (const item of [...currentThreadItems, ...crossThreadItems]) {
      if (!mergedMap.has(item.id)) {
        mergedMap.set(item.id, item);
      }
    }

    setRemotePrompts([]);
    setCanStarDraft(readDraftRef.current().trim().length > 0);
    setSnapshot({
      scope: currentScope,
      generation,
      items: Array.from(mergedMap.values()),
    });
    loadRemote(scope, generation);
  }, [hasAgent, loadRemote, scope]);

  const setOpen = useCallback(
    (openNext: boolean) => {
      if (openNext) open();
      else close();
    },
    [close, open],
  );

  const setScope = useCallback(
    (nextScope: PromptSearchScope) => {
      const resolved = resolveEffectivePromptScope(nextScope, availableScopes);
      setPreferredScope(resolved);
      if (snapshot !== null) {
        const generation = generationRef.current + 1;
        generationRef.current = generation;
        setSnapshot((prev) => (prev ? { ...prev, generation } : prev));
        loadRemote(resolved, generation);
      }
    },
    [availableScopes, loadRemote, setPreferredScope, snapshot],
  );

  const items = useMemo(() => {
    if (!snapshot) return EMPTY_ITEMS;
    return buildPromptSearchItems({
      query: "",
      scope,
      agentId: snapshot.scope.agentId,
      workspaceId,
      projectId,
      starred,
      localPrompts: snapshot.items,
      remotePrompts,
    });
  }, [projectId, remotePrompts, scope, snapshot, starred, workspaceId]);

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
      const prompt = items.find((item) => item.id === promptId);
      if (!prompt) return;
      if (prompt.starredId) {
        markPromptUsed(prompt.starredId);
      }
      replaceDraftRef.current(appendPromptToDraft(readDraftRef.current(), prompt.text));
      focusRef.current();
      close();
    },
    [close, items, markPromptUsed, snapshot],
  );

  const toggleStar = useCallback(
    (prompt: RecentPrompt) => {
      if (!snapshot) return;
      if (prompt.starredId) {
        unstarPrompt(prompt.starredId);
        return;
      }
      starPrompt(prompt.text, prompt.title);
    },
    [snapshot, starPrompt, unstarPrompt],
  );

  const starDraft = useCallback(() => {
    if (!snapshot || !enabledRef.current) return false;
    const created = starPrompt(readDraftRef.current());
    return created !== null;
  }, [snapshot, starPrompt]);

  // A host/agent switch retires the picker; the generation bump also rejects any
  // selection callback captured under the previous scope.
  useEffect(() => {
    generationRef.current += 1;
    setSnapshot(null);
    setRemotePrompts([]);
    setIsLoadingHistory(false);
    setCanStarDraft(false);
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
      items,
      canOpen: enabled,
      scope,
      availableScopes: exposeScopes ? availableScopes : EMPTY_SCOPES,
      isLoadingHistory,
      canStarDraft,
      setScope,
      toggleStar,
      starDraft,
      open,
      close,
      setOpen,
      selectPrompt,
    }),
    [
      availableScopes,
      canStarDraft,
      close,
      enabled,
      exposeScopes,
      isLoadingHistory,
      items,
      open,
      scope,
      selectPrompt,
      setOpen,
      setScope,
      snapshot,
      starDraft,
      toggleStar,
    ],
  );
}

const EMPTY_SCOPES: readonly PromptSearchScope[] = [];
