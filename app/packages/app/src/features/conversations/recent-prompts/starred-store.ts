import { create } from "zustand";

export type PromptSearchScope = "thread" | "project" | "all";

export const MAX_PROMPT_TITLE_LENGTH = 120;
const STARRED_STORAGE_KEY = "amble.prompt-search.starred.v1";
const SCOPE_STORAGE_KEY = "amble.prompt-search.scope.v1";

export interface StarredPrompt {
  id: string;
  text: string;
  title: string | null;
  createdAt: number;
  lastUsedAt: number | null;
}

interface StarredPromptsState {
  starred: StarredPrompt[];
  preferredScope: PromptSearchScope;
  starPrompt: (text: string, title?: string | null) => StarredPrompt | null;
  unstarPrompt: (id: string) => void;
  unstarByText: (text: string) => void;
  toggleStar: (text: string, title?: string | null) => boolean;
  setPromptTitle: (id: string, title: string | null) => void;
  markPromptUsed: (id: string) => void;
  setPreferredScope: (scope: PromptSearchScope) => void;
}

function getStorage(): Pick<Storage, "getItem" | "setItem"> | null {
  try {
    if (typeof localStorage !== "undefined") return localStorage;
  } catch {
    // Private mode or restricted test environment.
  }
  return null;
}

function loadStarred(): StarredPrompt[] {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(STARRED_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StarredPrompt =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as StarredPrompt).id === "string" &&
        typeof (item as StarredPrompt).text === "string" &&
        typeof (item as StarredPrompt).createdAt === "number",
    );
  } catch {
    return [];
  }
}

function persistStarred(starred: StarredPrompt[]): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(STARRED_STORAGE_KEY, JSON.stringify(starred));
  } catch {
    // Ignore storage quota errors.
  }
}

function loadPreferredScope(): PromptSearchScope {
  const storage = getStorage();
  if (!storage) return "all";
  try {
    const raw = storage.getItem(SCOPE_STORAGE_KEY);
    if (raw === "thread" || raw === "project" || raw === "all") return raw;
  } catch {
    // Ignore.
  }
  return "all";
}

function persistPreferredScope(scope: PromptSearchScope): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(SCOPE_STORAGE_KEY, scope);
  } catch {
    // Ignore.
  }
}

function normalizeTitle(title: string | null | undefined): string | null {
  if (!title) return null;
  const trimmed = title.trim().slice(0, MAX_PROMPT_TITLE_LENGTH);
  return trimmed.length > 0 ? trimmed : null;
}

function createStarId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `star_${crypto.randomUUID()}`;
  }
  return `star_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function sortStarredPrompts(starred: readonly StarredPrompt[]): StarredPrompt[] {
  return [...starred].sort(
    (left, right) =>
      (right.lastUsedAt ?? right.createdAt) - (left.lastUsedAt ?? left.createdAt) ||
      right.createdAt - left.createdAt,
  );
}

export const useStarredPromptsStore = create<StarredPromptsState>((set, get) => ({
  starred: loadStarred(),
  preferredScope: loadPreferredScope(),

  starPrompt: (text, title) => {
    if (text.trim().length === 0) return null;
    const existing = get().starred.find((entry) => entry.text === text);
    if (existing) return existing;
    const created: StarredPrompt = {
      id: createStarId(),
      text,
      title: normalizeTitle(title),
      createdAt: Date.now(),
      lastUsedAt: null,
    };
    const next = sortStarredPrompts([created, ...get().starred]);
    persistStarred(next);
    set({ starred: next });
    return created;
  },

  unstarPrompt: (id) => {
    const next = get().starred.filter((entry) => entry.id !== id);
    if (next.length === get().starred.length) return;
    persistStarred(next);
    set({ starred: next });
  },

  unstarByText: (text) => {
    const next = get().starred.filter((entry) => entry.text !== text);
    if (next.length === get().starred.length) return;
    persistStarred(next);
    set({ starred: next });
  },

  toggleStar: (text, title) => {
    const existing = get().starred.find((entry) => entry.text === text);
    if (existing) {
      get().unstarPrompt(existing.id);
      return false;
    }
    return get().starPrompt(text, title) !== null;
  },

  setPromptTitle: (id, title) => {
    const normalized = normalizeTitle(title);
    const next: StarredPrompt[] = [];
    for (const entry of get().starred) {
      next.push(entry.id === id ? { ...entry, title: normalized } : entry);
    }
    persistStarred(next);
    set({ starred: next });
  },

  markPromptUsed: (id) => {
    const now = Date.now();
    const updated: StarredPrompt[] = [];
    for (const entry of get().starred) {
      updated.push(entry.id === id ? { ...entry, lastUsedAt: now } : entry);
    }
    const next = sortStarredPrompts(updated);
    persistStarred(next);
    set({ starred: next });
  },

  setPreferredScope: (scope) => {
    persistPreferredScope(scope);
    set({ preferredScope: scope });
  },
}));

export function resetStarredPromptsStoreForTest(): void {
  const storage = getStorage();
  if (storage) {
    try {
      localStorage.removeItem(STARRED_STORAGE_KEY);
      localStorage.removeItem(SCOPE_STORAGE_KEY);
    } catch {
      // Ignore.
    }
  }
  useStarredPromptsStore.setState({ starred: [], preferredScope: "all" });
}
