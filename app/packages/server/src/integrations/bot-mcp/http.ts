import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import type { BotConnectionContentResult } from "@getpaseo/protocol/bot-connections";
import { withBotsHttpClient, type BotsMcpAuthorize } from "./sources.js";
import { botsMcpContent } from "./content.js";

export { boundedResponse } from "./response.js";

/** One tools/call POST maximum. Current authorization precedes every SDK request. */
export async function callBotsHttpTool(
  config: McpServerConfig,
  name: string,
  args: Record<string, unknown>,
  check: () => void,
  signal: AbortSignal,
  authorize?: BotsMcpAuthorize,
): Promise<BotConnectionContentResult> {
  return withBotsHttpClient(
    config,
    check,
    signal,
    ["tools/call"],
    async (client) => {
      const { CallToolResultSchema } = await import("@modelcontextprotocol/sdk/types.js");
      const result = CallToolResultSchema.parse(
        await client.callTool({ name, arguments: args }, undefined, { signal, timeout: 30000 }),
      );
      check();
      return botsMcpContent(result, config);
    },
    authorize,
  );
}
