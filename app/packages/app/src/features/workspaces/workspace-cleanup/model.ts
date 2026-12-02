import {
  WORKSPACE_CLEANUP_ERROR_CODES,
  WORKSPACE_CLEANUP_MAX_SELECTIONS,
  formatWorkspaceCleanupBytes,
  type WorkspaceCleanupCandidate,
  type WorkspaceCleanupRemoveResult,
  type WorkspaceCleanupScanPayload,
} from "@getpaseo/protocol/workspace-cleanup";
import type { WorkspaceCleanupAvailability, WorkspaceCleanupBridge } from "./contracts.js";

export type WorkspaceCleanupTierFilter = "all" | "ready" | "review" | "protected";
export type WorkspaceCleanupSortKey = "tier" | "size" | "activity" | "name" | "project";
export type WorkspaceCleanupSortDirection = "asc" | "desc";

export interface WorkspaceCleanupFilters {
  query: string;
  projectId: string | null;
  tier: WorkspaceCleanupTierFilter;
  idleOnly: boolean;
}

export interface WorkspaceCleanupSort {
  key: WorkspaceCleanupSortKey;
  direction: WorkspaceCleanupSortDirection;
}

export interface WorkspaceCleanupProgressState {
  done: number;
  total: number;
  currentWorkspaceId: string | null;
}

export interface WorkspaceCleanupState {
  phase: "idle" | "scanning" | "ready" | "failed";
  candidates: WorkspaceCleanupCandidate[];
  scannedAt: string | null;
  status: "scanning" | "partial" | "ready" | null;
  errors: WorkspaceCleanupScanPayload["errors"];
  truncated: boolean;
  error: string | null;
  filters: WorkspaceCleanupFilters;
  sort: WorkspaceCleanupSort;
  selected: string[];
  /** Selection rows dropped because they vanished or became protected. */
  droppedSelectionCount: number;
  selectionNotice: string | null;
  /** Correlates the displayed result with the removal that produced it. */
  operationId: string | null;
  /** A reconnect retired an in-flight removal; its result is not known here. */
  unknownRecovery: boolean;
  scanProgress: { scanned: number; total: number } | null;
  confirming: boolean;
  removing: boolean;
  removalStopping: boolean;
  progress: WorkspaceCleanupProgressState | null;
  results: WorkspaceCleanupRemoveResult[] | null;
  removeError: string | null;
  cancelled: boolean;
}

export interface OpenWorkspaceCleanupOptions {
  bridge: WorkspaceCleanupBridge | null;
  projectId?: string;
  availability?: WorkspaceCleanupAvailability;
  active?: boolean;
}

const TIER_RANK: Record<WorkspaceCleanupCandidate["tier"], number> = {
  ready: 0,
  review: 1,
  protected: 2,
};

const FIXED_ERROR = "Workspace cleanup could not be loaded. Try again.";
const DISCONNECTED_ERROR =
  "This computer is not connected. Reconnect it before reviewing or removing workspaces.";

export function isWorkspaceCleanupRowSelectable(
  candidate: Pick<WorkspaceCleanupCandidate, "tier" | "blockers">,
): boolean {
  return candidate.tier !== "protected" && candidate.blockers.length === 0;
}

export function workspaceCleanupSizeBytes(candidate: WorkspaceCleanupCandidate): number {
  if (candidate.size.status !== "measured" && candidate.size.status !== "at-least") return 0;
  return candidate.size.bytes ?? 0;
}

export function formatWorkspaceCleanupIdle(days: number | null): string {
  if (days === null) return "Activity unknown";
  if (days === 0) return "Active today";
  if (days === 1) return "1 day idle";
  return `${days} days idle`;
}

export function workspaceCleanupSelectionSummary(
  candidates: readonly WorkspaceCleanupCandidate[],
  selected: readonly string[],
): { count: number; bytes: number } {
  const byId = new Map(candidates.map((candidate) => [candidate.workspaceId, candidate]));
  let bytes = 0;
  let count = 0;
  for (const id of selected) {
    const candidate = byId.get(id);
    if (!candidate || !isWorkspaceCleanupRowSelectable(candidate)) continue;
    count += 1;
    bytes += workspaceCleanupSizeBytes(candidate);
  }
  return { count, bytes };
}

export function workspaceCleanupProjectOptions(
  candidates: readonly WorkspaceCleanupCandidate[],
): Array<{ id: string; name: string; count: number }> {
  const byId = new Map<string, { id: string; name: string; count: number }>();
  for (const candidate of candidates) {
    const existing = byId.get(candidate.projectId);
    if (existing) existing.count += 1;
    else
      byId.set(candidate.projectId, {
        id: candidate.projectId,
        name: candidate.projectName,
        count: 1,
      });
  }
  return [...byId.values()].sort(
    (left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id),
  );
}

export function selectWorkspaceCleanupRows(
  state: Pick<WorkspaceCleanupState, "candidates" | "filters" | "sort">,
): WorkspaceCleanupCandidate[] {
  const query = state.filters.query.trim().toLocaleLowerCase();
  const rows = state.candidates.filter((candidate) => {
    if (state.filters.projectId && candidate.projectId !== state.filters.projectId) return false;
    if (state.filters.tier !== "all" && candidate.tier !== state.filters.tier) return false;
    if (state.filters.idleOnly && !candidate.reasons.includes("inactive")) return false;
    if (!query) return true;
    return (
      candidate.workspaceName.toLocaleLowerCase().includes(query) ||
      candidate.projectName.toLocaleLowerCase().includes(query) ||
      (candidate.branch ?? "").toLocaleLowerCase().includes(query)
    );
  });

  const direction = state.sort.direction === "asc" ? 1 : -1;
  return rows.sort((left, right) => {
    let compared = 0;
    switch (state.sort.key) {
      case "tier":
        compared = TIER_RANK[left.tier] - TIER_RANK[right.tier];
        break;
      case "size":
        compared = workspaceCleanupSizeBytes(left) - workspaceCleanupSizeBytes(right);
        break;
      case "activity":
        compared =
          (left.lastActivityAt ? Date.parse(left.lastActivityAt) : 0) -
          (right.lastActivityAt ? Date.parse(right.lastActivityAt) : 0);
        break;
      case "name":
        compared = left.workspaceName.localeCompare(right.workspaceName);
        break;
      case "project":
        compared = left.projectName.localeCompare(right.projectName);
        break;
    }
    if (compared === 0) {
      compared =
        right.idleDays !== null && left.idleDays !== null ? right.idleDays - left.idleDays : 0;
    }
    if (compared === 0) {
      compared = left.workspaceName.localeCompare(right.workspaceName);
    }
    if (compared === 0) compared = left.workspaceId.localeCompare(right.workspaceId);
    return compared * direction;
  });
}

export class WorkspaceCleanupModel {
  private bridge: WorkspaceCleanupBridge | null;
  private projectId: string | undefined;
  private state: WorkspaceCleanupState;
  private readonly listeners = new Set<() => void>();
  private closed = false;
  private active = true;
  private availability: WorkspaceCleanupAvailability;
  private sequence = 0;
  private scanRequest: { id: string; controller: AbortController } | null = null;
  private removeRequest: { id: string; controller: AbortController } | null = null;
  private settledInRemoval = new Set<string>();

  constructor(options: OpenWorkspaceCleanupOptions) {
    this.bridge = options.bridge;
    this.projectId = options.projectId;
    this.active = options.active ?? true;
    this.availability = options.availability ?? "connected";
    this.state = {
      phase: "idle",
      candidates: [],
      scannedAt: null,
      status: null,
      errors: [],
      truncated: false,
      error: null,
      filters: {
        query: "",
        projectId: options.projectId ?? null,
        tier: "all",
        idleOnly: false,
      },
      sort: { key: "tier", direction: "asc" },
      selected: [],
      droppedSelectionCount: 0,
      selectionNotice: null,
      operationId: null,
      unknownRecovery: false,
      scanProgress: null,
      confirming: false,
      removing: false,
      removalStopping: false,
      progress: null,
      results: null,
      removeError: null,
      cancelled: false,
    };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = (): WorkspaceCleanupState => this.state;

  setActive(active: boolean): void {
    this.active = active;
    if (active && !this.closed && this.state.phase === "idle") void this.refresh();
  }

  /**
   * Rebinds to the current computer/project. Search, sort and readiness drafts
   * are retained; a cross-computer or cross-project selection is cleared.
   */
  setScope(scope: { bridge: WorkspaceCleanupBridge | null; projectId?: string }): void {
    if (this.bridge === scope.bridge && this.projectId === scope.projectId) return;
    const previousBridge = this.bridge;
    const wasRemoving = this.state.removing;
    if (wasRemoving) {
      // A reconnect during removal retires the old operation. Its effects may
      // already have completed, so the state is an explicit unknown recovery;
      // its late reply is fenced by clearing the request and advancing the
      // sequence before the new bridge is bound.
      const retired = this.removeRequest;
      if (retired) {
        const cancel = previousBridge?.cancel;
        if (cancel) void cancel(retired.id).catch(() => undefined);
        retired.controller.abort();
      }
      this.removeRequest = null;
      this.sequence += 1;
    }
    this.scanRequest?.controller.abort();
    this.scanRequest = null;
    this.sequence += 1;
    previousBridge?.dispose?.();
    this.bridge = scope.bridge;
    this.projectId = scope.projectId;
    this.state = {
      ...this.state,
      phase: "idle",
      candidates: [],
      scannedAt: null,
      status: null,
      errors: [],
      truncated: false,
      error: null,
      filters: { ...this.state.filters, projectId: scope.projectId ?? null },
      selected: [],
      confirming: false,
      removing: false,
      removalStopping: false,
      progress: null,
      results: null,
      removeError: wasRemoving
        ? "The connection changed during removal. The host may have archived some workspaces. Refresh to review the current state."
        : null,
      cancelled: false,
      scanProgress: null,
      selectionNotice: wasRemoving
        ? "The connection changed. The previous removal is unconfirmed; refresh to review. Selection cleared; search and sort were kept."
        : "Computer or project changed. Selection cleared; search and sort were kept.",
      operationId: null,
      unknownRecovery: wasRemoving,
    };
    for (const listener of this.listeners) listener();
    if (this.active) void this.refresh();
  }
  setAvailability(availability: WorkspaceCleanupAvailability): void {
    this.availability = availability;
    if (availability !== "connected" && this.state.phase === "scanning") {
      this.scanRequest?.controller.abort();
      this.scanRequest = null;
      this.publish({ phase: "failed", error: DISCONNECTED_ERROR, scanProgress: null });
    }
  }

  get isClosed(): boolean {
    return this.closed;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.sequence += 1;
    this.scanRequest?.controller.abort();
    const cancel = this.bridge?.cancel;
    if (this.scanRequest && cancel) {
      void cancel(this.scanRequest.id).catch(() => undefined);
    }
    // A removal already dispatched may have completed effects. Ask the host to
    // stop future effects, but never report it as failed or removed; the
    // operation's final reply is retained by the host for the next review.
    if (this.removeRequest && cancel) {
      void cancel(this.removeRequest.id).catch(() => undefined);
    }
    this.scanRequest = null;
    this.removeRequest = null;
    this.bridge?.dispose?.();
    this.listeners.clear();
  }

  setQuery(query: string): void {
    this.publish({ filters: { ...this.state.filters, query } });
  }

  setProjectFilter(projectId: string | null): void {
    if (this.state.filters.projectId === projectId) return;
    const filters = { ...this.state.filters, projectId };
    this.publish({
      filters,
      selected: this.retainSelectable(this.state.selected, filters),
      droppedSelectionCount: 0,
    });
  }

  setTierFilter(tier: WorkspaceCleanupTierFilter): void {
    if (this.state.filters.tier === tier) return;
    const filters = { ...this.state.filters, tier };
    this.publish({
      filters,
      selected: this.retainSelectable(this.state.selected, filters),
      droppedSelectionCount: 0,
    });
  }

  setIdleOnly(idleOnly: boolean): void {
    if (this.state.filters.idleOnly === idleOnly) return;
    const filters = { ...this.state.filters, idleOnly };
    this.publish({
      filters,
      selected: this.retainSelectable(this.state.selected, filters),
      droppedSelectionCount: 0,
    });
  }

  setSort(key: WorkspaceCleanupSortKey): void {
    const current = this.state.sort;
    this.publish({
      sort: {
        key,
        direction: current.key === key && current.direction === "asc" ? "desc" : "asc",
      },
    });
  }

  toggleSelection(workspaceId: string): void {
    const candidate = this.state.candidates.find((row) => row.workspaceId === workspaceId);
    if (!candidate || !isWorkspaceCleanupRowSelectable(candidate)) return;
    if (this.state.selected.includes(workspaceId)) {
      this.publish({ selected: this.state.selected.filter((id) => id !== workspaceId) });
      return;
    }
    if (this.state.selected.length >= WORKSPACE_CLEANUP_MAX_SELECTIONS) {
      this.publish({
        selectionNotice: `Up to ${WORKSPACE_CLEANUP_MAX_SELECTIONS} workspaces can be reviewed at once.`,
      });
      return;
    }
    this.publish({
      selected: [...this.state.selected, workspaceId],
      selectionNotice: null,
    });
  }

  selectAllVisible(): void {
    const rows = selectWorkspaceCleanupRows(this.state).filter(isWorkspaceCleanupRowSelectable);
    const selected = [...new Set([...this.state.selected, ...rows.map((row) => row.workspaceId)])];
    const capped = selected.slice(0, WORKSPACE_CLEANUP_MAX_SELECTIONS);
    this.publish({
      selected: capped,
      selectionNotice:
        selected.length > capped.length
          ? `Up to ${WORKSPACE_CLEANUP_MAX_SELECTIONS} workspaces can be reviewed at once.`
          : null,
    });
  }

  clearSelection(): void {
    this.publish({ selected: [], selectionNotice: null });
  }

  openConfirm(): void {
    if (this.state.removing || this.state.selected.length === 0) return;
    this.publish({ confirming: true, removeError: null, results: null });
  }

  cancelConfirm(): void {
    if (this.state.removing) return;
    this.publish({ confirming: false, removeError: null, results: null, cancelled: false });
  }

  backToList(): void {
    if (this.state.removing) return;
    this.publish({
      confirming: false,
      results: null,
      removeError: null,
      cancelled: false,
      unknownRecovery: false,
    });
  }

  async refresh(): Promise<void> {
    if (this.closed || !this.active || this.state.removing) return;
    if (this.availability !== "connected") {
      this.publish({ phase: "failed", error: DISCONNECTED_ERROR, scanProgress: null });
      return;
    }
    const bridge = this.bridge;
    if (!bridge) {
      this.publish({
        phase: "failed",
        error: "Workspace cleanup is not available on this computer.",
      });
      return;
    }
    this.scanRequest?.controller.abort();
    const id = `scan-${++this.sequence}`;
    const controller = new AbortController();
    this.scanRequest = { id, controller };
    this.publish({
      phase: "scanning",
      error: null,
      scanProgress: { scanned: 0, total: 0 },
      droppedSelectionCount: 0,
    });
    try {
      const payload = await bridge.scan(
        {
          requestId: id,
          ...(this.projectId ? { projectIds: [this.projectId] } : {}),
        },
        {
          signal: controller.signal,
          onProgress: (progress) => {
            if (!this.isCurrentScan(id) || !("scanned" in progress)) return;
            this.publish({
              scanProgress: { scanned: progress.scanned, total: progress.total },
            });
          },
        },
      );
      if (!this.isCurrentScan(id) || controller.signal.aborted) return;
      const selectableIds = new Set(
        payload.candidates.filter(isWorkspaceCleanupRowSelectable).map((row) => row.workspaceId),
      );
      const selected = this.state.selected.filter((workspaceId) => selectableIds.has(workspaceId));
      this.publish({
        phase: "ready",
        candidates: payload.candidates,
        scannedAt: payload.scannedAt,
        status: payload.status,
        errors: payload.errors,
        truncated: payload.truncated,
        error: payload.error ? payload.error.message : null,
        selected,
        droppedSelectionCount: this.state.selected.length - selected.length,
        selectionNotice:
          this.state.selected.length > selected.length
            ? "Some selected workspaces changed or became protected and were removed from the selection."
            : this.state.selectionNotice,
        results: null,
        removeError: this.state.unknownRecovery ? this.state.removeError : null,
        operationId: null,
        scanProgress: null,
      });
    } catch (error) {
      if (!this.isCurrentScan(id) || controller.signal.aborted) return;
      this.publish({
        phase: "failed",
        error: errorMessage(error),
        scanProgress: null,
      });
    } finally {
      if (this.scanRequest?.id === id) this.scanRequest = null;
    }
  }

  async confirmRemove(): Promise<void> {
    const bridge = this.bridge;
    if (this.closed || this.state.removing || !this.state.confirming || !bridge) return;
    const byId = new Map(this.state.candidates.map((row) => [row.workspaceId, row]));
    const reviewed = this.state.selected
      .map((workspaceId) => byId.get(workspaceId))
      .filter(
        (candidate): candidate is WorkspaceCleanupCandidate =>
          Boolean(candidate) && isWorkspaceCleanupRowSelectable(candidate!),
      );
    if (reviewed.length !== this.state.selected.length || reviewed.length === 0) {
      this.publish({
        confirming: false,
        phase: "ready",
        selected: reviewed.map((candidate) => candidate.workspaceId),
        removeError:
          "Some selected workspaces changed or became protected. Review the selection again.",
      });
      return;
    }

    const id = `remove-${++this.sequence}`;
    const controller = new AbortController();
    this.removeRequest = { id, controller };
    this.settledInRemoval = new Set();
    this.publish({
      removing: true,
      removalStopping: false,
      confirming: true,
      removeError: null,
      results: null,
      cancelled: false,
      operationId: id,
      unknownRecovery: false,
      progress: { done: 0, total: reviewed.length, currentWorkspaceId: null },
    });
    try {
      const payload = await bridge.remove(
        {
          requestId: id,
          confirm: true,
          selections: reviewed.map((candidate) => ({
            workspaceId: candidate.workspaceId,
            fingerprint: candidate.fingerprint,
          })),
        },
        {
          signal: controller.signal,
          onProgress: (progress) => {
            if (!this.isCurrentRemove(id) || !("phase" in progress)) return;
            if (progress.phase === "started") {
              this.publish({
                progress: {
                  done: this.settledInRemoval.size,
                  total: reviewed.length,
                  currentWorkspaceId: progress.workspaceId,
                },
              });
              return;
            }
            this.settledInRemoval.add(progress.workspaceId);
            this.publish({
              progress: {
                done: this.settledInRemoval.size,
                total: reviewed.length,
                currentWorkspaceId: null,
              },
            });
          },
        },
      );
      if (!this.isCurrentRemove(id) || controller.signal.aborted) return;
      this.publish({
        removing: false,
        removalStopping: false,
        confirming: false,
        results: payload.results,
        cancelled: payload.cancelled,
        progress: null,
        selected: [],
        removeError: removalErrorMessage(payload.summary),
      });
    } catch (error) {
      if (!this.isCurrentRemove(id) || controller.signal.aborted) return;
      this.publish({
        removing: false,
        removalStopping: false,
        removeError: errorMessage(error),
        progress: null,
      });
    } finally {
      if (this.removeRequest?.id === id) this.removeRequest = null;
    }
  }

  cancelRemoval(): void {
    if (!this.removeRequest || !this.state.removing) return;
    const request = this.removeRequest;
    if (!this.bridge?.cancel) {
      this.publish({
        removeError: "This host cannot stop a removal after it starts. Wait for the result.",
      });
      return;
    }
    this.publish({
      removalStopping: true,
      removeError: null,
      progress: this.state.progress ? { ...this.state.progress, currentWorkspaceId: null } : null,
    });
    void this.bridge
      .cancel(request.id)
      .then((cancelled) => {
        if (!this.isCurrentRemove(request.id)) return undefined;
        if (!cancelled) {
          this.publish({
            removalStopping: false,
            removeError:
              "The host did not stop the removal. Wait for the result before closing this panel.",
          });
        }
        return undefined;
      })
      .catch(() => {
        if (!this.isCurrentRemove(request.id)) return undefined;
        this.publish({
          removalStopping: false,
          removeError: "The stop request could not be delivered. Wait for the result.",
        });
        return undefined;
      });
  }

  /** Unknown results require a fresh scan and a new review before any retry. */
  refreshAfterUnknown(): void {
    if (this.state.removing) return;
    this.publish({
      results: null,
      removeError: null,
      confirming: false,
      selected: [],
      operationId: null,
      unknownRecovery: false,
    });
    void this.refresh();
  }

  retryFailed(): void {
    if (!this.state.results || this.state.removing) return;
    const byId = new Map(this.state.candidates.map((row) => [row.workspaceId, row]));
    const failed = this.state.results
      .filter((result) => result.status === "failed")
      .map((result) => byId.get(result.workspaceId))
      .filter(
        (candidate): candidate is WorkspaceCleanupCandidate =>
          Boolean(candidate) && isWorkspaceCleanupRowSelectable(candidate!),
      );
    if (failed.length === 0) {
      this.publish({ removeError: "No failed workspace can be retried. Refresh the list." });
      return;
    }
    this.publish({
      results: null,
      removeError: null,
      confirming: true,
      selected: failed.map((candidate) => candidate.workspaceId),
    });
  }

  private retainSelectable(
    selected: readonly string[],
    filters: WorkspaceCleanupFilters,
  ): string[] {
    const visible = new Set(
      selectWorkspaceCleanupRows({ ...this.state, filters }).map((row) => row.workspaceId),
    );
    const byId = new Map(this.state.candidates.map((row) => [row.workspaceId, row]));
    return selected.filter((workspaceId) => {
      const candidate = byId.get(workspaceId);
      return (
        Boolean(candidate) &&
        isWorkspaceCleanupRowSelectable(candidate!) &&
        visible.has(workspaceId)
      );
    });
  }

  private isCurrentScan(id: string): boolean {
    return !this.closed && this.scanRequest?.id === id;
  }

  private isCurrentRemove(id: string): boolean {
    return !this.closed && this.removeRequest?.id === id;
  }

  private publish(patch: Partial<WorkspaceCleanupState>): void {
    if (this.closed) return;
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
}

function removalErrorMessage(summary: {
  removed: number;
  failed: number;
  unknown: number;
}): string | null {
  if (summary.unknown > 0) {
    return `The host could not confirm ${summary.unknown} workspaces. Refresh before retrying those.`;
  }
  if (summary.failed > 0) {
    return `${summary.removed} removed. ${summary.failed} kept for review.`;
  }
  return null;
}
function errorMessage(error: unknown): string {
  if (error && typeof error === "object" && "message" in error) {
    const message = String((error as { message?: unknown }).message ?? "").trim();
    if (message && message.length <= 300) return message;
  }
  return FIXED_ERROR;
}

export function workspaceCleanupRemoveSummary(results: readonly WorkspaceCleanupRemoveResult[]): {
  removed: number;
  failed: number;
  unknown: number;
  reclaimedDirectories: number;
} {
  let removed = 0;
  let failed = 0;
  let unknown = 0;
  let reclaimedDirectories = 0;
  for (const result of results) {
    if (result.status === "removed") {
      removed += 1;
      if (result.diskReclaimed) reclaimedDirectories += 1;
    } else if (result.status === "unknown") {
      unknown += 1;
    } else {
      failed += 1;
    }
  }
  return { removed, failed, unknown, reclaimedDirectories };
}

export function workspaceCleanupBytesLabel(candidate: WorkspaceCleanupCandidate): string {
  const suffix = candidate.size.status === "at-least" ? "+" : "";
  if (candidate.size.status === "measured" || candidate.size.status === "at-least") {
    return `${formatWorkspaceCleanupBytes(candidate.size.bytes)}${suffix}`;
  }
  return "Size unavailable";
}

export function workspaceCleanupErrorLabel(code: string | null): string {
  switch (code) {
    case WORKSPACE_CLEANUP_ERROR_CODES.PROTECTED:
      return "Protected";
    case WORKSPACE_CLEANUP_ERROR_CODES.STALE:
      return "Changed after review";
    case WORKSPACE_CLEANUP_ERROR_CODES.WORKSPACE_UNAVAILABLE:
      return "No longer available";
    case WORKSPACE_CLEANUP_ERROR_CODES.ARCHIVE_REFUSED:
    case WORKSPACE_CLEANUP_ERROR_CODES.ARCHIVE_FAILED:
      return "Archive refused";
    case WORKSPACE_CLEANUP_ERROR_CODES.CANCELLED:
      return "Cancelled";
    case WORKSPACE_CLEANUP_ERROR_CODES.DENIED:
      return "Access changed";
    case WORKSPACE_CLEANUP_ERROR_CODES.RESULT_UNKNOWN:
      return "Result unconfirmed";
    default:
      return "Not removed";
  }
}
