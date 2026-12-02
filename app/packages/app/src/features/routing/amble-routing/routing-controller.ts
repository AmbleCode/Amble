import { applyOrder, isSameOrder, isReturnToTop, moveEntry } from "./routing-model";
import {
  AmbleRoutingError,
  type AmbleRoutingClient,
  type AmbleRoutingEntry,
  type AmbleRoutingErrorKind,
  type AmbleRoutingListSnapshot,
  type RoutingListDiagnostic,
  readListDiagnostic,
  type AmbleRoutingHealth,
  type AmbleRoutingUsageEntry,
} from "./types";

export type RoutingLoadState =
  | { phase: "loading" }
  | { phase: "error"; kind: AmbleRoutingErrorKind; code?: string; message?: string }
  | { phase: "loaded" };

export type RoutingSaveError = "failed" | "denied" | "offline" | "conflict" | "unknown" | "consent";

export interface RoutingControllerState {
  load: RoutingLoadState;
  entries: AmbleRoutingEntry[];
  returnToTopWhenReset: boolean;
  /** Services the owner allowed to receive this chat's history on a switch. */
  allowedServices: string[];
  /** Last list the host confirmed; carries the host's view of each entry's connection. */
  snapshot: AmbleRoutingListSnapshot | null;
  usage: AmbleRoutingUsageEntry[];
  /** The entry a new request would use now, from the last usage read. */
  activeEntryId: string | undefined;
  /** False when the last usage read failed; the last known usage stays shown. */
  usageStale: boolean;
  /** Latest host health snapshot; undefined for hosts that do not send one. */
  health: AmbleRoutingHealth | undefined;
  /** Client clock when `health` arrived, for staleness. */
  healthReceivedAtMs: number | undefined;
  /** True once any usage read succeeded. */
  usageRead: boolean;
  saving: boolean;
  saveError: RoutingSaveError | null;
  /** The host's diagnostic code for the last failed save. */
  saveCode: string | null;
  /** Set when the host quarantined a damaged list file and started empty. */
  diagnostic: RoutingListDiagnostic | null;
}

export interface RoutingController {
  subscribe(listener: () => void): () => void;
  getState(): RoutingControllerState;
  load(): Promise<void>;
  refreshUsage(): Promise<void>;
  /**
   * `allowService` records the owner's acceptance of the history-transfer disclosure for this
   * entry's service; it is written to `allowedServices` once the host reports that service id.
   */
  addEntry(entry: Omit<AmbleRoutingEntry, "id">, options?: { allowService?: boolean }): boolean;
  removeEntry(id: string): void;
  setEnabled(id: string, enabled: boolean): void;
  /** Saves the permission mode new chats start in on this entry; null restores the provider default. */
  setDefaultMode(id: string, modeId: string | null): void;
  /** Saves the owner's opt-in to run a chat on a mode-less provider's own default approvals. */
  setAcceptProviderDefaultMode(id: string, accept: boolean): void;
  move(id: string, delta: -1 | 1): void;
  reorder(orderedIds: string[]): void;
  setReturnToTop(value: boolean): void;
  dismissSaveError(): void;
  /** Ignores every response that arrives afterwards (host or selection changed). */
  close(): void;
}

const INITIAL: RoutingControllerState = {
  load: { phase: "loading" },
  entries: [],
  returnToTopWhenReset: true,
  allowedServices: [],
  snapshot: null,
  usage: [],
  activeEntryId: undefined,
  usageStale: false,
  health: undefined,
  healthReceivedAtMs: undefined,
  usageRead: false,
  saving: false,
  saveError: null,
  saveCode: null,
  diagnostic: null,
};

/**
 * Drops consent for services no listed entry uses any more, so re-adding one asks again. When
 * the host has not yet described every listed entry the set is left alone.
 */
export function pruneAllowedServices(
  entries: AmbleRoutingEntry[],
  connections: AmbleRoutingListSnapshot["connections"],
  allowed: string[],
): string[] {
  if (allowed.length === 0) return allowed;
  const services = new Set<string>();
  for (const entry of entries) {
    const service = connections?.find((item) => item.entryId === entry.id)?.service;
    if (!service) return allowed;
    services.add(service);
  }
  return allowed.filter((service) => services.has(service));
}

function toSaveError(error: unknown): RoutingSaveError {
  if (error instanceof AmbleRoutingError) {
    if (
      error.kind === "denied" ||
      error.kind === "offline" ||
      error.kind === "conflict" ||
      error.kind === "unknown"
    ) {
      return error.kind;
    }
  }
  return "failed";
}

function toLoadError(error: unknown): {
  kind: AmbleRoutingErrorKind;
  code?: string;
  message?: string;
} {
  if (!(error instanceof AmbleRoutingError)) return { kind: "failed" };
  return { kind: error.kind, code: error.code, message: error.message };
}

function toErrorCode(error: unknown): string | null {
  return error instanceof AmbleRoutingError ? (error.code ?? null) : null;
}

/**
 * Plain model for the routing list (docs/forms.md): edits apply locally at once, then one save is
 * in flight at a time. Edits made while a save runs coalesce into a single follow-up save, so a
 * burst of reorders can never submit twice or out of order. A failed save restores the last list
 * the host confirmed; nothing local is kept that the host did not accept.
 */
export function createRoutingController(options: {
  client: AmbleRoutingClient;
  createId?: () => string;
}): RoutingController {
  const { client } = options;
  let counter = 0;
  const createId = options.createId ?? (() => `entry-${Date.now().toString(36)}-${counter++}`);
  const listeners = new Set<() => void>();
  let state: RoutingControllerState = INITIAL;
  let confirmed: AmbleRoutingListSnapshot | null = null;
  let closed = false;
  let dirty = false;
  let running = false;
  let loadToken = 0;
  let consentSave = false;
  let lastLoadError: unknown;
  const pendingAllow = new Set<string>();

  const isClosed = () => closed;

  function publish(patch: Partial<RoutingControllerState>) {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  }

  function adopt(snapshot: AmbleRoutingListSnapshot) {
    confirmed = snapshot;
    publish({
      load: { phase: "loaded" },
      entries: snapshot.entries,
      returnToTopWhenReset: isReturnToTop(snapshot.returnToTopWhenReset),
      allowedServices: snapshot.allowedServices ?? [],
      diagnostic: readListDiagnostic(snapshot),
      snapshot,
    });
  }

  /** Moves consent the owner just gave onto the service id the host reports for the new entry. */
  function allowReportedServices(saved: AmbleRoutingListSnapshot): boolean {
    let changed = false;
    const allowed = new Set(state.allowedServices);
    for (const entryId of pendingAllow) {
      if (!saved.entries.some((entry) => entry.id === entryId)) {
        pendingAllow.delete(entryId);
        continue;
      }
      const service = saved.connections?.find((item) => item.entryId === entryId)?.service;
      if (!service) continue;
      pendingAllow.delete(entryId);
      if (!allowed.has(service)) {
        allowed.add(service);
        changed = true;
      }
    }
    if (changed) publish({ allowedServices: [...allowed] });
    return changed;
  }

  async function refreshUsage() {
    if (closed) return;
    try {
      const { entries: usage, activeEntryId, health } = await client.getUsage();
      if (!closed) {
        publish({
          usage,
          activeEntryId,
          usageStale: false,
          usageRead: true,
          health,
          healthReceivedAtMs: health ? Date.now() : undefined,
        });
      }
    } catch {
      if (!closed) publish({ usageStale: true });
    }
  }

  /** `quiet` refreshes without the loading state or clearing a save error (conflict recovery). */
  async function load(quiet = false): Promise<boolean> {
    const token = ++loadToken;
    if (!quiet) publish({ load: { phase: "loading" }, saveError: null, saveCode: null });
    try {
      const snapshot = await client.getList();
      if (closed || token !== loadToken) return false;
      adopt(snapshot);
      void refreshUsage();
      return true;
    } catch (error) {
      if (closed || token !== loadToken) return false;
      lastLoadError = error;
      if (!quiet) publish({ load: { phase: "error", ...toLoadError(error) } });
      return false;
    }
  }

  /** Restores the host-confirmed list and, when the outcome is uncertain, reloads it. */
  async function recoverFromSaveFailure(error: unknown) {
    const snapshot = confirmed;
    if (!snapshot) return;
    // A failed follow-up that only writes consent leaves the entry itself saved.
    const kind = consentSave ? "consent" : toSaveError(error);
    consentSave = false;
    publish({
      saveError: kind,
      saveCode: toErrorCode(error),
      entries: snapshot.entries,
      returnToTopWhenReset: isReturnToTop(snapshot.returnToTopWhenReset),
      allowedServices: snapshot.allowedServices ?? [],
    });
    // A conflict means the stored list moved on, and an unknown outcome means the host may have
    // saved: fetch the list so the next edit builds on what the host actually has.
    if (kind !== "conflict" && kind !== "unknown") return;
    const reloaded = await load(true);
    // Never claim a reload that did not happen: fall back to the load error with Retry.
    if (!reloaded && !closed) {
      publish({
        load: { phase: "error", ...toLoadError(lastLoadError ?? error) },
        saveError: null,
      });
    }
  }

  async function flush() {
    if (running) return;
    running = true;
    try {
      while (dirty && !isClosed() && confirmed) {
        dirty = false;
        publish({ saving: true });
        try {
          const allowedServices = pruneAllowedServices(
            state.entries,
            confirmed.connections,
            state.allowedServices,
          );
          const saved = await client.saveList(
            {
              entries: state.entries,
              returnToTopWhenReset: state.returnToTopWhenReset,
              ...(allowedServices.length > 0 || (confirmed.allowedServices?.length ?? 0) > 0
                ? { allowedServices }
                : {}),
            },
            confirmed.revision,
          );
          if (closed) return;
          confirmed = saved;
          // Newer local edits keep their place; only host-owned fields are taken meanwhile.
          if (dirty) publish({ snapshot: saved });
          else {
            adopt(saved);
            publish({ saveError: null });
          }
          // Consent for a just-added service can only name it once the host has reported its id.
          consentSave = allowReportedServices(saved);
          if (consentSave) dirty = true;
          void refreshUsage();
        } catch (error) {
          if (closed) return;
          dirty = false;
          await recoverFromSaveFailure(error);
        }
      }
    } finally {
      running = false;
      if (!closed) publish({ saving: false });
    }
  }

  function edit(patch: Partial<Pick<RoutingControllerState, "entries" | "returnToTopWhenReset">>) {
    if (closed || state.load.phase !== "loaded") return;
    dirty = true;
    publish({ ...patch, saveError: null, saveCode: null });
    void flush();
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getState: () => state,
    load: async () => {
      await load();
    },
    refreshUsage,
    addEntry(entry, addOptions) {
      if (state.load.phase !== "loaded") return false;
      const duplicate = state.entries.some(
        (item) =>
          item.providerId === entry.providerId &&
          (item.modelId ?? null) === (entry.modelId ?? null),
      );
      if (duplicate) return false;
      const id = createId();
      if (addOptions?.allowService) pendingAllow.add(id);
      edit({ entries: [...state.entries, { ...entry, id }] });
      return true;
    },
    removeEntry(id) {
      edit({ entries: state.entries.filter((entry) => entry.id !== id) });
    },
    setEnabled(id, enabled) {
      edit({
        entries: state.entries.map((entry) => (entry.id === id ? { ...entry, enabled } : entry)),
      });
    },
    setDefaultMode(id, modeId) {
      edit({
        entries: state.entries.map((entry) => {
          if (entry.id !== id) return entry;
          const { defaultModeId: _previous, ...rest } = entry;
          return modeId ? { ...rest, defaultModeId: modeId } : rest;
        }),
      });
    },
    setAcceptProviderDefaultMode(id, accept) {
      edit({
        entries: state.entries.map((entry) => {
          if (entry.id !== id) return entry;
          const { acceptProviderDefaultMode: _previous, ...rest } = entry;
          return accept ? { ...rest, acceptProviderDefaultMode: true } : rest;
        }),
      });
    },
    move(id, delta) {
      const next = moveEntry(state.entries, id, delta);
      if (next !== state.entries) edit({ entries: next });
    },
    reorder(orderedIds) {
      const next = applyOrder(state.entries, orderedIds);
      if (!isSameOrder(next, state.entries)) edit({ entries: next });
    },
    setReturnToTop(value) {
      if (value !== state.returnToTopWhenReset) edit({ returnToTopWhenReset: value });
    },
    dismissSaveError() {
      if (state.saveError) publish({ saveError: null });
    },
    close() {
      closed = true;
      listeners.clear();
    },
  };
}
