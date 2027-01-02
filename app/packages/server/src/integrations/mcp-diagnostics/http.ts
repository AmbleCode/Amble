import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  createMcpAdmittedFetch,
  mcpAllowedPrivateHostsFromEnv,
  type McpNetworkPolicy,
} from "../../features/safety/mcp-network-admission/index.js";
import { ambleSwitchOff, isOutsideWork } from "../../features/safety/amble-permissions/index.js";
import type { ToolDiagnosticCode } from "@getpaseo/protocol/tool-connection-diagnostics";

export class McpDiagnosticTransportError extends Error {
  constructor(public readonly code: ToolDiagnosticCode) {
    super(code);
    this.name = "McpDiagnosticTransportError";
  }
}
const fail = (code: ToolDiagnosticCode): never => {
  throw new McpDiagnosticTransportError(code);
};
function qualify(value: string) {
  try {
    const url = new URL(value);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      return fail("TOOL_DIAGNOSTICS_UNSUPPORTED");
    return url;
  } catch {
    return fail("TOOL_DIAGNOSTICS_UNSUPPORTED");
  }
}
async function boundedResponse(
  response: Response,
  check: () => void,
  remaining: { bytes: number },
) {
  if (response.status === 401 || response.status === 403) {
    await response.body?.cancel();
    return fail("TOOL_DIAGNOSTICS_AUTHENTICATION");
  }
  if ([202, 204, 405].includes(response.status)) {
    await response.body?.cancel();
    return new Response(null, { status: response.status, headers: response.headers });
  }
  if (response.headers.get("content-type")?.includes("text/event-stream")) {
    await response.body?.cancel();
    return fail("TOOL_DIAGNOSTICS_UNSUPPORTED");
  }
  if (!response.ok) {
    await response.body?.cancel();
    return fail("TOOL_DIAGNOSTICS_TRANSPORT");
  }
  const reader = response.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader?.read();
      check();
      if (!part || part.done) break;
      size += part.value.byteLength;
      remaining.bytes -= part.value.byteLength;
      if (size > 256 * 1024 || remaining.bytes < 0) return fail("TOOL_DIAGNOSTICS_LIMIT");
      chunks.push(part.value);
    }
  } finally {
    await reader?.cancel();
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return new Response(body, { status: response.status, headers: response.headers });
}

/** Only SDK initialize and bounded tools/list. No process creation, tool calls or auth flow. */
export async function readHttpToolCatalog(
  config: { url: string; headers?: Record<string, string> },
  check: () => void,
  signal: AbortSignal,
  network: McpNetworkPolicy = {},
) {
  // The MCP SDK loads with the first connection, not with the daemon.
  const { Client: McpSdkClient } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { StreamableHTTPClientTransport } =
    await import("@modelcontextprotocol/sdk/client/streamableHttp.js");
  const admittedFetch = createMcpAdmittedFetch({
    allowedPrivateHosts: mcpAllowedPrivateHostsFromEnv(process.env),
    // Never for a request from a device that is not the owner's.
    unrestricted: ambleSwitchOff() && !isOutsideWork(),
    ...network,
    configuredUrls: [config.url],
  });
  const url = qualify(config.url);
  const remaining = { bytes: 512 * 1024 };
  let requests = 0;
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
      if (++requests > 10) return fail("TOOL_DIAGNOSTICS_LIMIT");
      const combined = AbortSignal.any([signal, ...(init?.signal ? [init.signal] : [])]);
      let response: Response;
      try {
        response = await admittedFetch(input, { ...init, redirect: "error", signal: combined });
      } catch {
        check();
        return fail("TOOL_DIAGNOSTICS_TRANSPORT");
      }
      check();
      return boundedResponse(response, check, remaining);
    },
  });
  const client = new McpSdkClient(
    { name: "Amble reviewed tool diagnosis", version: "1.0.0" },
    { capabilities: {} },
  );
  const tools: Awaited<ReturnType<Client["listTools"]>>["tools"] = [];
  const cursors = new Set<string>();
  let cursor: string | undefined;
  let partial = false;
  try {
    await client.connect(transport, { signal, timeout: 8000 });
    check();
    if (!client.getServerCapabilities()?.tools) return fail("TOOL_DIAGNOSTICS_UNSUPPORTED");
    for (let page = 0; page < 4; page++) {
      const result = await client.listTools(cursor ? { cursor } : undefined, {
        signal,
        timeout: 8000,
      });
      check();
      const room = 128 - tools.length;
      tools.push(...result.tools.slice(0, room));
      cursor = result.nextCursor;
      partial ||= result.tools.length > room;
      if (!cursor && result.tools.length <= 128 && tools.length < 128) break;
      if (tools.length >= 128) {
        partial ||= !!cursor || result.tools.length > 128;
        break;
      }
      if (!cursor) break;
      if (cursors.has(cursor) || cursor.length > 2048) {
        partial = true;
        break;
      }
      cursors.add(cursor);
      if (page === 3) partial = true;
    }
    return { tools, partial };
  } finally {
    await client.close().catch(() => undefined);
    await transport.close().catch(() => undefined);
  }
}
