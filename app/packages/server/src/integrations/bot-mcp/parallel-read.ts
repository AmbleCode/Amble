import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import { boundedResponse } from "./http.js";
import { redactBotsSecrets, botsJson } from "./validation.js";

/** Registered fixed-endpoint public reads. No OAuth, redirects, retries or arbitrary MCP tools. */
export async function callBotsParallelReadTool(
  config: McpServerConfig,
  name: "web_search" | "web_fetch",
  args: Record<string, unknown>,
  assertCurrent: () => void,
  signal: AbortSignal,
  authorize?: () => Promise<void>,
): Promise<unknown> {
  const check = () => {
    assertCurrent();
    if (signal.aborted) throw new Error("BOT_RESEARCH_CANCELLED");
  };
  check();
  if (authorize) await authorize();
  check();
  if (
    config.type !== "http" ||
    config.url !== "https://search.parallel.ai/mcp" ||
    !["web_search", "web_fetch"].includes(name)
  )
    throw new Error("BOT_RESEARCH_SEARCH_UNAVAILABLE");
  // The MCP SDK loads with the first connection, not with the daemon.
  const { Client: McpSdkClient } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { StreamableHTTPClientTransport } =
    await import("@modelcontextprotocol/sdk/client/streamableHttp.js");
  const { CallToolResultSchema } = await import("@modelcontextprotocol/sdk/types.js");
  check();
  const url = new URL(config.url);
  let requests = 0;
  let calls = 0;
  const budget = { bytes: 0 };
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: { headers: config.headers },
    reconnectionOptions: {
      maxRetries: 0,
      initialReconnectionDelay: 1000,
      maxReconnectionDelay: 1000,
      reconnectionDelayGrowFactor: 1,
    },
    fetch: async (input, init) => {
      check();
      if (authorize) await authorize();
      check();
      const address = input instanceof Request ? input.url : String(input);
      if (address !== url.href || ++requests > 10) throw new Error("BOT_RESEARCH_SOURCE_FAILED");
      if (init?.body) {
        if (typeof init.body !== "string") throw new Error("BOT_RESEARCH_SOURCE_FAILED");
        const message = JSON.parse(init.body);
        if (message.method === "tools/call" && ++calls > 1)
          throw new Error("BOT_RESEARCH_SOURCE_FAILED");
      }
      const response = await fetch(input, {
        ...init,
        redirect: "error",
        signal: AbortSignal.any([signal, ...(init?.signal ? [init.signal] : [])]),
      });
      try {
        check();
        if (authorize) await authorize();
        check();
        return await boundedResponse(response, check, budget);
      } catch (error) {
        await response.body?.cancel().catch(() => undefined);
        throw error;
      }
    },
  });
  const client = new McpSdkClient(
    { name: "Amble Bots public research", version: "1.0.0" },
    { capabilities: {} },
  );
  try {
    await client.connect(transport, { signal, timeout: 8000 });
    check();
    if (authorize) await authorize();
    check();
    const result = CallToolResultSchema.parse(
      await client.callTool({ name, arguments: args }, undefined, { signal, timeout: 30000 }),
    );
    check();
    if (authorize) await authorize();
    check();
    if (result.isError) throw new Error("BOT_RESEARCH_SOURCE_FAILED");
    const raw =
      result.structuredContent ??
      JSON.parse(
        result.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("\n"),
      );
    // Reject oversized output; truncating JSON would make successful partial data appear corrupt.
    const safe = redactBotsSecrets(botsJson(raw, 128 * 1024), config);
    check();
    return JSON.parse(safe);
  } catch (error) {
    check();
    if (error instanceof Error && /^BOT_RESEARCH_[A-Z_]+$/.test(error.message)) throw error;
    throw new Error("BOT_RESEARCH_SOURCE_FAILED", { cause: error });
  } finally {
    await client.close().catch(() => undefined);
    await transport.close().catch(() => undefined);
  }
}
