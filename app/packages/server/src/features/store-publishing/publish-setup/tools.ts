import type { PaseoToolDefinition } from "../../../server/agent/tools/types.js";
import type { AgentPublishAccess } from "../agent-publish/contracts.js";
import {
  ChangePublishSetupSchema,
  GetPublishSetupSchema,
  PUBLISH_SETUP_REFUSALS,
  PublishSetupError,
} from "./contracts.js";
import type { PublishSetupService } from "./service.js";

export interface PublishSetupToolPort {
  service: PublishSetupService;
  resolveAccess(agentId: string): Promise<AgentPublishAccess | null>;
}

export function registerPublishSetupToolsInScope(
  scope: { callerAgentId?: string; agentSchemas?: boolean; voiceOnly?: boolean },
  port: PublishSetupToolPort | undefined,
  register: (
    name: string,
    config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
    handler: PaseoToolDefinition["handler"],
  ) => void,
) {
  if ((!scope.callerAgentId && scope.agentSchemas !== true) || scope.voiceOnly || !port) return;
  const agentId = scope.callerAgentId;
  const run = async (
    work: (service: PublishSetupService, access: AgentPublishAccess) => Promise<object>,
  ) => {
    try {
      if (!agentId) throw new PublishSetupError("PUBLISH_SETUP_DENIED");
      const access = await port.resolveAccess(agentId);
      if (!access || access.agentId !== agentId)
        throw new PublishSetupError("PUBLISH_SETUP_DENIED");
      const structuredContent = (await work(port.service, access)) as Record<string, unknown>;
      return {
        content: [{ type: "text" as const, text: JSON.stringify(structuredContent) }],
        structuredContent,
      };
    } catch (error) {
      // Only host-authored messages leave: filesystem errors can name paths and content.
      const refusal =
        error instanceof PublishSetupError
          ? { code: error.code, message: error.message }
          : {
              code: "PUBLISH_SETUP_UNAVAILABLE",
              message: PUBLISH_SETUP_REFUSALS.PUBLISH_SETUP_UNAVAILABLE,
            };
      return {
        content: [{ type: "text" as const, text: `${refusal.code}: ${refusal.message}` }],
        structuredContent: refusal,
        isError: true,
      };
    }
  };

  register(
    "get_publish_setup",
    {
      description:
        "Read this project's Publish setup: app identifiers, which saved credentials exist (never their contents), fastlane settings and listing text, and what each Release tool is still missing. Read only. Use inspect_publish for destination readiness.",
      inputSchema: GetPublishSetupSchema,
    },
    () => run((service, access) => service.read(access)),
  );
  register(
    "change_publish_setup",
    {
      description:
        "Propose one setup change (app identifier, fastlane Appfile/Snapfile/Screengrabfile values, or store listing text). Only call it when the person asked for or agreed to that change. It works only in the person's own ask-first turn. With Amble permissions on, they see the exact diff and must approve it; with them off (the default), it is written at once. It cannot take keys or passwords (the person adds those in Publish) and cannot build, upload or release.",
      inputSchema: ChangePublishSetupSchema,
    },
    (input, context) => run((service, access) => service.change(access, input, context.signal)),
  );
}
