import {
  buildDesignContextSelection,
  validateDesignDraft,
  type DesignContextSelection,
  type DesignReference,
  type DesignReferenceDraft,
  type DesignReferenceIssue,
  type DesignReferenceKind,
} from "./reference";
import type { DesignContextRepository } from "./repository";

export interface DesignContextState {
  status: "loading" | "ready" | "loadFailed";
  references: readonly DesignReference[];
  selected: readonly string[];
  draft: DesignReferenceDraft | null;
  issue: DesignReferenceIssue | null;
  pending: boolean;
  failure: "saveFailed" | null;
}
export interface DesignContextModel {
  subscribe(listener: () => void): () => void;
  getState(): DesignContextState;
  activate(): void;
  close(): void;
  retry(): void;
  start(kind: DesignReferenceKind): void;
  edit(id: string): void;
  change(field: "title" | "value", value: string): void;
  approve(value: boolean): void;
  cancel(): void;
  toggle(id: string): void;
  save(): Promise<void>;
  remove(id: string): Promise<void>;
  selection(): DesignContextSelection;
}

export function openDesignContext(input: {
  scope: string;
  repository: DesignContextRepository;
  createId?: () => string;
}): DesignContextModel {
  let state: DesignContextState = {
    status: "loading",
    references: [],
    selected: [],
    draft: null,
    issue: null,
    pending: false,
    failure: null,
  };
  const listeners = new Set<() => void>();
  let active = false;
  let generation = 0;
  let loaded = false;
  let sequence = 0;
  const publish = (patch: Partial<DesignContextState>) => {
    if (!active) return;
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const load = async () => {
    const request = ++generation;
    publish({ status: "loading" });
    try {
      const references = await input.repository.load(input.scope);
      if (!active || request !== generation) return;
      loaded = true;
      publish({ status: "ready", references });
    } catch {
      if (request === generation) publish({ status: "loadFailed" });
    }
  };
  const write = async (
    references: readonly DesignReference[],
    after: Partial<DesignContextState>,
  ) => {
    if (!active || state.status !== "ready" || state.pending) return;
    const request = generation;
    publish({ pending: true, failure: null });
    try {
      await input.repository.save(input.scope, references);
      if (request === generation) publish({ references, pending: false, ...after });
    } catch {
      if (request === generation) publish({ pending: false, failure: "saveFailed" });
    }
  };
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getState: () => state,
    activate: () => {
      active = true;
      if (!loaded) void load();
      else if (state.pending) publish({ pending: false });
    },
    close: () => {
      active = false;
      generation++;
    },
    retry: () => {
      if (active && state.status === "loadFailed") void load();
    },
    start: (kind) => {
      if (state.status !== "ready" || state.pending) return;
      publish({
        draft: { id: null, kind, title: "", value: "", approved: false },
        issue: null,
        failure: null,
      });
    },
    edit: (id) => {
      if (state.pending) return;
      const reference = state.references.find((entry) => entry.id === id);
      if (reference) publish({ draft: { ...reference }, issue: null, failure: null });
    },
    change: (field, value) => {
      if (!state.draft || state.pending) return;
      publish({ draft: { ...state.draft, [field]: value, approved: false }, issue: null });
    },
    approve: (approved) => {
      if (state.draft && !state.pending)
        publish({ draft: { ...state.draft, approved }, issue: null });
    },
    cancel: () => {
      if (!state.pending) publish({ draft: null, issue: null, failure: null });
    },
    toggle: (id) => {
      if (!state.references.some((reference) => reference.id === id)) return;
      publish({
        selected: state.selected.includes(id)
          ? state.selected.filter((value) => value !== id)
          : [...state.selected, id],
      });
    },
    async save() {
      const draft = state.draft;
      if (!draft || state.pending || state.status !== "ready") return;
      const issue = validateDesignDraft(draft);
      if (issue) {
        publish({ issue });
        return;
      }
      if (!draft.id && state.references.length >= 40) {
        publish({ issue: "limitReached" });
        return;
      }
      const reference: DesignReference = {
        id: draft.id ?? input.createId?.() ?? `design-${Date.now()}-${++sequence}`,
        kind: draft.kind,
        title: draft.title.trim(),
        value: draft.value.trim(),
        approved: true,
      };
      const references = draft.id
        ? state.references.map((value) => (value.id === draft.id ? reference : value))
        : [...state.references, reference];
      await write(references, { draft: null, issue: null });
    },
    async remove(id) {
      if (!state.references.some((reference) => reference.id === id)) return;
      await write(
        state.references.filter((reference) => reference.id !== id),
        {
          selected: state.selected.filter((value) => value !== id),
          draft: state.draft?.id === id ? null : state.draft,
        },
      );
    },
    selection: () =>
      state.status === "ready" && !state.pending
        ? buildDesignContextSelection(
            state.references.filter((reference) => state.selected.includes(reference.id)),
          )
        : { text: "", files: [] },
  };
}
