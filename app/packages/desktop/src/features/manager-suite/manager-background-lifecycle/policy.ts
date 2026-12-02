import {
  ManagerLifecycleRequestSchema,
  ManagerLifecycleResultSchema,
  type ManagerLifecycleRequest,
} from "@getpaseo/protocol/manager-lifecycle";
import type { DaemonInstance } from "@getpaseo/server/daemon-control";

export type ManagerBackgroundDisposition =
  | { kind: "stopped" }
  | { kind: "manager_retained"; reason: "approved_manager_work" | "unresolved_manager_work" }
  | {
      kind: "uncertain";
      code: "MANAGER_UNAVAILABLE" | "MANAGER_ACCESS_DENIED" | "MANAGER_REVISION_CONFLICT";
    };

export interface ManagerBackgroundPorts {
  current(): Promise<DaemonInstance | null>;
  request(input: ManagerLifecycleRequest, signal: AbortSignal): Promise<unknown>;
  waitForExit(): Promise<{ action: "stopped"; pid: number }>;
  newRequestId(): string;
  onShutdownRequested?(): void;
}

function sameInstance(captured: DaemonInstance, current: DaemonInstance | null): boolean {
  return (
    !!current &&
    current.pid === captured.pid &&
    current.startedAt === captured.startedAt &&
    current.serverId === captured.serverId &&
    current.listen === captured.listen
  );
}

/** Host admission owns the stop decision. This caller never sends a process signal. */
export async function stopManagerDaemonIfIdle(
  instance: DaemonInstance,
  purpose: ManagerLifecycleRequest["purpose"],
  ports: ManagerBackgroundPorts,
): Promise<ManagerBackgroundDisposition> {
  try {
    if (!sameInstance(instance, await ports.current()))
      return { kind: "uncertain", code: "MANAGER_REVISION_CONFLICT" };
    const request = ManagerLifecycleRequestSchema.parse({
      version: 1,
      requestId: ports.newRequestId(),
      purpose,
      expectedInstance: {
        hostId: instance.serverId,
        pid: instance.pid,
        startedAt: instance.startedAt,
      },
    });
    const result = ManagerLifecycleResultSchema.parse(
      await ports.request(request, AbortSignal.timeout(5000)),
    );
    if (
      result.requestId !== request.requestId ||
      result.instance.hostId !== request.expectedInstance.hostId ||
      result.instance.pid !== request.expectedInstance.pid ||
      result.instance.startedAt !== request.expectedInstance.startedAt
    )
      return { kind: "uncertain", code: "MANAGER_REVISION_CONFLICT" };
    if (result.kind === "refused") return { kind: "uncertain", code: result.code };
    if (result.kind === "retained") {
      if (!sameInstance(instance, await ports.current()))
        return { kind: "uncertain", code: "MANAGER_REVISION_CONFLICT" };
      return { kind: "manager_retained", reason: result.reason };
    }
    ports.onShutdownRequested?.();
    const exit = await ports.waitForExit();
    if (exit.action !== "stopped" || exit.pid !== instance.pid)
      return { kind: "uncertain", code: "MANAGER_REVISION_CONFLICT" };
    return { kind: "stopped" };
  } catch (error) {
    const replaced = error instanceof Error && "code" in error && error.code === "DAEMON_REPLACED";
    return {
      kind: "uncertain",
      code: replaced ? "MANAGER_REVISION_CONFLICT" : "MANAGER_UNAVAILABLE",
    };
  }
}
