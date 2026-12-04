// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { z } from "zod";
import type { Logger } from "pino";
import { SongComputerActionSchema } from "@getpaseo/protocol/song-computer";
import type { DaemonPermission } from "@getpaseo/protocol/messages";
import {
  COMPUTER_REQUEST_APP_ACCESS_TOOL,
  COMPUTER_USE_TOOL_NAMES,
} from "../../../features/safety/computer-use/index.js";
import type { ProviderPaseoToolsPolicy } from "@getpaseo/protocol/provider-config";
import type { AgentManager } from "../agent-manager.js";
import { isPaseoToolEnabled } from "../paseo-tool-policy.js";
import type { PaseoToolDefinition } from "./types.js";
import { addModelVisibleStructuredContent } from "./paseo-tool-serialization.js";

const RESERVED_BUILTIN_TOOL_NAMES: ReadonlySet<string> = new Set([
  ...COMPUTER_USE_TOOL_NAMES,
  COMPUTER_REQUEST_APP_ACCESS_TOOL,
  ...SongComputerActionSchema.options.map((schema) => `music_browser_${schema.shape.action.value}`),
  // COMPAT(musicBrowserRename): former Music browser names stay reserved so a plugin cannot reuse them. Remove after 2027-02-01.
  ...SongComputerActionSchema.options.map((schema) => `computer_${schema.shape.action.value}`),
]);

/** Built-in families a plugin may never define, whether or not the feature is enabled now. */
export function isReservedBuiltinToolName(name: string): boolean {
  return RESERVED_BUILTIN_TOOL_NAMES.has(name);
}

const PLUGIN_TOOL_PERMISSION: DaemonPermission = "workspace.write";

export function registerPluginTools(options: {
  agentManager: AgentManager;
  callerAgentId?: string;
  scope: "agent" | "top-level";
  toolsEnabled?: boolean;
  allowedPermissions?: ReadonlySet<DaemonPermission>;
  tools: Map<string, PaseoToolDefinition>;
  builtinNames: Set<string>;
  policy?: ProviderPaseoToolsPolicy;
  logger?: Pick<Logger, "error">;
}): void {
  const {
    agentManager,
    callerAgentId,
    scope,
    toolsEnabled = true,
    allowedPermissions,
    tools,
    builtinNames,
    policy,
    logger,
  } = options;
  if (scope !== "agent" || !callerAgentId || !toolsEnabled) return;
  if (allowedPermissions && !allowedPermissions.has(PLUGIN_TOOL_PERMISSION)) return;
  for (const tool of agentManager.getPluginTools(callerAgentId)) {
    if (isReservedBuiltinToolName(tool.name)) {
      logger?.error(
        { code: "PLUGIN_TOOL_RESERVED_NAME", name: tool.name, pluginId: tool.pluginId },
        `Plugin ${tool.pluginId} tool ${tool.name} skipped: the name belongs to a reserved built-in tool family`,
      );
      continue;
    }
    if (builtinNames.has(tool.name)) {
      throw new Error(
        `Agent tool ${tool.name} from plugin ${tool.pluginId} collides with Amble tool ${tool.name}`,
      );
    }
    if (!isPaseoToolEnabled(policy, tool.name)) continue;
    tools.set(tool.name, {
      name: tool.name,
      title: tool.title,
      description: tool.description,
      group: "plugin",
      scope: "agent",
      permission: PLUGIN_TOOL_PERMISSION,
      inputSchema: z.fromJSONSchema(tool.inputSchema),
      async handler(input, { signal }) {
        const result = await agentManager.executePluginTool({
          pluginId: tool.pluginId,
          toolName: tool.name,
          agentId: callerAgentId,
          input,
          signal,
        });
        return addModelVisibleStructuredContent({
          content: result.text === undefined ? [] : [{ type: "text", text: result.text }],
          structuredContent: result.structuredContent,
          isError: result.isError,
        });
      },
    });
  }
}
