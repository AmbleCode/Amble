import type { PendingPermission } from "@/types/shared";
import type { AgentPermissionResponse } from "@getpaseo/protocol/agent-types";
import type { QuestionOtherTexts, QuestionSelections } from "@/components/question-form-card-core";

export interface QuestionDraft {
  selections: QuestionSelections;
  otherTexts: QuestionOtherTexts;
  activeQuestionIndex: number;
}

export interface PendingInputState extends QuestionDraft {
  response: "idle" | "sending" | "awaiting-host" | "failed";
  persistence: "memory" | "saved" | "unavailable";
}

// Sorting object keys keeps equivalent host snapshots on the same request identity.
function canonicalValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, entry]) => [key, canonicalValue(entry)]),
    );
  }
  return value;
}

export function pendingInputIdentity(serverId: string, permission: PendingPermission): string {
  return JSON.stringify([
    serverId,
    permission.agentId,
    permission.request.id,
    canonicalValue(permission.request),
  ]);
}

export function selectPendingInputs(
  permissions: ReadonlyMap<string, PendingPermission> | undefined,
  agentIds: readonly string[],
): PendingPermission[] {
  const allowed = new Set(agentIds);
  return Array.from(permissions?.values() ?? []).filter((permission) =>
    allowed.has(permission.agentId),
  );
}

export function isCurrentPendingInput(
  serverId: string,
  permission: PendingPermission,
  permissions: ReadonlyMap<string, PendingPermission> | undefined,
): boolean {
  const identity = pendingInputIdentity(serverId, permission);
  return Array.from(permissions?.values() ?? []).some(
    (current) => pendingInputIdentity(serverId, current) === identity,
  );
}

export function createPendingInputModel() {
  let editRevision = 0;
  let state: PendingInputState = {
    selections: {},
    otherTexts: {},
    activeQuestionIndex: 0,
    response: "idle",
    persistence: "memory",
  };
  const listeners = new Set<() => void>();
  const update = (patch: Partial<PendingInputState>) => {
    const edited = Boolean(
      patch.selections || patch.otherTexts || patch.activeQuestionIndex !== undefined,
    );
    if (edited) editRevision++;
    state = { ...state, ...patch };
    if (edited) state.persistence = "memory";
    for (const listener of listeners) listener();
  };
  return {
    getState: () => state,
    getEditRevision: () => editRevision,
    restoreDraft: (draft: QuestionDraft, expectedRevision: number) => {
      if (editRevision !== 0 || editRevision !== expectedRevision || state.response !== "idle")
        return false;
      state = { ...state, ...draft };
      for (const listener of listeners) listener();
      return true;
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update,
    async respond(input: {
      isCurrent: () => boolean;
      send: (response: AgentPermissionResponse) => Promise<unknown>;
      response: AgentPermissionResponse;
    }): Promise<"sent" | "stale" | "busy" | "failed"> {
      if (!input.isCurrent()) return "stale";
      if (state.response === "sending" || state.response === "awaiting-host") return "busy";
      update({ response: "sending" });
      try {
        await input.send(input.response);
        // An RPC acknowledgement does not remove the canonical request or its draft.
        if (!input.isCurrent()) {
          update({ response: "idle" });
          return "stale";
        }
        update({ response: "awaiting-host" });
        return "sent";
      } catch {
        if (!input.isCurrent()) {
          update({ response: "idle" });
          return "stale";
        }
        update({ response: "failed" });
        return "failed";
      }
    },
  };
}

export type PendingInputModel = ReturnType<typeof createPendingInputModel>;

// In-session lifetime intentionally outlives tabs/cards. This holds no authority or history.
const drafts = new Map<string, PendingInputModel>();
export function getPendingInputModel(
  serverId: string,
  permission: PendingPermission,
): PendingInputModel {
  const identity = pendingInputIdentity(serverId, permission);
  let model = drafts.get(identity);
  if (!model) {
    model = createPendingInputModel();
    drafts.set(identity, model);
  }
  return model;
}

export function isRegisteredPendingInputModel(
  serverId: string,
  permission: PendingPermission,
  model: PendingInputModel,
): boolean {
  return drafts.get(pendingInputIdentity(serverId, permission)) === model;
}

// Call only with a hydrated canonical host snapshot, never the inbox's filtered scope.
export function reconcilePendingInputModels(
  serverId: string,
  permissions: ReadonlyMap<string, PendingPermission>,
): void {
  const current = new Set(
    Array.from(permissions.values(), (permission) => pendingInputIdentity(serverId, permission)),
  );
  for (const identity of drafts.keys()) {
    const [host] = JSON.parse(identity) as [string];
    if (host === serverId && !current.has(identity)) {
      drafts.get(identity)?.update({ selections: {}, otherTexts: {}, activeQuestionIndex: 0 });
      drafts.delete(identity);
    }
  }
}

/** Account/credential retirement clears data held by already mounted cards too. */
export function retirePendingInputModels(serverId?: string): void {
  for (const [identity, model] of drafts) {
    const [host] = JSON.parse(identity) as [string];
    if (serverId !== undefined && host !== serverId) continue;
    model.update({ selections: {}, otherTexts: {}, activeQuestionIndex: 0 });
    drafts.delete(identity);
  }
}
