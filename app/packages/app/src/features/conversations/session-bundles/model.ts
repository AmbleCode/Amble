import {
  parseSessionBundle,
  serializeSessionBundle,
  SessionBundleError,
  type SessionBundle,
} from "./format";
import {
  listBundleConversations,
  readSessionBundle,
  type BundleConversation,
  type SessionBundleClient,
} from "./read";
import { generateSessionHandoff, type HandoffSummaryProgress } from "./summary";
import type { PortableKnowledge } from "./knowledge-format";
import {
  openSessionLinkForm,
  type SessionLinkDependencies,
  type SessionLinkState,
} from "./link-model";

export interface BundleFormState {
  mode: "export" | "import";
  exportKind: "summary" | "transcript" | "link";
  link: SessionLinkState;
  summaryProgress: HandoffSummaryProgress | null;
  conversations: BundleConversation[];
  nextConversationCursor: string | null;
  /** View-only filter for the conversation list; it never changes the selection. */
  conversationQuery: string;
  agentId: string | null;
  includeDiff: boolean;
  bundle: SessionBundle | null;
  selected: number[];
  entryRows: { id: string; index: number; kind: string }[];
  raw: string;
  preview: string | null;
  imported: boolean;
  /** True while any host read or clipboard write is in flight; disables conflicting input. */
  busy: boolean;
  /** The directory loads independently of a selection; switching mode never drops a page. */
  directory: "idle" | "loading" | "loaded";
  pending: "read" | "copy" | null;
  error: string | null;
  /** Which operation failed, so recovery retries that operation and nothing else. */
  errorSource: "directory" | "read" | "summary" | "copy" | "import" | null;
  copied: boolean;
}

export function openSessionBundleForm(
  client: SessionBundleClient | null,
  workspaceId: string,
  copy: (raw: string) => Promise<void>,
  sharing: SessionLinkDependencies | null = null,
) {
  let sharingDependencies = sharing;
  let link = openSessionLinkForm(sharing);
  let state: BundleFormState = {
    mode: "export",
    exportKind: "summary",
    link: link.getState(),
    summaryProgress: null,
    conversations: [],
    nextConversationCursor: null,
    conversationQuery: "",
    agentId: null,
    includeDiff: false,
    bundle: null,
    selected: [],
    entryRows: [],
    raw: "",
    preview: null,
    imported: false,
    busy: false,
    directory: "idle",
    pending: null,
    error: null,
    errorSource: null,
    copied: false,
  };
  let alive = true;
  let revision = 0;
  let directoryRevision = 0;
  let summaryController: AbortController | null = null;
  // A failed Refresh retries the refresh; a failed Load more retries that page.
  let failedDirectoryAppend = false;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<BundleFormState>) => {
    if (!alive) return;
    const next = { ...state, ...patch };
    state = {
      ...next,
      busy: next.directory === "loading" || next.pending !== null || next.link.pending !== null,
    };
    listeners.forEach((listener) => listener());
  };
  let unsubscribeLink = link.subscribe(() => publish({ link: link.getState() }));
  const failure = (error: unknown) =>
    error instanceof SessionBundleError
      ? `${error.code}: ${error.message}`
      : "SESSION_BUNDLE_READ_FAILED: Could not complete this action. Check the computer connection and try again.";
  const invalidate = () => {
    link.setPreview(null, null);
    revision++;
    summaryController?.abort();
    summaryController = null;
    const directoryError = state.errorSource === "directory";
    publish({
      bundle: null,
      selected: [],
      entryRows: [],
      preview: null,
      error: directoryError ? state.error : null,
      errorSource: directoryError ? "directory" : null,
      imported: false,
      copied: false,
      pending: null,
      summaryProgress: null,
    });
  };
  const updateSelection = (selected: number[]) => {
    if (!state.bundle) return;
    const bundle = {
      ...state.bundle,
      transcript: selected.map((index) => state.bundle!.transcript[index]),
      selection: {
        ...state.bundle.selection,
        partial:
          state.bundle.selection.partial || selected.length !== state.bundle.transcript.length,
      },
      verification: state.bundle.verification.filter((evidence) => {
        try {
          return selected.includes(JSON.parse(evidence).transcriptIndex);
        } catch {
          return false;
        }
      }),
    };
    const preview = serializeSessionBundle(bundle);
    publish({ selected, preview, copied: false });
    link.setPreview(
      state.exportKind === "link" ? state.agentId : null,
      state.exportKind === "link" ? preview : null,
    );
  };
  const loadDirectory = async (append: boolean) => {
    if (state.busy || !alive) return;
    const cursor = append ? (state.nextConversationCursor ?? undefined) : undefined;
    if (append && !cursor) return;
    const generation = ++directoryRevision;
    const loaded = state.directory === "loaded";
    publish({ directory: "loading", error: null, errorSource: null });
    try {
      if (!client) throw new SessionBundleError("SESSION_BUNDLE_READ_FAILED");
      const page = await listBundleConversations(client, workspaceId, cursor);
      if (generation !== directoryRevision || !alive) return;
      const merged = append ? [...state.conversations, ...page.conversations] : page.conversations;
      publish({
        conversations: [...new Map(merged.map((entry) => [entry.id, entry])).values()],
        nextConversationCursor: page.nextCursor,
        directory: "loaded",
      });
    } catch (error) {
      if (generation !== directoryRevision) return;
      failedDirectoryAppend = append;
      publish({
        directory: loaded ? "loaded" : "idle",
        error: failure(error),
        errorSource: "directory",
      });
    }
  };
  const prepareExport = async () => {
    if (state.busy || !alive || state.mode !== "export") return;
    const generation = ++revision;
    const { agentId, includeDiff, exportKind } = state;
    const controller = new AbortController();
    summaryController = controller;
    publish({
      pending: "read",
      summaryProgress: null,
      error: null,
      errorSource: null,
      preview: null,
      copied: false,
    });
    try {
      if (!client || !agentId) throw new SessionBundleError("SESSION_BUNDLE_READ_FAILED");
      const bundle =
        exportKind === "summary"
          ? await generateSessionHandoff(
              client,
              workspaceId,
              agentId,
              includeDiff,
              controller.signal,
              (summaryProgress) => {
                if (generation === revision && alive) publish({ summaryProgress });
              },
            )
          : await readSessionBundle(
              client,
              workspaceId,
              agentId,
              exportKind === "link" ? false : includeDiff,
              exportKind === "link",
            );
      if (generation !== revision || !alive) return;
      publish({
        bundle,
        entryRows: bundle.transcript.map((entry, index) => ({
          id: `${generation}-${index}`,
          index,
          kind: entry.kind,
        })),
        pending: null,
      });
      updateSelection(bundle.transcript.map((_, index) => index));
    } catch (error) {
      if (generation === revision)
        publish({
          pending: null,
          error: failure(
            exportKind === "summary" && !(error instanceof SessionBundleError)
              ? new SessionBundleError("SESSION_BUNDLE_SUMMARY_FAILED")
              : error,
          ),
          errorSource: exportKind === "summary" ? "summary" : "read",
        });
    } finally {
      if (summaryController === controller) summaryController = null;
    }
  };
  const exportPreview = async () => {
    if (state.mode !== "export" || !state.preview || state.busy) return;
    const generation = ++revision;
    const preview = state.preview;
    publish({ pending: "copy", error: null, errorSource: null, copied: false });
    try {
      await copy(preview);
      if (generation === revision) publish({ pending: null, copied: true });
    } catch {
      if (generation === revision)
        publish({
          pending: null,
          error: "SESSION_BUNDLE_COPY_FAILED: Could not copy the bundle. Try again.",
          errorSource: "copy",
        });
    }
  };
  return {
    get link() {
      return link;
    },
    /** Account/connection changes retire hosted state without touching local drafts or reads. */
    updateSharing(dependencies: SessionLinkDependencies | null) {
      if (dependencies === sharingDependencies) return;
      unsubscribeLink();
      link.close();
      sharingDependencies = dependencies;
      link = openSessionLinkForm(dependencies);
      if (state.exportKind === "link") link.setPreview(state.agentId, state.preview);
      unsubscribeLink = link.subscribe(() => publish({ link: link.getState() }));
      publish({ link: link.getState() });
    },
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Mount (or StrictMode effect replay) re-enables a model that an earlier cleanup closed. */
    activate: () => {
      alive = true;
      link.activate();
    },
    close: () => {
      alive = false;
      link.close();
      revision++;
      directoryRevision++;
      summaryController?.abort();
      summaryController = null;
      listeners.clear();
      // Cancelled requests must not leave a reactivated model busy forever.
      const directory = state.directory === "loading" ? "idle" : state.directory;
      state = { ...state, directory, pending: null, busy: false, link: link.getState() };
    },
    setMode: (mode: BundleFormState["mode"]) => {
      invalidate();
      publish({ mode });
    },
    setExportKind: (exportKind: BundleFormState["exportKind"]) => {
      if (exportKind === "link" && !link.available) return;
      invalidate();
      publish({ exportKind });
    },
    setAgent: (agentId: string) => {
      invalidate();
      publish({ agentId });
    },
    /** Filtering the visible list is a draft; it does not invalidate the chosen conversation. */
    setConversationQuery: (conversationQuery: string) => {
      publish({ conversationQuery });
    },
    setIncludeDiff: (includeDiff: boolean) => {
      invalidate();
      publish({ includeDiff });
    },
    setRaw: (raw: string) => {
      invalidate();
      publish({ raw });
    },
    loadConversations: () => loadDirectory(false),
    loadMoreConversations: () => loadDirectory(true),
    prepareExport,
    setAllEntries(include: boolean) {
      if (state.busy || !state.bundle || state.exportKind === "summary") return;
      updateSelection(include ? state.bundle.transcript.map((_, index) => index) : []);
    },
    toggleEntry(index: number) {
      if (
        state.busy ||
        !state.bundle ||
        state.exportKind === "summary" ||
        index < 0 ||
        index >= state.bundle.transcript.length
      )
        return;
      updateSelection(
        state.selected.includes(index)
          ? state.selected.filter((value) => value !== index)
          : [...state.selected, index].sort((a, b) => a - b),
      );
    },
    setPortableKnowledge(knowledge: PortableKnowledge | null) {
      if (
        !alive ||
        state.busy ||
        state.mode !== "export" ||
        !state.bundle ||
        state.exportKind === "link"
      )
        return;
      const {
        version: _version,
        knowledge: _previousKnowledge,
        ...withoutKnowledge
      } = state.bundle.version === 2 ? state.bundle : { ...state.bundle, knowledge: undefined };
      const bundle: SessionBundle = knowledge
        ? { ...withoutKnowledge, version: 2, knowledge }
        : { ...withoutKnowledge, version: 1 };
      publish({ bundle });
      updateSelection(state.selected);
    },
    previewImport() {
      try {
        const bundle = parseSessionBundle(state.raw);
        publish({
          bundle,
          preview: serializeSessionBundle(bundle),
          imported: false,
          error: null,
          errorSource: null,
        });
      } catch (error) {
        publish({
          bundle: null,
          preview: null,
          error: failure(error),
          errorSource: "import",
          imported: false,
        });
      }
    },
    /** Return from a validated preview to the retained pasted draft. */
    editImport() {
      if (state.mode !== "import" || state.imported) return;
      invalidate();
    },
    importReference() {
      if (state.mode === "import" && state.preview) publish({ imported: true, raw: "" });
    },
    exportPreview,
    /** Re-run only the operation that failed. */
    retry() {
      if (state.errorSource === "directory") return loadDirectory(failedDirectoryAppend);
      if (state.errorSource === "read" || state.errorSource === "summary") return prepareExport();
      if (state.errorSource === "copy") return exportPreview();
      return undefined;
    },
  };
}
export type SessionBundleForm = ReturnType<typeof openSessionBundleForm>;
