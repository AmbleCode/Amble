import {
  ManagerLifecycleRequestSchema,
  ManagerLifecycleResultSchema,
  type ManagerLifecycleInstance,
  type ManagerLifecycleResult,
} from "@getpaseo/protocol/manager-lifecycle";

export interface ManagerBackgroundLifecyclePorts {
  instance(): ManagerLifecycleInstance;
  /** Actual approved unfinished records; retention itself authorizes no execution. */
  hasApprovedWork(): boolean;
  assertCurrent(): void;
  /** Synchronously fences new admission before requesting the existing shutdown owner. */
  shutdown(requestId: string, purpose: "desktop_quit" | "automatic_replacement"): void;
}
/** Native Owner IPC only. The final inventory and admission fence have no asynchronous gap. */
export function createManagerBackgroundLifecycle(ports: ManagerBackgroundLifecyclePorts) {
  const same = (left: ManagerLifecycleInstance, right: ManagerLifecycleInstance) =>
    left.hostId === right.hostId && left.pid === right.pid && left.startedAt === right.startedAt;
  return {
    stopIfIdle(raw: unknown): ManagerLifecycleResult {
      const input = ManagerLifecycleRequestSchema.parse(raw);
      const base = {
        version: 1 as const,
        requestId: input.requestId,
        instance: input.expectedInstance,
      };
      try {
        ports.assertCurrent();
        const instance = ports.instance();
        if (!same(instance, input.expectedInstance))
          return ManagerLifecycleResultSchema.parse({
            ...base,
            instance,
            kind: "refused",
            code: "MANAGER_REVISION_CONFLICT",
          });
        let retained;
        try {
          retained = ports.hasApprovedWork();
        } catch {
          return ManagerLifecycleResultSchema.parse({
            ...base,
            kind: "retained",
            reason: "unresolved_manager_work",
          });
        }
        ports.assertCurrent();
        if (!same(ports.instance(), instance))
          return ManagerLifecycleResultSchema.parse({
            ...base,
            kind: "refused",
            code: "MANAGER_REVISION_CONFLICT",
          });
        if (retained)
          return ManagerLifecycleResultSchema.parse({
            ...base,
            kind: "retained",
            reason: "approved_manager_work",
          });
        ports.shutdown(input.requestId, input.purpose);
        return ManagerLifecycleResultSchema.parse({ ...base, kind: "shutdown_requested" });
      } catch {
        return ManagerLifecycleResultSchema.parse({
          ...base,
          kind: "refused",
          code: "MANAGER_UNAVAILABLE",
        });
      }
    },
  };
}
