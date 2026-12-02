import type {
  GitToolsDiff,
  GitToolsOperation,
  GitToolsSnapshot,
  GitReplayState,
  GitToolsStashRecovery,
} from "@getpaseo/protocol/git-tools";
import { emptyCommitDraft, type CommitDraft } from "./commit-model";
import { createGitRequestLifetime } from "./request-lifetime";
import { gitToolsFailure } from "./failure";
import { sameCommitDraft } from "./drafts";
import { openGitLineSelection } from "./line-selection";
import { selectableLineIds } from "./diff-model";

export interface GitToolsPort {
  snapshot(): Promise<GitToolsSnapshot>;
  diff(path: string, side: "staged" | "working"): Promise<GitToolsDiff>;
  execute(
    operation: GitToolsOperation,
    guard: { expectedHead: string | null; expectedState: string },
  ): Promise<{
    snapshot: GitToolsSnapshot;
    outcome: "completed" | "conflicts";
    replay?: GitReplayState;
    stashRecovery?: GitToolsStashRecovery;
  }>;
  changed(): void;
}
export type GitToolsGuard = Pick<GitToolsSnapshot, "head" | "stateToken">;
export type GitToolsLoad =
  | "idle"
  | "unsupported"
  | "offline"
  | "loading"
  | "loaded"
  | "error"
  | "denied";
function inactiveLoad(supported: boolean, connected: boolean): GitToolsLoad {
  if (!supported) return "unsupported";
  if (!connected) return "offline";
  return "idle";
}
function completedNotice(outcome: "completed" | "conflicts", quiet: boolean) {
  if (outcome === "conflicts")
    return "Conflicts need your input. Resolve the files, stage them, then continue or abort.";
  return quiet ? null : "Operation completed.";
}
function canRefreshFailure(failure: ReturnType<typeof gitToolsFailure>) {
  return (
    !failure.denied &&
    !failure.deniedFile &&
    !failure.submoduleMetadataDenied &&
    !failure.settingsMetadataDenied
  );
}
function operationPath(operation: GitToolsOperation, selectedPath: string | null) {
  if ("path" in operation) return operation.path;
  if ("paths" in operation && operation.paths.length === 1) return operation.paths[0];
  return selectedPath;
}
export interface GitToolsState {
  load: GitToolsLoad;
  snapshot: GitToolsSnapshot | null;
  diff: GitToolsDiff | null;
  diffLoad: "idle" | "loading" | "loaded" | "error";
  diffNotice: string | null;
  selectedPath: string | null;
  deniedPath: string | null;
  side: "staged" | "working";
  draft: CommitDraft;
  draftReset: number;
  pending: boolean;
  notice: string | null;
  selectedLineIds: readonly string[];
  lineSelectionSupported: boolean;
  discardSupported: boolean;
  lineSelectionUnavailable: boolean;
}

/** View-scoped request/state owner. The injected port retains all host authority. */
export function openGitToolsModel(
  initialDraft = emptyCommitDraft,
  saveDraft: (draft: CommitDraft) => void = () => {},
  initialSelection?: { path: string | null; side: "working" | "staged" },
  readDraft?: () => CommitDraft,
  scopeKey = "",
) {
  let state: GitToolsState = {
    load: "idle",
    snapshot: null,
    diff: null,
    diffLoad: "idle",
    diffNotice: null,
    selectedPath: initialSelection?.path ?? null,
    deniedPath: null,
    side: initialSelection?.side ?? "working",
    draft: { ...initialDraft },
    draftReset: 0,
    pending: false,
    notice: null,
    selectedLineIds: [],
    lineSelectionSupported: false,
    discardSupported: false,
    lineSelectionUnavailable: false,
  };
  let port: GitToolsPort | null = null;
  let active = false;
  let reviewActive = true;
  let available = false;
  let closed = false;
  let authorityKey: string | undefined;
  let configured = false;
  let unsupportedLineToken: string | null = null;
  let draftRevision = 0;
  let operationRevision = 0;
  let remoteCleanupDraft: { scope: string; remote: string; ref: string; baseRef: string } | null =
    null;
  let remoteDeletionDraft: { scope: string; remote: string; ref: string } | null = null;
  let remoteTagDeletionDraft: { scope: string; remote: string; ref: string } | null = null;
  let remoteTagPolicyDraft: {
    scope: string;
    remote: string;
    ref: string;
    status: "protected" | "unprotected";
  } | null = null;
  let localPolicyDraft: {
    scope: string;
    ref: string;
    status: "unknown" | "protected" | "unprotected";
  } | null = null;
  let settingDrafts: {
    scope: string;
    values: Record<string, { value: string; remove: boolean }>;
  } | null = null;
  function shouldClearCommitDraft(
    operation: GitToolsOperation,
    submittedRevision: number,
    submittedDraft: CommitDraft,
  ) {
    return (
      operation.kind === "commit" &&
      submittedRevision === draftRevision &&
      sameCommitDraft(readDraft?.() ?? submittedDraft, submittedDraft)
    );
  }
  const reads = createGitRequestLifetime();
  const diffs = createGitRequestLifetime();
  let pendingSnapshot: { current: () => boolean; result: Promise<void> } | null = null;
  let pendingDiff: {
    current: () => boolean;
    path: string;
    side: "working" | "staged";
    result: Promise<void>;
  } | null = null;
  const listeners = new Set<() => void>();
  function deliverExecution(
    result: Awaited<ReturnType<GitToolsPort["execute"]>>,
    originPort: GitToolsPort,
    quiet: boolean,
    receiveReplay?: (replay: GitReplayState) => void,
    receiveStashRecovery?: (result: GitToolsStashRecovery) => void,
  ) {
    if (result.replay) receiveReplay?.(result.replay);
    if (result.stashRecovery) receiveStashRecovery?.(result.stashRecovery);
    publish({
      pending: false,
      ...(active && available && originPort === port
        ? { snapshot: result.snapshot, load: "loaded" as const }
        : {}),
      notice: result.replay ? null : completedNotice(result.outcome, quiet),
    });
  }
  const lineSelection = openGitLineSelection();
  lineSelection.subscribe(() => publish({ selectedLineIds: lineSelection.getState().selectedIds }));
  function publish(next: Partial<GitToolsState>) {
    if (closed) return;
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  }
  function pauseDiff() {
    diffs.pause();
    if (state.diffLoad === "loading") publish({ diffLoad: "idle" });
  }
  async function loadDiff(force = false) {
    if (!active || !reviewActive || !available || !port || !state.selectedPath || state.pending)
      return;
    if (!force && state.selectedPath === state.deniedPath) return;
    if (
      pendingDiff?.current() &&
      pendingDiff.path === state.selectedPath &&
      pendingDiff.side === state.side
    )
      return pendingDiff.result;
    const token = diffs.begin();
    const { selectedPath, side } = state;
    const request = { ...token, path: selectedPath, side, result: Promise.resolve() };
    pendingDiff = request;
    request.result = readDiff(token, port, selectedPath, side);
    return request.result;
  }
  async function readDiff(
    token: { current: () => boolean },
    originPort: GitToolsPort,
    selectedPath: string,
    side: "working" | "staged",
  ) {
    publish({ diff: null, diffLoad: "loading", diffNotice: null });
    try {
      const diff = await originPort.diff(selectedPath, side);
      if (token.current()) {
        lineSelection.bind(
          { scopeKey, path: diff.path, side: diff.side, diffToken: diff.diffToken },
          diff.diffToken === unsupportedLineToken ? [] : selectableLineIds(diff),
        );
        publish({
          diff,
          lineSelectionUnavailable: diff.diffToken === unsupportedLineToken,
          diffLoad: "loaded",
          deniedPath: state.deniedPath === diff.path ? null : state.deniedPath,
        });
      }
    } catch (error) {
      if (!token.current()) return;
      const failure = gitToolsFailure(error, true);
      if (failure.denied || failure.deniedFile) applyFailure(error, true, selectedPath);
      else publish({ diff: null, diffLoad: "error", diffNotice: failure.message });
    } finally {
      if (pendingDiff?.current === token.current) pendingDiff = null;
    }
  }
  async function refresh() {
    if (!active || !available || !port || state.pending) return;
    if (pendingSnapshot?.current()) return pendingSnapshot.result;
    const token = reads.begin();
    const request = { ...token, result: Promise.resolve() };
    pendingSnapshot = request;
    request.result = readSnapshot(token, port);
    return request.result;
  }
  async function readSnapshot(token: { current: () => boolean }, originPort: GitToolsPort) {
    publish({ load: "loading" });
    // Submit the selected file first: the host serializes Git reads with the
    // full snapshot. Snapshot delivery must not restart an already loading diff.
    void loadDiff();
    try {
      const snapshot = await originPort.snapshot();
      if (!token.current()) return;
      publish({ snapshot, load: "loaded" });
    } catch (error) {
      if (token.current()) applyFailure(error, true);
    } finally {
      if (pendingSnapshot?.current === token.current) pendingSnapshot = null;
    }
  }
  function refreshAfterExecution(revision: number) {
    if (!canRead()) return;
    void refresh().catch((error: unknown) => {
      if (canDeliver(revision) && canRead()) applyFailure(error, true);
    });
  }
  function applyFailure(
    error: unknown,
    read = false,
    path: string | null = state.selectedPath,
    operationKind?: GitToolsOperation["kind"],
  ) {
    const failure = gitToolsFailure(error, read, operationKind);
    if (failure.staleSelection || failure.lineUnsupported) lineSelection.bind(null);
    if (failure.lineUnsupported) {
      unsupportedLineToken = state.diff?.diffToken ?? null;
      publish({ lineSelectionUnavailable: true });
    }
    if (failure.denied) retireSource(failure.message);
    else if (failure.deniedFile) {
      if (path === state.selectedPath) lineSelection.bind(null);
      publish({
        pending: false,
        ...(path === state.selectedPath
          ? { diff: null, diffLoad: "error" as const, diffNotice: failure.message }
          : {}),
        deniedPath: path,
        notice: failure.message,
      });
    } else if (failure.submoduleMetadataDenied || failure.settingsMetadataDenied)
      publish({ pending: false, notice: failure.message });
    else publish({ load: "error", pending: false, notice: failure.message });
    return failure;
  }
  function retireSource(notice: string) {
    unsupportedLineToken = null;
    lineSelection.bind(null);
    operationRevision += 1;
    reads.pause();
    diffs.pause();
    if (active && available) reads.activate();
    publish({
      load: "denied",
      pending: false,
      snapshot: null,
      diff: null,
      selectedPath: null,
      deniedPath: null,
      diffLoad: "idle",
      diffNotice: null,
      lineSelectionUnavailable: false,
      notice,
    });
  }
  function retireAuthority() {
    unsupportedLineToken = null;
    lineSelection.bind(null);
    operationRevision += 1;
    reads.pause();
    diffs.pause();
    publish({
      snapshot: null,
      diff: null,
      selectedPath: null,
      deniedPath: null,
      diffLoad: "idle",
      diffNotice: null,
      pending: false,
      notice: null,
      load: "idle",
      lineSelectionUnavailable: false,
    });
  }
  function canExecute(snapshot: GitToolsGuard | null) {
    return active && available && !!port && !!snapshot && !state.pending && state.load === "loaded";
  }
  function supportsOperation(operation: GitToolsOperation) {
    if (operation.kind === "stageLines" || operation.kind === "unstageLines")
      return state.lineSelectionSupported;
    if (operation.kind === "discardLines" || operation.kind === "discardFile")
      return state.discardSupported;
    return true;
  }
  function canDeliver(revision: number) {
    return !closed && revision === operationRevision;
  }
  function canRead() {
    return active && available;
  }
  function adoptDraft() {
    const draft = readDraft?.();
    if (draft && !sameCommitDraft(draft, state.draft)) {
      draftRevision += 1;
      publish({ draft, draftReset: state.draftReset + 1 });
    }
  }
  function applyCapabilities(next: {
    lineSelectionSupported?: boolean;
    discardSupported?: boolean;
  }) {
    publish({
      lineSelectionSupported: next.lineSelectionSupported === true,
      discardSupported: next.discardSupported === true,
    });
    if (!next.lineSelectionSupported && (!next.discardSupported || state.side === "staged"))
      lineSelection.bind(null);
  }
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    configure(next: {
      active: boolean;
      connected: boolean;
      supported: boolean;
      port: GitToolsPort | null;
      reviewActive?: boolean;
      authorized?: boolean;
      authorityKey?: string;
      lineSelectionSupported?: boolean;
      discardSupported?: boolean;
    }) {
      const readable = next.connected && next.supported && !!next.port && next.authorized !== false;
      const changed = next.active !== active || readable !== available || next.port !== port;
      const authorityChanged =
        configured && (authorityKey !== next.authorityKey || next.port !== port);
      authorityKey = next.authorityKey;
      configured = true;
      const reviewChanged = (next.reviewActive ?? true) !== reviewActive;
      reviewActive = next.reviewActive ?? true;
      active = next.active;
      available = readable;
      port = next.port;
      applyCapabilities(next);
      if (authorityChanged) retireAuthority();
      if (next.authorized === false) {
        retireSource(
          "GIT_TOOLS_DENIED: Access to this repository is denied. Check the selected computer's project access.",
        );
        return;
      }
      if (!active || !available) {
        reads.pause();
        pauseDiff();
        publish({ load: inactiveLoad(next.supported, next.connected) });
      } else {
        adoptDraft();
        reads.activate();
        if (reviewActive) diffs.activate();
        else pauseDiff();
        if (changed || authorityChanged) void refresh();
        else if (reviewChanged && reviewActive) void loadDiff();
      }
    },
    refresh,
    retryDiff: () => loadDiff(true),
    canRefresh: () => active && available && !state.pending,
    toggleLine(id: string) {
      const selectable =
        state.lineSelectionSupported || (state.discardSupported && state.side === "working");
      if (
        !active ||
        !available ||
        !selectable ||
        state.lineSelectionUnavailable ||
        state.pending ||
        state.diffLoad !== "loaded"
      )
        return false;
      if (state.selectedLineIds.length >= 1000 && !state.selectedLineIds.includes(id)) {
        publish({ notice: "Select at most 1,000 changed lines per operation." });
        return false;
      }
      return lineSelection.toggle(id);
    },
    clearLineSelection: lineSelection.clear,
    selectFile(selectedPath: string | null, side: "staged" | "working") {
      if (selectedPath !== state.selectedPath || side !== state.side) {
        lineSelection.bind(null);
        unsupportedLineToken = null;
      }
      diffs.pause();
      if (active && reviewActive && available) diffs.activate();
      publish({ selectedPath, side, diff: null, diffLoad: "idle", diffNotice: null });
      void loadDiff(true);
    },
    editDraft(next: CommitDraft) {
      draftRevision += 1;
      saveDraft(next);
      publish({ draft: { ...next } });
    },
    readRemoteCleanupDraft(scope: string) {
      return !closed && remoteCleanupDraft?.scope === scope
        ? {
            remote: remoteCleanupDraft.remote,
            ref: remoteCleanupDraft.ref,
            baseRef: remoteCleanupDraft.baseRef,
          }
        : { remote: "", ref: "refs/heads/", baseRef: "refs/heads/main" };
    },
    readLocalPolicyDraft(scope: string) {
      return !closed && localPolicyDraft?.scope === scope
        ? { ref: localPolicyDraft.ref, status: localPolicyDraft.status }
        : { ref: "refs/heads/", status: "protected" as const };
    },
    readSettingDraft(scope: string, key: string) {
      const value = !closed && settingDrafts?.scope === scope ? settingDrafts.values[key] : null;
      return value ? { ...value } : null;
    },
    saveSettingDraft(scope: string, key: string, draft: { value: string; remove: boolean } | null) {
      if (closed) return;
      if (settingDrafts?.scope !== scope) settingDrafts = { scope, values: {} };
      if (draft) settingDrafts.values[key] = { ...draft };
      else delete settingDrafts.values[key];
      publish({});
    },
    saveLocalPolicyDraft(
      scope: string,
      draft: { ref: string; status: "unknown" | "protected" | "unprotected" },
    ) {
      if (!closed) localPolicyDraft = { scope, ...draft };
    },
    saveRemoteCleanupDraft(scope: string, draft: { remote: string; ref: string; baseRef: string }) {
      if (!closed)
        remoteCleanupDraft = {
          scope,
          remote: draft.remote,
          ref: draft.ref,
          baseRef: draft.baseRef,
        };
    },
    readRemoteDeletionDraft(scope: string) {
      return !closed && remoteDeletionDraft?.scope === scope
        ? { remote: remoteDeletionDraft.remote, ref: remoteDeletionDraft.ref }
        : { remote: "", ref: "refs/heads/" };
    },
    saveRemoteDeletionDraft(scope: string, draft: { remote: string; ref: string }) {
      if (!closed) remoteDeletionDraft = { scope, remote: draft.remote, ref: draft.ref };
    },
    readRemoteTagDeletionDraft(scope: string) {
      return !closed && remoteTagDeletionDraft?.scope === scope
        ? { remote: remoteTagDeletionDraft.remote, ref: remoteTagDeletionDraft.ref }
        : { remote: "", ref: "refs/tags/" };
    },
    saveRemoteTagDeletionDraft(scope: string, draft: { remote: string; ref: string }) {
      if (!closed) remoteTagDeletionDraft = { scope, remote: draft.remote, ref: draft.ref };
    },
    readRemoteTagPolicyDraft(scope: string) {
      return !closed && remoteTagPolicyDraft?.scope === scope
        ? {
            remote: remoteTagPolicyDraft.remote,
            ref: remoteTagPolicyDraft.ref,
            status: remoteTagPolicyDraft.status,
          }
        : { remote: "", ref: "refs/tags/", status: "protected" as const };
    },
    saveRemoteTagPolicyDraft(
      scope: string,
      draft: { remote: string; ref: string; status: "protected" | "unprotected" },
    ) {
      if (!closed)
        remoteTagPolicyDraft = {
          scope,
          remote: draft.remote,
          ref: draft.ref,
          status: draft.status,
        };
    },
    reportNotice(notice: string) {
      publish({ notice });
    },
    async execute(
      operation: GitToolsOperation,
      guardSnapshot: GitToolsGuard | null = state.snapshot,
      quiet = false,
      receiveReplay?: (replay: GitReplayState) => void,
      receiveStashRecovery?: (result: GitToolsStashRecovery) => void,
      receiveFailure?: (failure: ReturnType<typeof gitToolsFailure>) => void,
    ) {
      if (!canExecute(guardSnapshot) || !port || !guardSnapshot) return false;
      if (!supportsOperation(operation)) {
        publish({
          notice:
            "This computer's Amble does not support this Git operation. Update it and refresh.",
        });
        return false;
      }
      const originPort = port;
      guardSnapshot = { head: guardSnapshot.head, stateToken: guardSnapshot.stateToken };
      const revision = ++operationRevision;
      const submittedDraftRevision = draftRevision;
      const submittedDraft = { ...state.draft };
      reads.pause();
      diffs.pause();
      reads.activate();
      if (reviewActive) diffs.activate();
      publish({ pending: true, notice: null });
      try {
        const result = await originPort.execute(operation, {
          expectedHead: guardSnapshot.head,
          expectedState: guardSnapshot.stateToken,
        });
        // Refresh existing owners even if this view has been hidden; never invalidate another checkout.
        originPort.changed();
        if (!canDeliver(revision)) return false;
        deliverExecution(result, originPort, quiet, receiveReplay, receiveStashRecovery);
        if (shouldClearCommitDraft(operation, submittedDraftRevision, submittedDraft)) {
          saveDraft(emptyCommitDraft);
          publish({ draft: { ...emptyCommitDraft }, draftReset: state.draftReset + 1 });
        }
        // Acknowledged delivery settles the action; refresh owns a separate read lifetime.
        refreshAfterExecution(revision);
        return true;
      } catch (error) {
        if (canDeliver(revision)) {
          const path = operationPath(operation, state.selectedPath);
          const failure = applyFailure(error, false, path, operation.kind);
          if (canDeliver(revision)) receiveFailure?.(failure);
          if (canRead() && canRefreshFailure(failure)) void refresh();
        }
        return false;
      }
    },
    close() {
      closed = true;
      remoteDeletionDraft = null;
      remoteCleanupDraft = null;
      localPolicyDraft = null;
      settingDrafts = null;
      lineSelection.close();
      state = {
        ...state,
        snapshot: null,
        diff: null,
        selectedPath: null,
        deniedPath: null,
        selectedLineIds: [],
      };
      operationRevision += 1;
      reads.dispose();
      diffs.dispose();
      listeners.clear();
    },
  };
}
export type GitToolsModel = ReturnType<typeof openGitToolsModel>;
