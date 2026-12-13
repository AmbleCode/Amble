import path from "node:path";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import type { EngineeringWorkspaceAccess } from "../../agent-learning/agent-engineering-session/index.js";
import { createRunEvidenceAdmission } from "./service.js";

/** Captures input-source evidence for the daemon's own foreground turns. */
export function connectHostRunEvidenceAdmission(host: {
  agentManager: AgentManager;
  computerId: string;
  resolveAccess(agentId: string): Promise<EngineeringWorkspaceAccess | null>;
}) {
  const admission = createRunEvidenceAdmission({
    resolve: async (input) => {
      const access = await host.resolveAccess(input.agentId);
      if (
        !access ||
        access.workspaceId !== input.workspaceId ||
        path.resolve(access.root) !== path.resolve(input.cwd) ||
        host.agentManager.getAgent(input.agentId)?.session !== input.session
      )
        return null;
      return { ...access, computerId: host.computerId, writeCurrent: access.current };
    },
  });
  host.agentManager.setRunEvidenceAdmission(admission);
  return admission;
}
