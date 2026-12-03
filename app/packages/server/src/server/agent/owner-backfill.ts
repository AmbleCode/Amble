import type { Logger } from "pino";
import type { AgentStorage } from "./agent-storage.js";

/**
 * Agents created before owner sessions stamped their principal have neither an `owner`
 * nor a restart principal, so no original actor can be bound to them and owner-only
 * workflows (native extension tools) deny them. Stamp them with the local owner once.
 * Records that already name a principal, internal, archived and daemon-run records are
 * never touched, and a second run changes nothing.
 */
export async function backfillLegacyAgentOwners(options: {
  agentStorage: AgentStorage;
  localOwnerPrincipalId: string;
  logger: Logger;
}): Promise<number> {
  let stamped = 0;
  for (const record of await options.agentStorage.listAll()) {
    if (
      record.owner ||
      record.restartRecovery?.principalId ||
      record.internal ||
      record.archivedAt ||
      !record.workspaceId
    )
      continue;
    try {
      await options.agentStorage.upsert({
        ...record,
        owner: { kind: "device", principalId: options.localOwnerPrincipalId },
      });
      stamped += 1;
    } catch (err) {
      options.logger.warn(
        { err, agentId: record.id, code: "AGENT_OWNER_BACKFILL_FAILED" },
        "Legacy agent owner could not be recorded",
      );
    }
  }
  if (stamped > 0)
    options.logger.info(
      { stamped, code: "AGENT_OWNER_BACKFILLED" },
      "Legacy agent owners recorded",
    );
  return stamped;
}
