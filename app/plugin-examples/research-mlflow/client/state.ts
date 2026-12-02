export interface PanelDraft {
  origin: string;
  experimentId: string;
  experimentName: string;
  selected: Record<string, string[]>;
}
const empty: PanelDraft = { origin: "", experimentId: "", experimentName: "", selected: {} };

/** Owned by this plugin's client entry lifetime. No credentials or tracking responses. */
export function createPanelState() {
  const values = new Map<string, PanelDraft>();
  const listeners = new Set<() => void>();
  return {
    get: (key: string) => values.get(key) ?? empty,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update(key: string, patch: Partial<PanelDraft>) {
      values.set(key, { ...(values.get(key) ?? empty), ...patch });
      for (const listener of listeners) listener();
    },
    clear() {
      values.clear();
      listeners.clear();
    },
  };
}
export type PanelState = ReturnType<typeof createPanelState>;
