import { z } from "zod";
import type { AgentPermissionRequest, AgentRunOptions } from "../../agent-sdk-types.js";
import type { AmbleToolCatalog } from "../../tools/types.js";
import {
  addModelVisibleStructuredContent,
  serializeAmbleToolInputParameters,
} from "../../tools/paseo-tool-serialization.js";
import type { HarnessToolDefinition } from "./harness/vendor-client.js";
import type { HarnessWorkspaceToolResult } from "./harness/workspace-tools.js";

export const REMOTE_AMBLE_TOOLS_GUIDANCE =
  "Amble tools run on this execution computer through amble_tools and amble_call. Search or page amble_tools to discover the permitted catalog, then request the exact input schema by name before calling amble_call with that name and arguments. Use create_agents or create_agent for Amble-managed workers and list_profiles/list_models/get_orchestration for model selection. Follow this session's mode, approvals and current host authority.";

const discoverySchema = z
  .object({
    query: z.string().max(256).optional(),
    offset: z.number().int().nonnegative().optional(),
    name: z.string().min(1).max(256).optional(),
  })
  .strict();
const callSchema = z
  .object({
    name: z.string().min(1).max(256),
    arguments: z.record(z.string(), z.unknown()),
  })
  .strict();

// COMPAT(amble-tool-prefix): a saved or in-flight conversation may still name the `lyre_`
// tools; remove after 2027-04-26.
const LEGACY_TOOL_NAMES: Record<string, "amble_tools" | "amble_call"> = {
  lyre_tools: "amble_tools",
  lyre_call: "amble_call",
};

/** The current tool name for a current or legacy Amble catalog tool, otherwise null. */
export function canonicalRemoteAmbleToolName(name: string): "amble_tools" | "amble_call" | null {
  if (name === "amble_tools" || name === "amble_call") return name;
  return LEGACY_TOOL_NAMES[name] ?? null;
}

/** Keep the whole existing catalog reachable inside the 32-schema paired bound. */
export function createRemoteAmbleTools(options: {
  catalog: AmbleToolCatalog;
  authorize(actor?: AgentRunOptions["remoteExecutionActor"]): Promise<void>;
}) {
  const definitions: HarnessToolDefinition[] = [
    {
      name: "amble_tools",
      description:
        "Discover permitted Amble tools: search by query, page with offset, or provide name for its exact input schema.",
      parameters: z.toJSONSchema(discoverySchema),
    },
    {
      name: "amble_call",
      description:
        "Run a permitted Amble tool using its exact name and arguments from amble_tools. Requires approval in Build; unavailable in Plan.",
      parameters: z.toJSONSchema(callSchema),
    },
  ];
  const textResult = (content: string, isError?: boolean): HarnessWorkspaceToolResult => ({
    content,
    ...(isError ? { isError: true } : {}),
    detail: { type: "plain_text", text: content },
  });
  return {
    toolDefinitions: () => definitions,
    permissionIdentity(
      name: string,
      input: Record<string, unknown>,
    ): Pick<AgentPermissionRequest, "name" | "mcp" | "input"> | undefined {
      if (canonicalRemoteAmbleToolName(name) !== "amble_call") return undefined;
      const call = callSchema.parse(input);
      if (!options.catalog.getTool(call.name)) throw new Error("REMOTE_TOOL_UNSUPPORTED");
      return {
        name: call.name,
        mcp: { server: "amble", tool: call.name },
        input: call.arguments,
      };
    },
    async executeTool(
      name: string,
      input: Record<string, unknown>,
      assertActive?: () => void,
      actor?: AgentRunOptions["remoteExecutionActor"],
      signal?: AbortSignal,
    ): Promise<HarnessWorkspaceToolResult> {
      signal?.throwIfAborted();
      await options.authorize(actor);
      assertActive?.();
      signal?.throwIfAborted();
      const canonical = canonicalRemoteAmbleToolName(name);
      if (canonical === "amble_tools") {
        const { query = "", offset = 0, name: requested } = discoverySchema.parse(input);
        if (requested !== undefined) {
          const tool = options.catalog.getTool(requested);
          if (!tool) throw new Error("REMOTE_TOOL_UNSUPPORTED");
          return textResult(
            JSON.stringify({
              name: tool.name,
              description: tool.description,
              inputSchema: serializeAmbleToolInputParameters(tool),
            }),
          );
        }
        const matches = [...options.catalog.tools.values()].filter((tool) =>
          `${tool.name} ${tool.description}`.toLowerCase().includes(query.toLowerCase()),
        );
        const page = matches.slice(offset, offset + 20);
        return textResult(
          JSON.stringify({
            tools: page.map((tool) => ({
              name: tool.name,
              description: tool.description.slice(0, 400),
            })),
            ...(offset + page.length < matches.length ? { nextOffset: offset + page.length } : {}),
          }),
        );
      }
      if (canonical !== "amble_call") throw new Error("REMOTE_TOOL_UNSUPPORTED");
      const call = callSchema.parse(input);
      if (!options.catalog.getTool(call.name)) throw new Error("REMOTE_TOOL_UNSUPPORTED");
      const pendingResult = await options.catalog.executeTool(call.name, call.arguments, {
        signal,
      });
      await options.authorize(actor);
      assertActive?.();
      signal?.throwIfAborted();
      const result = addModelVisibleStructuredContent(pendingResult);
      const text = result.content
        .filter((part) => part.type === "text" && typeof part.text === "string")
        .map((part) => part.text)
        .join("\n");
      return textResult(
        text || JSON.stringify(result.structuredContent ?? result.content),
        result.isError,
      );
    },
  };
}
