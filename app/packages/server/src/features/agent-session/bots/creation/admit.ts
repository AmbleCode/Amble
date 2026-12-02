import type { SongRunSchedule } from "@getpaseo/protocol/song-creation";
import type { BotsConnectionsService } from "../connections/index.js";
import type { BotsRuntimeService } from "../runtime/index.js";
import type { BotsSessionServices } from "../session/index.js";
import type { createBotsInitialAdmission } from "./index.js";

export interface BotsCreationAdmitPorts {
  runtime: Pick<BotsRuntimeService, "enrollAgent" | "assertAgentAllowed">;
  bind: ReturnType<typeof createBotsInitialAdmission>;
  connections: Pick<BotsConnectionsService, "enrollManagedAgent">;
  /** Creates the chat's run schedule, or throws when the chosen one cannot be created. */
  schedule(agentId: string, dotId: string, choice: SongRunSchedule | undefined): Promise<void>;
}

/** Everything that connects a new Bot chat, in order, before its first prompt (ADR-0360). */
export function createBotsCreationAdmit(
  ports: BotsCreationAdmitPorts,
): NonNullable<BotsSessionServices["creation"]>["admit"] {
  return async (access, target, intent, signal) => {
    await ports.runtime.enrollAgent(access, target.agentId, intent.dotId);
    await ports.runtime.assertAgentAllowed(target.agentId, access.ownerId);
    const admitted = await ports.bind(access, target.agentId, intent, signal);
    if (intent.managedConnections)
      await ports.connections.enrollManagedAgent(access, {
        ...target,
        pageBindingRevision: admitted.binding.revision,
        connectedApps: false,
      });
    // Last, so a chat that could not be connected never has a scheduled run.
    await ports.schedule(target.agentId, intent.dotId, intent.runSchedule);
  };
}
