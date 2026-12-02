/** Selection contains host-issued identifiers, never patch text or local line numbers. */
export interface GitLineSelectionSource {
  scopeKey: string;
  path: string;
  side: "working" | "staged";
  diffToken: string;
}
export interface GitLineSelectionState {
  source: GitLineSelectionSource | null;
  selectedIds: readonly string[];
}
function sourceKey(source: GitLineSelectionSource) {
  return JSON.stringify([source.scopeKey, source.path, source.side, source.diffToken]);
}

export function openGitLineSelection(maximum = 1000) {
  let source: GitLineSelectionSource | null = null;
  let order: string[] = [];
  const selected = new Set<string>();
  const listeners = new Set<() => void>();
  let state: GitLineSelectionState = { source: null, selectedIds: [] };
  let closed = false;
  function publish() {
    state = {
      source: source ? { ...source } : null,
      selectedIds: order.filter((id) => selected.has(id)),
    };
    for (const listener of listeners) listener();
  }
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      if (closed) return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    bind(next: GitLineSelectionSource | null, hostIds: readonly string[] = []) {
      if (closed) return;
      if (!next || !source || sourceKey(next) !== sourceKey(source)) selected.clear();
      source = next ? { ...next } : null;
      order = next ? [...new Set(hostIds)] : [];
      const allowed = new Set(order);
      for (const id of selected) if (!allowed.has(id)) selected.delete(id);
      publish();
    },
    toggle(id: string) {
      if (closed || !source || !order.includes(id)) return false;
      if (selected.has(id)) selected.delete(id);
      else {
        if (selected.size >= maximum) return false;
        selected.add(id);
      }
      publish();
      return true;
    },
    clear() {
      if (closed) return;
      selected.clear();
      publish();
    },
    close() {
      source = null;
      order = [];
      selected.clear();
      publish();
      listeners.clear();
      closed = true;
    },
  };
}
export type GitLineSelection = ReturnType<typeof openGitLineSelection>;
