import type { FastlaneActionId } from "@getpaseo/protocol/store-submission";

export interface ToolRunGuard {
  pending(): FastlaneActionId[];
  isRunning(id: FastlaneActionId): boolean;
  mark(id: FastlaneActionId, unresolved: boolean, running?: boolean): void;
  subscribe(listener: () => void): () => void;
}

/** App-session recovery markers only: no credentials, option values or process output. */
export function createToolRecoveryStore() {
  const scopes = new Map<string, Map<FastlaneActionId, boolean>>();
  const listeners = new Map<string, Set<() => void>>();
  return {
    scope(serverId: string, cwd: string): ToolRunGuard {
      const key = JSON.stringify([serverId, cwd]);
      return {
        pending: () => [...(scopes.get(key)?.keys() ?? [])],
        isRunning: (id) => scopes.get(key)?.get(id) === true,
        mark(id, unresolved, running = false) {
          const ids = scopes.get(key) ?? new Map<FastlaneActionId, boolean>();
          if (unresolved) ids.set(id, running);
          else ids.delete(id);
          if (ids.size) scopes.set(key, ids);
          else scopes.delete(key);
          listeners.get(key)?.forEach((listener) => listener());
        },
        subscribe(listener) {
          const scoped = listeners.get(key) ?? new Set<() => void>();
          scoped.add(listener);
          listeners.set(key, scoped);
          return () => {
            scoped.delete(listener);
            if (!scoped.size) listeners.delete(key);
          };
        },
      };
    },
    clear() {
      scopes.clear();
      listeners.forEach((scoped) => scoped.forEach((listener) => listener()));
    },
  };
}

export const releaseToolsRecovery = createToolRecoveryStore();
