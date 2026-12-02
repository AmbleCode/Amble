import {
  authorizeRestartRecovery,
  type RestartRecoveryAuthority,
} from "../../../server/agent/restart-recovery/index.js";
import type { StoredAgentRecord } from "../../../server/agent/agent-storage.js";
import type { RestartRecoveryExecution } from "../../../server/agent/restart-recovery/index.js";
import type { GoalAdmission } from "./controller.js";

type GoalExecution = RestartRecoveryExecution & {
  provider: string;
  config: RestartRecoveryExecution["config"] & { model?: string | null };
  owner?: StoredAgentRecord["owner"];
};

/** Reuse the existing principal, model and exact placement owner for live goal work. */
export async function authorizeManagedGoal(
  record: StoredAgentRecord,
  authority: RestartRecoveryAuthority,
  execution: () => GoalExecution | null,
): Promise<GoalAdmission> {
  const identity = JSON.stringify([
    record.provider,
    record.config?.model ?? null,
    record.owner ?? null,
  ]);
  const principalId =
    record.restartRecovery?.principalId ??
    (record.owner?.kind === "device" ? record.owner.principalId : undefined);
  const developer = principalId ? Boolean(authority.principal(principalId).developer) : false;
  const guard = await authorizeRestartRecovery(record, authority, execution, {
    purpose: "managed-goal",
  });
  const assertOriginCurrent = () => {
    if (!principalId) return;
    const principal = authority.principal(principalId);
    if (
      !principal.permissions.includes("workspace.write") ||
      Boolean(principal.developer) !== developer
    )
      throw new Error("DEVELOPER_ACCESS_DENIED");
  };
  const assertCurrent = () => {
    guard();
    assertOriginCurrent();
    const current = execution();
    if (
      !current ||
      JSON.stringify([current.provider, current.config.model ?? null, current.owner ?? null]) !==
        identity
    )
      throw new Error("DEVELOPER_ACCESS_DENIED");
  };
  assertCurrent();
  return {
    assertGoalOriginCurrent: assertOriginCurrent,
    assertCanRun: assertCurrent,
    assertAdmissionCurrent: async () => {
      await guard.assertExecutionPlacement();
      assertCurrent();
    },
  };
}
