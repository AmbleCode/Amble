import type { PaseoToolDefinition } from "../../../server/agent/tools/types.js";
import { StoreSubmissionError } from "../store-submission/index.js";
import { LocalPublishError } from "../local-publish/index.js";
import {
  AgentPublishError,
  GetPublishPreparationSchema,
  InspectPublishSchema,
  PreparePublishSchema,
  type AgentPublishAccess,
} from "./contracts.js";
import type { AgentPublishService } from "./service.js";

export interface AgentPublishToolPort {
  service: AgentPublishService;
  resolveAccess(agentId: string): Promise<AgentPublishAccess | null>;
}
export function registerAgentPublishToolsInScope(
  scope: { callerAgentId?: string; agentSchemas?: boolean; voiceOnly?: boolean },
  port: AgentPublishToolPort | undefined,
  register: (
    name: string,
    config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
    handler: PaseoToolDefinition["handler"],
  ) => void,
) {
  if ((!scope.callerAgentId && scope.agentSchemas !== true) || scope.voiceOnly || !port) return;
  const agentId = scope.callerAgentId;
  const definitions = [
    {
      name: "inspect_publish",
      method: "inspect",
      schema: InspectPublishSchema,
      description:
        "Inspect publication choices in your current authorized workspace. Omit selection to discover store, web, desktop, local, declared-script and curated fastlane choices. Selection checks use existing Publish owners; no release, account login, device operation or project configuration executes. Ready describes inspection only; review and run remain with the owner in Publish.",
    },
    {
      name: "prepare_publish",
      method: "prepare",
      schema: PreparePublishSchema,
      description:
        "Freeze exact publication choices and current inspection as a bounded review preparation. Reuse requestId to recover an uncertain preparation; different choices need another requestId. This never publishes or grants approval. The owner must open Publish, recheck and review the selected source/destination before execution. No trusted agent approval/execution transport exists.",
    },
    {
      name: "get_publish_preparation",
      method: "get",
      schema: GetPublishPreparationSchema,
      description:
        "Recover this agent/workspace's immutable publication preparation before its 15-minute expiry. This reports preparation only, never an upload/job result or approval. After a Publish RPC is lost, inspect the destination/computer with the existing UI owner before retrying; this API cannot recover that host job.",
    },
  ] as const;
  for (const definition of definitions)
    register(
      definition.name,
      {
        description: definition.description,
        inputSchema: definition.schema,
      },
      async (input, context) => {
        try {
          // Provider manifests need schemas before session binding, never caller authority.
          if (!agentId) throw new AgentPublishError("AGENT_PUBLISH_DENIED");
          const access = await port.resolveAccess(agentId);
          if (!access || access.agentId !== agentId)
            throw new AgentPublishError("AGENT_PUBLISH_DENIED");
          const structuredContent = await port.service[definition.method](
            access,
            input,
            context.signal,
          );
          return {
            content: [{ type: "text", text: JSON.stringify(structuredContent) }],
            structuredContent,
          };
        } catch (error) {
          const code =
            error instanceof AgentPublishError ||
            error instanceof StoreSubmissionError ||
            error instanceof LocalPublishError
              ? error.code
              : "AGENT_PUBLISH_UNAVAILABLE";
          return {
            content: [{ type: "text", text: code }],
            structuredContent: { code },
            isError: true,
          };
        }
      },
    );
}
