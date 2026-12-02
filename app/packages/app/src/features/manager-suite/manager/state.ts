import type {
  ManagerInput,
  ManagerResult,
  ManagerScope,
  ManagerSnapshot,
  ManagerTask,
} from "@getpaseo/protocol/manager";

export interface ManagerClientPort {
  manager(input: ManagerInput, requestId?: string): Promise<ManagerResult>;
}
export interface ManagerAccess {
  client: ManagerClientPort | null;
  identity: string;
  allowed: boolean;
  online: boolean;
}
export interface ManagerViewState {
  status: "idle" | "loading" | "ready" | "offline" | "denied" | "failed";
  snapshot: ManagerSnapshot | null;
  selectedTaskId: string | null;
  pending: string | null;
  error: string | null;
  uncertain: boolean;
}

/** A view of host records. It allocates no workers, persists no task copies, and owns no queue. */
export function openManagerView(input: {
  scope: ManagerScope;
  readAccess(): ManagerAccess;
  newRequestId(): string;
}) {
  let state: ManagerViewState = {
    status: "idle",
    snapshot: null,
    selectedTaskId: null,
    pending: null,
    error: null,
    uncertain: false,
  };
  let generation = 0;
  let closed = false;
  let active = true;
  let identity: string | null = null;
  const listeners = new Set<() => void>();
  const approvalIds = new Map<string, string>();
  const publish = (patch: Partial<ManagerViewState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const current = (access: ManagerAccess, revision: number) => {
    const next = input.readAccess();
    return (
      !closed &&
      active &&
      revision === generation &&
      next.allowed &&
      next.online &&
      next.client === access.client &&
      next.identity === access.identity
    );
  };
  const admit = (): ManagerAccess | null => {
    const access = input.readAccess();
    if (identity !== access.identity) {
      identity = access.identity;
      generation++;
      approvalIds.clear();
      publish({ snapshot: null, selectedTaskId: null, pending: null, uncertain: false });
    }
    if (!access.allowed) {
      generation++;
      publish({ status: "denied", snapshot: null, pending: null });
      return null;
    }
    if (!access.online || !access.client) {
      generation++;
      publish({ status: "offline", pending: null });
      return null;
    }
    return access;
  };
  const accept = (result: ManagerResult) => {
    if (!result.ok) {
      const denied = result.code === "MANAGER_ACCESS_DENIED";
      publish({
        status: denied ? "denied" : "failed",
        snapshot: denied ? null : (result.snapshot ?? state.snapshot),
        error: result.code,
        uncertain: result.uncertain,
        pending: null,
      });
      return;
    }
    if (
      state.snapshot &&
      result.snapshot.manager.id === state.snapshot.manager.id &&
      result.snapshot.revision < state.snapshot.revision
    ) {
      publish({ pending: null });
      return;
    }
    publish({
      status: "ready",
      snapshot: result.snapshot,
      error: null,
      uncertain: false,
      pending: null,
    });
  };
  const request = async (command: ManagerInput, requestId?: string, pending = command.action) => {
    const access = admit();
    if (!access?.client || closed || !active || state.pending) return false;
    const revision = ++generation;
    publish({ pending, error: null, ...(state.snapshot ? {} : { status: "loading" as const }) });
    try {
      const result = await access.client.manager(command, requestId);
      if (!current(access, revision)) return false;
      accept(result);
      return result.ok;
    } catch {
      if (current(access, revision))
        publish({
          status: "failed",
          pending: null,
          error: "MANAGER_UNAVAILABLE",
          uncertain: command.action !== "resolve" && command.action !== "snapshot",
        });
      return false;
    }
  };
  const taskById = (taskId: string) => state.snapshot?.tasks.find((task) => task.id === taskId);
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getState: () => state,
    observeAccess() {
      admit();
    },
    activate() {
      closed = false;
    },
    close() {
      closed = true;
      generation++;
      if (state.pending) publish({ pending: null });
    },
    setActive(next: boolean) {
      if (active === next) return;
      active = next;
      if (!active) {
        generation++;
        if (state.pending) publish({ pending: null });
      }
    },
    selectTask(selectedTaskId: string | null) {
      publish({ selectedTaskId });
    },
    refresh() {
      return request(
        state.snapshot
          ? { action: "snapshot", managerId: state.snapshot.manager.id }
          : { action: "resolve", scope: input.scope },
      );
    },
    async loadMore() {
      const before = state.snapshot;
      if (!before?.nextCursor) return false;
      const passed = await request({
        action: "snapshot",
        managerId: before.manager.id,
        cursor: before.nextCursor,
      });
      if (passed && state.snapshot?.manager.id === before.manager.id) {
        const next = state.snapshot;
        const merge = <T extends { id: string }>(old: T[], fresh: T[]) => [
          ...new Map([...old, ...fresh].map((item) => [item.id, item])).values(),
        ];
        publish({
          snapshot: {
            ...next,
            tasks: merge(before.tasks, next.tasks),
            teams: merge(before.teams, next.teams),
          },
        });
      }
      return passed;
    },
    request,
    approve(task: ManagerTask) {
      const latest = taskById(task.id);
      if (
        !latest ||
        latest.delegated ||
        task.delegated ||
        latest.revision !== task.revision ||
        latest.proposal.digest !== task.proposal.digest
      )
        return Promise.resolve(false);
      const key = JSON.stringify([
        task.id,
        task.revision,
        task.proposal.revision,
        task.proposal.digest,
      ]);
      const requestId = approvalIds.get(key) ?? input.newRequestId();
      approvalIds.set(key, requestId);
      return request(
        {
          action: "approve",
          taskId: task.id,
          expectedRevision: task.revision,
          proposalRevision: task.proposal.revision,
          proposalDigest: task.proposal.digest,
        },
        requestId,
      );
    },
    cancel(task: ManagerTask) {
      return request(
        { action: "cancel", taskId: task.id, expectedRevision: task.revision },
        input.newRequestId(),
      );
    },
  };
}
export type ManagerView = ReturnType<typeof openManagerView>;
