import { REVIEW_PRESETS_OWNER_EMIT } from "@getpaseo/protocol/lyre-wire-names";
import {
  ReviewPresetSchema,
  ReviewPresetsDocumentSchema,
  ProjectReviewResultSchema,
  type ProjectReviewInput,
  type ProjectReviewResult,
  type ReviewPreset,
  type ReviewPresetsDocument,
  type ReviewPolicySource,
  type ReviewPreview,
  type ReviewCheckKind,
  type ReviewCheckReceipt,
} from "@getpaseo/protocol/project-review";
import type { DesignContextSelection } from "@/features/knowledge-and-memory/design-context";
export interface ProjectReviewClient {
  projectReview(input: {
    workspaceId: string;
    cwd: string;
    input: ProjectReviewInput;
  }): Promise<ProjectReviewResult>;
}
export const newReviewPreset = (id: string): ReviewPreset => ({
  id,
  version: 1,
  title: "Project review",
  instructions:
    "Review the change against the project decisions and verification checklist. Report concrete issues with evidence.",
  instructionFiles: [],
  documents: [],
  decisions: [],
  checks: [],
});
const empty = (): ReviewPresetsDocument => ({
  owner: REVIEW_PRESETS_OWNER_EMIT,
  version: 1,
  presets: [],
});
export function openReviewPresets(cwd: string, source: "worktree" | "base") {
  let state = {
    active: false,
    available: false,
    busy: false,
    loaded: false,
    editorVersion: 0,
    document: empty(),
    policy: null as ReviewPolicySource | null,
    selected: null as string | null,
    drafts: {} as Record<string, ReviewPreset>,
    dirty: false,
    preview: null as ReviewPreview | null,
    receipts: [] as ReviewCheckReceipt[],
    error: null as string | null,
    applied: false,
  };
  let client: ProjectReviewClient | null = null;
  let workspaceId: string | null = null;
  let draftOwner: unknown;
  let generation = 0;
  let serial = 0;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<typeof state>) => {
    state = { ...state, ...patch };
    listeners.forEach((fn) => fn());
  };
  const current = () => state.active && !!client && !!workspaceId;
  const request = async (input: ProjectReviewInput) => {
    if (!current() || !client || !workspaceId) throw new Error("PROJECT_REVIEW_UNAVAILABLE");
    return ProjectReviewResultSchema.parse(await client.projectReview({ cwd, workspaceId, input }));
  };
  async function run(input: ProjectReviewInput, apply: (result: ProjectReviewResult) => void) {
    if (!current() || state.busy) return;
    const owned = ++generation;
    publish({ busy: true, error: null, applied: false });
    try {
      const result = await request(input);
      if (owned === generation && current()) apply(result);
    } catch (error) {
      if (owned === generation && current())
        publish({
          error:
            error instanceof Error && /^PROJECT_REVIEW_[A-Z_]+$/.test(error.message)
              ? error.message
              : "PROJECT_REVIEW_UNAVAILABLE",
        });
    } finally {
      if (owned === generation) publish({ busy: false });
    }
  }
  const accept = (result: ProjectReviewResult) => {
    if (!result.document || !result.policy) throw new Error("PROJECT_REVIEW_UNAVAILABLE");
    const document = result.document;
    const selected = document.presets.some((preset) => preset.id === state.selected)
      ? state.selected
      : (document.presets[0]?.id ?? null);
    publish({
      document,
      policy: result.policy,
      loaded: true,
      selected,
      ...(state.dirty
        ? {}
        : {
            drafts: Object.fromEntries(document.presets.map((entry) => [entry.id, entry])),
            editorVersion: state.editorVersion + 1,
          }),
      preview: null,
    });
  };
  const selectedDraft = () => (state.selected ? state.drafts[state.selected] : undefined);
  return {
    getState: () => state,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    configure(next: {
      client: ProjectReviewClient | null;
      workspaceId: string | null;
      active: boolean;
      draftOwner?: unknown;
    }) {
      if (
        client === next.client &&
        workspaceId === next.workspaceId &&
        state.active === next.active &&
        draftOwner === next.draftOwner
      )
        return;
      const workspaceChanged = workspaceId !== next.workspaceId;
      const identity = client !== next.client || workspaceChanged;
      generation++;
      client = next.client;
      workspaceId = next.workspaceId;
      draftOwner = next.draftOwner;
      publish({
        active: next.active,
        available: !!client && !!workspaceId,
        busy: false,
        preview: null,
        applied: false,
        ...(identity
          ? {
              loaded: state.dirty && !workspaceChanged ? state.loaded : false,
              policy: state.dirty && !workspaceChanged ? state.policy : null,
              receipts: state.receipts.map((receipt) =>
                Object.assign({}, receipt, {
                  freshness: "unknown" as const,
                  status: receipt.status === "running" ? ("unknown" as const) : receipt.status,
                }),
              ),
            }
          : {}),
      });
    },
    load: () => {
      if (state.dirty) {
        publish({ error: "PROJECT_REVIEW_UNSAVED_EDITS" });
        return Promise.resolve();
      }
      return run({ action: "load", source }, accept);
    },
    discardAndReload() {
      if (state.busy) return Promise.resolve();
      publish({ dirty: false, drafts: {}, preview: null });
      return run({ action: "load", source }, accept);
    },
    select(id: string) {
      if (state.busy || !state.drafts[id]) return;
      publish({
        selected: id,
        preview: null,
        applied: false,
        editorVersion: state.editorVersion + 1,
      });
    },
    create() {
      if (
        source !== "worktree" ||
        !current() ||
        state.busy ||
        !state.loaded ||
        Object.keys(state.drafts).length >= 24
      )
        return;
      const id = `review-${Date.now()}-${++serial}`;
      const preset = newReviewPreset(id);
      publish({
        selected: id,
        drafts: { ...state.drafts, [id]: preset },
        dirty: true,
        preview: null,
        editorVersion: state.editorVersion + 1,
      });
    },
    edit(patch: Partial<ReviewPreset>) {
      const draft = selectedDraft();
      if (source !== "worktree" || state.busy || !draft) return;
      publish({
        drafts: {
          ...state.drafts,
          [draft.id]: { ...draft, ...patch, id: draft.id, version: draft.version },
        },
        dirty: true,
        preview: null,
        applied: false,
      });
    },
    remove() {
      if (source !== "worktree" || state.busy || !state.selected) return;
      const drafts = { ...state.drafts };
      delete drafts[state.selected];
      publish({
        drafts,
        selected: Object.keys(drafts)[0] ?? null,
        dirty: true,
        preview: null,
        editorVersion: state.editorVersion + 1,
      });
    },
    save() {
      if (source !== "worktree" || !state.loaded || !state.dirty) return Promise.resolve();
      const document = {
        ...empty(),
        presets: Object.values(state.drafts).map((draft) => {
          const previous = state.document.presets.find((entry) => entry.id === draft.id);
          return Object.assign({}, draft, {
            version:
              previous && JSON.stringify(previous) !== JSON.stringify(draft)
                ? previous.version + 1
                : draft.version,
          });
        }),
      };
      if (!ReviewPresetsDocumentSchema.safeParse(document).success) {
        publish({ error: "PROJECT_REVIEW_INVALID_INPUT" });
        return Promise.resolve();
      }
      return run(
        { action: "save", expectedRevision: state.policy?.revision ?? null, document },
        (result) => {
          if (!result.document || !result.policy) throw new Error("PROJECT_REVIEW_UNAVAILABLE");
          publish({ dirty: false });
          accept(result);
        },
      );
    },
    preview() {
      if (!state.selected || !state.policy?.revision || state.dirty) return Promise.resolve();
      return run(
        {
          action: "preview",
          source,
          presetId: state.selected,
          expectedRevision: state.policy.revision,
        },
        (result) => {
          if (!result.preview) throw new Error("PROJECT_REVIEW_UNAVAILABLE");
          publish({ preview: result.preview });
        },
      );
    },
    async use(onUse: (selection: DesignContextSelection) => Promise<void>) {
      const preview = state.preview;
      if (!preview || !state.policy?.revision || state.dirty) return;
      await run(
        {
          action: "preview",
          source,
          presetId: preview.presetId,
          expectedRevision: state.policy.revision,
        },
        (result) => {
          if (result.preview?.digest !== preview.digest)
            throw new Error("PROJECT_REVIEW_SOURCE_CHANGED");
        },
      );
      if (state.error || !current() || state.preview !== preview || state.busy) return;
      const owned = generation;
      publish({ busy: true });
      try {
        await onUse({ text: preview.text, files: [] });
        if (owned === generation && current()) publish({ applied: true });
      } catch {
        if (owned === generation && current()) publish({ error: "PROJECT_REVIEW_DRAFT_FAILED" });
      } finally {
        if (owned === generation) publish({ busy: false });
      }
    },
    start(kind: ReviewCheckKind) {
      const preview = state.preview;
      if (!preview || !state.policy?.revision || state.dirty) return Promise.resolve();
      return run(
        {
          action: "checkStart",
          source,
          presetId: preview.presetId,
          expectedRevision: state.policy.revision,
          previewDigest: preview.digest,
          kind,
        },
        (result) => {
          if (!result.receipt) throw new Error("PROJECT_REVIEW_UNAVAILABLE");
          publish({ receipts: [result.receipt, ...state.receipts].slice(0, 20) });
        },
      );
    },
    async refreshReceipt(runId: string) {
      const owned = generation + 1;
      await run({ action: "checkRead", runId }, (result) => {
        if (!result.receipt) throw new Error("PROJECT_REVIEW_UNAVAILABLE");
        publish({
          receipts: state.receipts.map((entry) =>
            entry.runId === runId ? result.receipt! : entry,
          ),
        });
      });
      if (owned !== generation || !current() || !state.error) return;
      publish({
        receipts: state.receipts.map((entry) =>
          entry.runId === runId
            ? Object.assign({}, entry, {
                freshness: "unknown" as const,
                status: entry.status === "running" ? ("unknown" as const) : entry.status,
              })
            : entry,
        ),
      });
    },
    close() {
      generation++;
      publish({ active: false, busy: false, preview: null });
    },
    validate: () => {
      const draft = selectedDraft();
      return !!draft && ReviewPresetSchema.safeParse(draft).success;
    },
  };
}
export type ReviewPresetsModel = ReturnType<typeof openReviewPresets>;
