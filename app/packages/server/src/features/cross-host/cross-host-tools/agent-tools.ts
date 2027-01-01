import { randomUUID } from "node:crypto";
import { basename } from "node:path";
import {
  CrossHostAgentOperationSchema,
  CrossHostAgentPermissionResponseSchema,
  CrossHostAgentRequestSchema,
  CrossHostAgentSettingsSchema,
  CrossHostWorkspaceOptionsSchema,
} from "@getpaseo/protocol/cross-host-agent-bridge";
import { ConnectedCliAgentSchema } from "@getpaseo/protocol/connected-cli-agents";
import { z } from "zod";
import { ensureValidJson } from "../../../server/json-utils.js";
import type { PaseoToolDefinition } from "../../../server/agent/tools/types.js";
import type { CrossHostAgentBridge } from "../cross-host-agent-bridge/index.js";
import type { AgentProtectionGate } from "../../safety/agent-protections/index.js";
import type { ConnectedCliAgentService } from "../../providers/connected-cli-agents/index.js";
import {
  resolveSendableSourceFile,
  transferFileName,
} from "../../file-previews/file-transfer/index.js";

type Register = (
  name: string,
  config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
  handler: PaseoToolDefinition["handler"],
) => void;

/** The caller identity the bridge tools act for; resolved on every call. */
export interface CrossHostAgentToolCaller {
  id: string;
  workspaceId?: string;
  cwd?: string;
  provider: string;
  currentModeId?: string | null;
}

export interface CrossHostAgentToolsPort {
  bridge: Pick<CrossHostAgentBridge, "requestAgent">;
  connectedCliAgents?: Pick<ConnectedCliAgentService, "list">;
  resolveCaller: () => CrossHostAgentToolCaller | null | undefined;
  /** Enforces the calling agent's own tier before a request reaches the other computer. */
  assertMayCreate: (input: { provider: string; modeId?: string }) => void | Promise<void>;
  /** The Owner's agent protections; may add the settings the request must be sent with. */
  checkRequest?: AgentProtectionGate["checkCrossHostRequest"];
}

export interface CrossHostAgentToolsScope {
  callerAgentId?: string;
  scope: "agent" | "top-level";
}

/**
 * Amble cross-host agent and file-send tools. Registered only for an agent caller or an
 * agent manifest, and only when the host composed a cross-host bridge.
 */
export function registerCrossHostAgentToolsInScope(
  scope: CrossHostAgentToolsScope,
  port: CrossHostAgentToolsPort | undefined,
  registerTool: Register,
): void {
  if (!port || !(scope.callerAgentId || scope.scope === "agent")) return;
  const { callerAgentId } = scope;

  registerTool(
    "cross_host_agent",
    {
      title: "Cross-host agent",
      description:
        "Discover and collaborate with agents on connected computers. Start with operation discover (no IDs needed), then inspect likely candidates with includeContext true to identify who is already working on the task from recentMessages. Inspect with includePendingRequests true to read actual pending approvals and questions, including idle asynchronous questions or AGENT_MULTITASK_INPUT_PENDING; reading does not answer or approve them. To handle an authorized request, use operation respond with its exact permissionRequestId and an explicit response. Native action choices require their current selectedActionId; questions require complete answers. Never choose lasting permissions or interrupt without explicit user direction, and never retry an unknown response under a fresh requestId. Follow returned host/page cursors before concluding no match exists; resolve missing project IDs from workspace pages. Use a clear task match without asking the user for an agent ID; ask only when candidates remain ambiguous. For collaboration send with activeTurnBehavior steer; never interrupt running work without explicit user instruction. If no suitable agent exists and delegation is authorized, create an agent in the selected workspace, or use create_workspace first for isolation. Set provider, title and settings from the user's preferences. Reuse requestId after unknown outcomes to avoid duplicate creation.",
      inputSchema: {
        operation: CrossHostAgentOperationSchema,
        requestId: z
          .uuid()
          .optional()
          .describe(
            "Reuse the returned requestId after an unknown write result, including a permission response, to avoid duplicate effects.",
          ),
        serverId: z
          .string()
          .min(1)
          .max(100)
          .optional()
          .describe("Optional computer filter for discover; required for other operations."),
        projectId: z.string().min(1).max(100).optional(),
        workspaceId: z.string().min(1).max(100).optional(),
        agentId: z.string().min(1).max(100).optional(),
        prompt: z.string().min(1).max(16_384).optional(),
        provider: z.string().min(1).max(100).optional(),
        timeoutMs: z.number().int().min(1).max(30_000).optional(),
        limit: z.number().int().min(1).max(100).optional(),
        includeBackground: z.boolean().optional(),
        hostOffset: z.number().int().min(0).max(10000).optional(),
        workspaceCursor: z.string().min(1).max(4096).optional(),
        agentCursor: z.string().min(1).max(4096).optional(),
        settings: CrossHostAgentSettingsSchema.optional(),
        title: z.string().trim().min(1).max(200).optional(),
        activeTurnBehavior: z
          .enum(["steer", "interrupt"])
          .optional()
          .describe(
            "For send: steer collaborates without replacing the running turn; unsupported hosts refuse. Omitted behavior retains the legacy interrupt semantics.",
          ),
        includeContext: z
          .boolean()
          .optional()
          .describe(
            "For inspect: request bounded, redacted recent user and assistant messages for task matching.",
          ),
        includePendingRequests: z
          .boolean()
          .optional()
          .describe(
            "For inspect: read bounded, redacted pending tool approvals and structured questions, including asynchronous questions while the agent is idle. This does not answer or approve them. Check pendingRequestsTruncated and pendingRequestCount.",
          ),
        permissionRequestId: z
          .string()
          .min(1)
          .max(512)
          .optional()
          .describe(
            "For respond: exact current pending request ID returned by inspect; no prefix or all-requests selection.",
          ),
        response: CrossHostAgentPermissionResponseSchema.optional().describe(
          "For respond: an explicit allow/deny decision. Supply a current matching selectedActionId when choices exist, including plan/mode choices; lasting choices and interrupt require explicit user direction. Structured questions require complete updatedInput.answers keyed to current headers. No permission-rule patches or tool-input edits. A confirmed decision does not prove task completion; unknown outcomes require the same outer requestId, never a blind new retry.",
        ),
        workspaceOptions: CrossHostWorkspaceOptionsSchema.optional().describe(
          "For create_workspace: optional title, new branch name and base ref. workspaceId names an existing workspace in the approved target project; no source path is accepted.",
        ),
      },
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Handler inputs are schema-validated by the tool catalog.
    async (input: any) => {
      if (!callerAgentId) throw new Error("CROSS_HOST_CALLER_REQUIRED");
      const caller = port.resolveCaller();
      if (caller?.id !== callerAgentId || !caller.workspaceId)
        throw new Error("CROSS_HOST_CALLER_WORKSPACE_REQUIRED");
      // The receiving computer applies the settings as an owner-side request from this
      // computer, so the calling agent's own tier is enforced here, before forwarding.
      await port.assertMayCreate({
        provider: input.provider ?? caller.provider,
        modeId: input.settings?.modeId,
      });
      const request = port.checkRequest ? await port.checkRequest(input, caller) : input;
      const result = await port.bridge.requestAgent(
        CrossHostAgentRequestSchema.parse({
          ...request,
          requestId: input.requestId ?? randomUUID(),
        }),
        { agentId: callerAgentId, workspaceId: caller.workspaceId },
      );
      return { content: [], structuredContent: ensureValidJson(result) };
    },
  );

  registerTool(
    "send_file_to_computer",
    {
      title: "Send file to computer",
      description:
        "Send a file from this computer to another connected computer. Use cross_host_agent discover when you need the target project or workspace IDs. The file must be inside the current workspace or this computer's Downloads folder. The receiving computer saves it in its Downloads folder without overwriting an existing file, and its owner must allow Files from connected computers. Returns the saved path on the other computer.",
      inputSchema: {
        serverId: z.string().min(1).max(100).describe("Connected target computer."),
        projectId: z.string().min(1).max(100),
        workspaceId: z.string().min(1).max(100),
        path: z
          .string()
          .min(1)
          .max(4096)
          .describe(
            "Workspace-relative or absolute source file inside this agent's workspace or this computer's Downloads folder.",
          ),
        fileName: z
          .string()
          .trim()
          .min(1)
          .max(255)
          .optional()
          .describe("Optional name to use on the receiving computer."),
        requestId: z
          .uuid()
          .optional()
          .describe(
            "Reuse after an unknown outcome. A completed transfer is not repeated; a changed file or destination requires a new request.",
          ),
      },
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Handler inputs are schema-validated by the tool catalog.
    async (input: any) => {
      if (!callerAgentId) throw new Error("CROSS_HOST_CALLER_REQUIRED");
      const caller = port.resolveCaller();
      if (caller?.id !== callerAgentId || !caller.workspaceId || !caller.cwd)
        throw new Error("CROSS_HOST_CALLER_WORKSPACE_REQUIRED");
      const { resolved, info } = await resolveSendableSourceFile(caller.cwd, input.path);
      const result = await port.bridge.requestAgent(
        CrossHostAgentRequestSchema.parse({
          operation: "send_file",
          requestId: input.requestId ?? randomUUID(),
          serverId: input.serverId,
          projectId: input.projectId,
          workspaceId: input.workspaceId,
          sourcePath: resolved,
          fileName: transferFileName(input.fileName, basename(resolved)),
          size: info.size,
        }),
        { agentId: callerAgentId, workspaceId: caller.workspaceId },
      );
      return { content: [], structuredContent: ensureValidJson(result) };
    },
  );

  if (port.connectedCliAgents) {
    registerTool(
      "list_connected_cli_agents",
      {
        title: "List connected CLI work",
        description:
          "Read user-shared CLI work summaries in this agent's workspace. This does not grant control or expose transcripts.",
        inputSchema: {},
        outputSchema: { entries: z.array(ConnectedCliAgentSchema) },
      },
      async () => {
        if (!callerAgentId) throw new Error("CONNECTED_CLI_CALLER_REQUIRED");
        const caller = port.resolveCaller();
        if (caller?.id !== callerAgentId || !caller.workspaceId)
          throw new Error("CONNECTED_CLI_CALLER_WORKSPACE_REQUIRED");
        const entries = await port.connectedCliAgents!.list(caller.workspaceId);
        return { content: [], structuredContent: ensureValidJson({ entries }) };
      },
    );
  }
}
