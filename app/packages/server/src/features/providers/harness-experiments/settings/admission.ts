import type { AgentRunOptions } from "../../../../server/agent/agent-sdk-types.js";
import type { HarnessExperimentBinding } from "../runtime/index.js";

/** Only an explicit human foreground request can supply this host-private hook. */
export function admitHarnessExperiment(
  options: AgentRunOptions | undefined,
  supportedRuntime: boolean,
): Promise<HarnessExperimentBinding | undefined> | undefined {
  if (!supportedRuntime || !options?.resolveHarnessExperiment) return undefined;
  if (
    options.isRestartRecovery ||
    options.managedGoalContinuation ||
    options.goalHandoffStart ||
    options.goalHandoffSummary ||
    options.multitaskWorkerFollowup ||
    options.goalUserRequest === false
  )
    return undefined;
  return options.resolveHarnessExperiment();
}
