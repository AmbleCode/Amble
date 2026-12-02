import type {
  ContainerAction,
  TemporaryContainerRuntimeStatus,
  TemporaryContainerStatus,
} from "@getpaseo/protocol/temporary-containers";

/**
 * Inventory of the selected host's containers. Older hosts use the read-only
 * running scope; hosts advertising container management use the all scope and
 * the enum-bounded lifecycle operation.
 */
export interface ContainerInventoryClient {
  listTemporaryContainers(options?: { scope?: "running" | "all" }): Promise<{
    runtime: TemporaryContainerRuntimeStatus;
    containers: TemporaryContainerStatus[];
    diagnostic?: { code: string; message: string };
  }>;
  manageContainer(input: { containerId: string; action: ContainerAction }): Promise<{
    containerId: string;
    action: ContainerAction;
    succeeded: boolean;
  }>;
}

export type ContainerInventoryErrorCode = "load" | "unavailable" | "denied";
export type ContainerInventoryPhase = "idle" | "loading" | "ready" | "failed";

export interface ContainerInventoryState {
  phase: ContainerInventoryPhase;
  runtime: TemporaryContainerRuntimeStatus | null;
  containers: TemporaryContainerStatus[];
  error: ContainerInventoryErrorCode | null;
  actingContainerId: string | null;
  actionError: boolean;
}

function createInitialState(): ContainerInventoryState {
  return {
    phase: "idle",
    runtime: null,
    containers: [],
    error: null,
    actingContainerId: null,
    actionError: false,
  };
}

/**
 * The client surfaces a daemon RPC failure as a `code` property on the thrown
 * error. The feature boundary emits `TEMPORARY_CONTAINERS_DENIED`, but the
 * session router refuses a narrower grant before dispatch with a codeless
 * "not authorized" error, so both shapes count as denied.
 */
function errorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null || !("code" in error)) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

function isDeniedError(error: unknown): boolean {
  const code = errorCode(error);
  if (code === "TEMPORARY_CONTAINERS_DENIED") return true;
  if (code !== null && /denied|forbidden|unauthorized/i.test(code)) return true;
  return error instanceof Error && /not authorized|not allowed/i.test(error.message);
}

export function createContainerInventoryModel() {
  let state = createInitialState();
  let client: ContainerInventoryClient | null = null;
  let attempt = 0;
  const listeners = new Set<() => void>();

  function update(patch: Partial<ContainerInventoryState>) {
    state = { ...state, ...patch };
    listeners.forEach((notify) => notify());
  }

  let scope: "running" | "all" = "running";

  async function refresh(): Promise<void> {
    if (!client) {
      update({ phase: "failed", error: "load" });
      return;
    }
    const current = ++attempt;
    update({ phase: "loading", error: null, actionError: false });
    try {
      const result = await client.listTemporaryContainers({ scope });
      if (current !== attempt) return;
      // The runtime answers even when no engine is installed. Report that plainly
      // instead of an empty list that would read as a successful search.
      if (!result.runtime.available) {
        update({ phase: "ready", runtime: result.runtime, containers: [], error: null });
        return;
      }
      update({
        phase: "ready",
        runtime: result.runtime,
        containers: result.diagnostic ? [] : [...result.containers],
        error: result.diagnostic ? "load" : null,
      });
    } catch (error) {
      if (current !== attempt) return;
      update({
        phase: "failed",
        error: isDeniedError(error) ? "denied" : "load",
      });
    }
  }

  async function act(containerId: string, action: ContainerAction): Promise<void> {
    if (!client || state.actingContainerId !== null) return;
    const current = ++attempt;
    update({ actingContainerId: containerId, actionError: false });
    try {
      const result = await client.manageContainer({ containerId, action });
      if (current !== attempt) return;
      if (!result.succeeded) {
        update({ actingContainerId: null, actionError: true });
        return;
      }
      update({ actingContainerId: null });
      await refresh();
    } catch {
      if (current !== attempt) return;
      update({ actingContainerId: null, actionError: true });
    }
  }

  return {
    getState: () => state,
    subscribe: (notify: () => void) => {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    connect(next: ContainerInventoryClient | null, nextScope: "running" | "all" = "running") {
      client = next;
      scope = nextScope;
      attempt++;
      update(createInitialState());
    },
    refresh,
    act,
  };
}

export type ContainerInventoryModel = ReturnType<typeof createContainerInventoryModel>;
