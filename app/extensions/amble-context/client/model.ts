import type { z } from "zod";
import type { Excerpt, Shelf, Provider, resultSchema } from "../shared/actions";

export interface ContextPort {
  list(): Promise<Shelf>;
  preview(url: string): Promise<z.infer<typeof resultSchema>>;
  save(id: string): Promise<Shelf>;
  remove(id: string): Promise<Shelf>;
  discard(id: string): Promise<null>;
}
export interface ContextState {
  tab: "saved" | "read";
  link: string;
  search: string;
  provider: Provider | "all";
  selectedId: string | null;
  review: Excerpt | null;
  shelf: Shelf | null;
  loadedAt: string | null;
  loading: boolean;
  busy: "read" | "save" | "remove" | null;
  error: string | null;
  notice: string | null;
}

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  // Only extension-owned diagnostics may be echoed. Transport/provider exceptions stay private.
  const known = /CONTEXT_[A-Z_]+: [^\r\n]+/.exec(message);
  return (
    known?.[0] ??
    "CONTEXT_UNAVAILABLE: This computer could not complete the request. Check its connection and try again."
  );
}

export function createContextModel() {
  let state: ContextState = {
    tab: "saved",
    link: "",
    search: "",
    provider: "all",
    selectedId: null,
    review: null,
    shelf: null,
    loadedAt: null,
    loading: false,
    busy: null,
    error: null,
    notice: null,
  };
  const listeners = new Set<() => void>();
  const ports = new Map<symbol, ContextPort>();
  let port: ContextPort | null = null;
  let generation = 0;
  let loadGeneration = 0;
  const publish = (patch: Partial<ContextState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const discard = (review: Excerpt | null, target = port) => {
    if (review && target) void target.discard(review.id).catch(() => {});
  };
  async function refresh() {
    if (!port) return;
    const target = port;
    const token = ++loadGeneration;
    publish({ loading: true, error: null });
    try {
      const shelf = await target.list();
      if (token === loadGeneration && target === port)
        publish({ shelf, loadedAt: new Date().toISOString(), loading: false });
    } catch (error) {
      if (token === loadGeneration && target === port)
        publish({ loading: false, error: safeError(error) });
    }
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    connect(next: ContextPort) {
      const connection = Symbol();
      ports.set(connection, next);
      if (!port) {
        port = next;
        void refresh();
      }
      return () => {
        if (!ports.delete(connection)) return;
        if (port === next && ![...ports.values()].includes(next)) {
          port = ports.values().next().value ?? null;
          generation++;
          loadGeneration++;
          publish({ loading: false, busy: null });
          if (port) void refresh();
        }
      };
    },
    refresh,
    tab(tab: ContextState["tab"]) {
      publish({ tab, notice: null });
    },
    search(search: string) {
      publish({ search });
    },
    provider(provider: ContextState["provider"]) {
      publish({ provider });
    },
    select(selectedId: string | null) {
      publish({ selectedId, notice: null });
    },
    link(link: string) {
      if (state.link === link) return;
      generation++;
      discard(state.review);
      publish({ link, review: null, busy: null, error: null, notice: null });
    },
    readAgain(excerpt: Excerpt) {
      generation++;
      discard(state.review);
      publish({
        link: excerpt.document.url,
        tab: "read",
        review: null,
        error: null,
        busy: null,
        notice: "Choose Read link to fetch a new excerpt. The saved copy is retained.",
      });
    },
    cancel() {
      generation++;
      publish({
        busy: null,
        notice:
          "Read dismissed. This computer may finish its bounded request; the result will not replace your view.",
      });
    },
    async read() {
      if (!port || state.busy || !state.link.trim()) return;
      const target = port;
      const token = ++generation;
      const link = state.link.trim();
      discard(state.review);
      publish({ busy: "read", error: null, notice: null, review: null });
      try {
        const result = await target.preview(link);
        if (token !== generation || target !== port) {
          if (result.status === "resolved") discard(result.review, target);
          return;
        }
        if (result.status === "resolved") publish({ busy: null, review: result.review });
        else publish({ busy: null, error: `${result.message} (${result.code})` });
      } catch (error) {
        if (token === generation && target === port)
          publish({ busy: null, error: safeError(error) });
      }
    },
    async save() {
      if (!port || state.busy || !state.review) return;
      const target = port;
      const review = state.review;
      const token = ++generation;
      publish({ busy: "save", error: null, notice: null });
      try {
        const shelf = await target.save(review.id);
        if (token === generation && target === port) {
          loadGeneration++;
          publish({
            loading: false,
            loadedAt: new Date().toISOString(),
            shelf,
            review: null,
            selectedId: review.id,
            tab: "saved",
            busy: null,
            notice: "Saved to this workspace. Attach it from the composer's Saved context menu.",
          });
        }
      } catch (error) {
        if (token === generation && target === port)
          publish({ busy: null, error: safeError(error) });
      }
    },
    async remove(id: string) {
      if (!port || state.busy) return;
      const target = port;
      const token = ++generation;
      publish({ busy: "remove", error: null });
      try {
        const shelf = await target.remove(id);
        if (token === generation && target === port) {
          loadGeneration++;
          publish({
            loading: false,
            loadedAt: new Date().toISOString(),
            shelf,
            selectedId: state.selectedId === id ? null : state.selectedId,
            busy: null,
            notice: "Saved excerpt deleted. Conversations that already include it keep their copy.",
          });
        }
      } catch (error) {
        if (token === generation && target === port)
          publish({ busy: null, error: safeError(error) });
      }
    },
    discard() {
      generation++;
      discard(state.review);
      publish({ review: null, busy: null, notice: null, error: null });
    },
    notice(notice: string) {
      publish({ notice });
    },
    dispose() {
      port = null;
      ports.clear();
      generation++;
      loadGeneration++;
      publish({
        shelf: null,
        review: null,
        loadedAt: null,
        selectedId: null,
        loading: false,
        busy: null,
      });
      listeners.clear();
    },
  };
}
export type ContextModel = ReturnType<typeof createContextModel>;
const models = new Map<string, ContextModel>();
export function retainedModel(hostId: string, workspaceId: string): ContextModel {
  const key = JSON.stringify([hostId, workspaceId]);
  let model = models.get(key);
  if (!model) {
    model = createContextModel();
    models.set(key, model);
  }
  return model;
}
export function clearModels() {
  for (const model of models.values()) model.dispose();
  models.clear();
}
