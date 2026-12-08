import { randomUUID } from "node:crypto";
import type {
  AgentEngineeringInput,
  AgentEngineeringRequest,
  AgentEngineeringResponse,
} from "@getpaseo/protocol/agent-engineering";
import {
  createAgentEngineeringSession,
  type AgentEngineeringSessionPorts,
  type EngineeringWorkspaceAccess,
} from "../agent-engineering-session/index.js";
import type { PaseoToolResult } from "../../../server/agent/tools/types.js";

export type ReadContextInput = Extract<
  AgentEngineeringInput,
  {
    action:
      | "context.prepare"
      | "context.use"
      | "retrieval.start"
      | "retrieval.round"
      | "retrieval.finish";
  }
>;
export interface AgentEngineeringToolDependencies {
  resolveAccess(callerAgentId: string): Promise<EngineeringWorkspaceAccess | null>;
  sources: Pick<AgentEngineeringSessionPorts, "metadata" | "readSelected" | "search" | "validate">;
}
const same = (request: AgentEngineeringRequest, access: EngineeringWorkspaceAccess) =>
  request.projectId === access.projectId &&
  request.workspaceId === access.workspaceId &&
  request.agentId === access.agentId &&
  request.cwd === access.root;
/** Adapts the existing scoped feature service to native tools; bootstrap owns disposal. */
export function createAgentEngineeringToolService(ports: AgentEngineeringToolDependencies) {
  let disposed = false;
  const admissions = new Map<string, EngineeringWorkspaceAccess>();
  const responses = new Map<string, AgentEngineeringResponse>();
  const session = createAgentEngineeringSession({
    ...ports.sources,
    authorize: async (request) => {
      const access = admissions.get(request.requestId);
      return !disposed && access && same(request, access) && access.current() ? access : null;
    },
    emit: (response) => {
      responses.set(response.payload.requestId, response);
    },
  });
  return {
    async execute(callerAgentId: string, input: ReadContextInput, signal?: AbortSignal) {
      if (disposed || signal?.aborted) throw new Error("AGENT_ENGINEERING_DENIED");
      if (
        ![
          "context.prepare",
          "context.use",
          "retrieval.start",
          "retrieval.round",
          "retrieval.finish",
        ].includes(input.action)
      )
        throw new Error("AGENT_ENGINEERING_INVALID");
      const access = await ports.resolveAccess(callerAgentId);
      if (
        !access ||
        access.agentId !== callerAgentId ||
        !access.current() ||
        disposed ||
        signal?.aborted
      )
        throw new Error("AGENT_ENGINEERING_DENIED");
      const requestId = randomUUID();
      admissions.set(requestId, access);
      try {
        await session.handle(
          {
            type: "workspace.engineering.request",
            requestId,
            projectId: access.projectId,
            workspaceId: access.workspaceId,
            agentId: access.agentId,
            cwd: access.root,
            input,
          },
          signal,
        );
        const response = responses.get(requestId);
        if (
          !response ||
          !(await session.authorizeReply(response)) ||
          !session.responseCurrent(response)
        )
          throw new Error("AGENT_ENGINEERING_DENIED");
        const result: PaseoToolResult = {
          content: [{ type: "text", text: JSON.stringify(response.payload.result) }],
          structuredContent: response.payload.result,
        };
        const fingerprint = JSON.stringify(result);
        return {
          result,
          assertCurrent() {
            if (
              disposed ||
              !access.current() ||
              !session.responseCurrent(response) ||
              JSON.stringify(result) !== fingerprint
            )
              throw new Error("AGENT_ENGINEERING_DENIED");
          },
        };
      } finally {
        admissions.delete(requestId);
        responses.delete(requestId);
      }
    },
    dispose() {
      disposed = true;
      session.dispose();
      admissions.clear();
      responses.clear();
    },
  };
}
export type AgentEngineeringToolService = ReturnType<typeof createAgentEngineeringToolService>;
