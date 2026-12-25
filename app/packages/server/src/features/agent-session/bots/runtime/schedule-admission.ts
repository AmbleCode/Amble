import type { BotsRuntimeService } from "./service.js";
import type { BotsUsageHold } from "./usage-hold.js";

/** The scheduler owns due cursors; Bot only decides whether a wake can start. */
export function createBotsScheduleAdmission(ports: {
  runtime: Pick<BotsRuntimeService, "isBotAgent" | "assertAgentAllowed">;
  isBusy(agentId: string): boolean;
  /** A provider out of usage defers like a pause: the cursor and run budget are kept. */
  usageHold?: Pick<BotsUsageHold, "isHeld">;
}) {
  return async (agentId: string): Promise<"run" | "defer" | "ordinary"> => {
    if (!(await ports.runtime.isBotAgent(agentId))) return "ordinary";
    try {
      await ports.runtime.assertAgentAllowed(agentId);
    } catch (error) {
      if (error instanceof Error && error.message === "BOT_RUNTIME_PAUSED") return "defer";
      throw error;
    }
    if (ports.usageHold?.isHeld(agentId)) return "defer";
    // Check after the asynchronous pause/membership reads. A foreground turn or
    // pending permission may have arrived while the authority was being read.
    return ports.isBusy(agentId) ? "defer" : "run";
  };
}

/** The Owner's Bots pause alone: a busy chat or a usage hold does not count. */
export function createBotsSwitchedOffRead(
  runtime: Pick<BotsRuntimeService, "isBotAgent" | "assertAgentAllowed">,
) {
  return async (agentId: string): Promise<boolean> => {
    if (!(await runtime.isBotAgent(agentId))) return false;
    try {
      await runtime.assertAgentAllowed(agentId);
      return false;
    } catch {
      // Paused, or the saved state cannot be read: either way, do not hold silence against it.
      return true;
    }
  };
}
