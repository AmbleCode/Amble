// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type {
  CallToolResult,
  McpServer,
  ServerContext,
  StandardSchemaWithJSON,
} from "@modelcontextprotocol/server";

import { addModelVisibleStructuredContent } from "./tools/paseo-tool-serialization.js";
import { hideBotBrowserToolsFromOrdinaryAgent } from "../../features/agent-session/bots/computer-actions/index.js";
import { hideDisabledMemoryTools } from "../../features/agent-tools/host-memory/index.js";
import { createAmbleToolCatalog, type AmbleToolHostDependencies } from "./tools/paseo-tools.js";
import type { AmbleToolCatalog, AmbleToolResult } from "./tools/types.js";

export type AgentMcpServerOptions = AmbleToolHostDependencies;

type McpToolContext = ServerContext;

function toMcpToolResult(result: AmbleToolResult): CallToolResult {
  const modelVisibleResult = addModelVisibleStructuredContent(result);
  return {
    content: modelVisibleResult.content as CallToolResult["content"],
    ...(modelVisibleResult.structuredContent !== undefined
      ? {
          structuredContent:
            modelVisibleResult.structuredContent as CallToolResult["structuredContent"],
        }
      : {}),
    ...(modelVisibleResult.isError !== undefined ? { isError: modelVisibleResult.isError } : {}),
  };
}

function createProgressNotifier(context?: McpToolContext): (() => void) | undefined {
  const progressToken = context?.mcpReq?._meta?.progressToken;
  if (progressToken === undefined) {
    return undefined;
  }
  let progress = 0;
  return () => {
    progress += 1;
    void context!.mcpReq
      .notify({ method: "notifications/progress", params: { progressToken, progress } })
      .catch(() => {});
  };
}

/** Apply the same caller filters to native bridges and HTTP MCP. */
export async function createAgentToolCatalog(
  options: AgentMcpServerOptions,
): Promise<AmbleToolCatalog> {
  const browserFiltered = await hideBotBrowserToolsFromOrdinaryAgent(
    createAmbleToolCatalog(options),
    options.botComputer,
    options.callerAgentId,
  );
  // Hide host memory tools from callers whose memory/search switches are off (ordinary agents by default).
  return hideDisabledMemoryTools(
    browserFiltered,
    options.hostMemory && typeof options.agentManager.memoryForAgent === "function"
      ? (id) => options.agentManager.memoryForAgent(id)
      : undefined,
    options.callerAgentId,
  );
}

export async function createAgentMcpServer(options: AgentMcpServerOptions): Promise<McpServer> {
  const catalog = await createAgentToolCatalog(options);
  return createAmbleMcpServer(catalog, { name: "agent-mcp", version: "2.0.0" });
}

/** An MCP server that serves exactly the tools in `catalog`, even when it has none. */
export async function createAmbleMcpServer(
  catalog: AmbleToolCatalog,
  info: { name: string; version: string },
): Promise<McpServer> {
  const { McpServer } = await import("@modelcontextprotocol/server");
  // Declaring the capability up front keeps tools/list answering with an empty list.
  const server = new McpServer(info, { capabilities: { tools: {} } });

  for (const tool of catalog.tools.values()) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        // Amble declares tool schemas through the `zod` root entry; the SDK types
        // its input schema through the `zod/v4` core entry. Both are the same zod
        // runtime, but the two entry points carry distinct type identities, so a
        // single narrowing cast is required at this boundary.
        inputSchema: tool.inputSchema as StandardSchemaWithJSON,
      },
      async (args: unknown, context?: McpToolContext) =>
        toMcpToolResult(
          await catalog.executeTool(tool.name, args, {
            signal: context?.mcpReq?.signal,
            notifyProgress: createProgressNotifier(context),
          }),
        ),
    );
  }

  return server;
}
