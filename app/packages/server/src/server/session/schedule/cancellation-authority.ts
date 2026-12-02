import type {
  AuthorizeScheduleRunCancellation,
  ScheduleRunCancellationScope,
} from "../../schedule/service.js";

export interface ScheduleCancellationTarget {
  readonly ownerKey: string;
  readonly workspaceId: string | null;
}

export interface ScheduleCancellationAuthorityPorts {
  /** Current authorized requesting Session identity; null means revoked/unavailable. */
  callerKey(): string | null;
  /** In-memory canonical metadata only; this must never load a native provider. */
  target(agentId: string): ScheduleCancellationTarget | null;
  storedCurrent(agentId: string, original: ScheduleCancellationTarget): Promise<boolean>;
  workspaceCurrent(workspaceId: string): Promise<boolean>;
}

export interface CapturedScheduleCancellationAuthority {
  authorizeCurrentCaller: AuthorizeScheduleRunCancellation;
  assertCurrent(): void;
  assertDeliveryCurrent(): Promise<void>;
}

function deny(): never {
  throw new Error("SCHEDULE_RUN_CANCEL_DENIED");
}

/** One request owns its caller and first admitted target across all queued rereads. */
export function captureScheduleCancellationAuthority(
  ports: ScheduleCancellationAuthorityPorts,
): CapturedScheduleCancellationAuthority {
  const caller = ports.callerKey();
  if (!caller) deny();
  let original: Readonly<ScheduleRunCancellationScope & ScheduleCancellationTarget> | undefined;
  const assertCurrent = () => {
    if (ports.callerKey() !== caller) deny();
    if (!original) return;
    const target = ports.target(original.agentId);
    if (
      !target ||
      target.ownerKey !== original.ownerKey ||
      target.workspaceId !== original.workspaceId
    )
      deny();
  };
  const assertDeliveryCurrent = async () => {
    assertCurrent();
    const admitted = original;
    if (!admitted) return;
    if (!(await ports.storedCurrent(admitted.agentId, admitted))) deny();
    assertCurrent();
    if (admitted.workspaceId && !(await ports.workspaceCurrent(admitted.workspaceId))) deny();
    assertCurrent();
  };
  return {
    assertCurrent,
    assertDeliveryCurrent,
    authorizeCurrentCaller: async (scope) => {
      assertCurrent();
      if (
        original &&
        (scope.scheduleId !== original.scheduleId ||
          scope.runId !== original.runId ||
          scope.agentId !== original.agentId ||
          scope.workspaceId !== original.workspaceId)
      )
        deny();
      const target = ports.target(scope.agentId);
      if (!target || target.workspaceId !== scope.workspaceId) deny();
      if (!original) original = Object.freeze({ ...scope, ownerKey: target.ownerKey });
      assertCurrent();
      await assertDeliveryCurrent();
      assertCurrent();
      return { assertCurrent };
    },
  };
}
