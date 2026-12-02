import { z } from "zod";
import type { PaseoToolConfig, PaseoToolResult } from "../../../server/agent/tools/types.js";
import type { UnloadAgentAdmission } from "./authority.js";

export interface UnloadAgentToolPort {
  authorize(callerId: string | undefined, targetId: string): Promise<UnloadAgentAdmission>;
  unload(targetId: string, assertCurrent: UnloadAgentAdmission): Promise<boolean>;
  audit(entry: {
    callerId?: string;
    targetId: string;
    outcome: "unloaded" | "retained" | "denied-or-failed";
  }): void;
}

/** Unbound native manifests register the schema, but their handlers deny before resolving targets. */
export function registerUnloadAgentTool(options: {
  registerTool(
    name: string,
    config: PaseoToolConfig,
    handler: (input: { agentId: string }) => Promise<PaseoToolResult>,
  ): void;
  port?: UnloadAgentToolPort;
  callerId?: string;
  ownerEndpoint?: boolean;
  schemaOnly?: boolean;
}) {
  options.registerTool(
    "unload_agent",
    {
      title: "Unload agent",
      description:
        "Release a finished hidden agent's runtime after this computer's idle grace, without deleting or archiving its chat. The next prompt resumes the saved conversation. Visible chats require the owner's enabled memory-pressure mode and sustained pressure. Running work, pending input and uncertain provider state prevent unloading. Requires Owner or project-authorized Developer access.",
      inputSchema: { agentId: z.string().min(1) },
      outputSchema: { success: z.boolean(), unloaded: z.boolean() },
    },
    async ({ agentId }) => {
      if (options.schemaOnly || !options.port || (!options.callerId && !options.ownerEndpoint))
        throw new Error("CHAT_UNLOAD_ACCESS_DENIED");
      try {
        const assertCurrent =
          options.ownerEndpoint && !options.callerId
            ? () => {}
            : await options.port.authorize(options.callerId, agentId);
        const unloaded = await options.port.unload(agentId, assertCurrent);
        options.port.audit({
          callerId: options.callerId,
          targetId: agentId,
          outcome: unloaded ? "unloaded" : "retained",
        });
        return { content: [], structuredContent: { success: true, unloaded } };
      } catch (error) {
        options.port.audit({
          callerId: options.callerId,
          targetId: agentId,
          outcome: "denied-or-failed",
        });
        throw error;
      }
    },
  );
}
