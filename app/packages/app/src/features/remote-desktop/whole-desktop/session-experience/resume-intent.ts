/**
 * The last whole-desktop screen a person opened on each computer, kept for a few minutes so the
 * chooser can offer "Resume" without making them pick again.
 *
 * This is only a pointer to a screen. It holds no consent, lease, grant or media: a resume opens
 * the viewer through the same path as picking the screen, so consent, view/control grants and the
 * control lease are checked afresh. It lives in memory only, like `native-session-store`: an app
 * restart forgets it, and nothing about it is written to disk.
 */
export interface ResumeIntent {
  serverId: string;
  /** Screen id as advertised by the host; resolved against fresh availability before opening. */
  screenId: string;
  rememberedAt: number;
}

/** Phone and desktop apps keep a retained session store, so they offer resume a little longer. */
export const NATIVE_RESUME_WINDOW_MS = 5 * 60_000;
/** A browser tab has no retained session owner; keep the window short. */
export const WEB_RESUME_WINDOW_MS = 2 * 60_000;
/** Bound on remembered computers. The oldest entry is dropped first. */
export const MAX_RESUME_INTENTS = 16;

export interface ResumeIntents {
  remember(serverId: string, screenId: string): void;
  /** The live intent, or null when none was remembered or its window has passed. */
  read(serverId: string): ResumeIntent | null;
  forget(serverId: string): void;
  /** Milliseconds until the intent lapses, or 0 when there is none. */
  remainingMs(serverId: string): number;
  subscribe(listener: () => void): () => void;
}

export function createResumeIntents(options: {
  windowMs: number;
  now?: () => number;
}): ResumeIntents {
  const now = options.now ?? Date.now;
  const entries = new Map<string, ResumeIntent>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  const live = (serverId: string): ResumeIntent | null => {
    const entry = entries.get(serverId);
    if (!entry) return null;
    if (now() - entry.rememberedAt >= options.windowMs) {
      entries.delete(serverId);
      return null;
    }
    return entry;
  };
  return {
    remember(serverId, screenId) {
      if (!serverId.trim() || !screenId.trim() || screenId.length > 200) return;
      entries.delete(serverId);
      entries.set(serverId, { serverId, screenId, rememberedAt: now() });
      while (entries.size > MAX_RESUME_INTENTS) {
        const oldest = entries.keys().next().value;
        if (oldest === undefined) break;
        entries.delete(oldest);
      }
      notify();
    },
    read: live,
    forget(serverId) {
      if (entries.delete(serverId)) notify();
    },
    remainingMs(serverId) {
      const entry = live(serverId);
      return entry ? Math.max(0, options.windowMs - (now() - entry.rememberedAt)) : 0;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
