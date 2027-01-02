import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  createMcpAdmittedFetch,
  mcpAllowedPrivateHostsFromEnv,
  type McpNetworkPolicy,
} from "../../features/safety/mcp-network-admission/index.js";
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import type { BotConnectionCapabilities } from "@getpaseo/protocol/bot-connections";
import { boundedResponse } from "./http.js";
import { botsMcpContent } from "./content.js";

export type BotsMcpAuthorize = () => Promise<void | (() => void)>;

export function botsMcpCapabilities(config: McpServerConfig): BotConnectionCapabilities {
  let supported = false;
  try {
    const url = config.type === "http" ? new URL(config.url) : null;
    supported =
      !!url &&
      ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash;
  } catch {
    /* Invalid registered configuration remains unavailable. */
  }
  return {
    status: supported ? "supported" : "unsupported",
    auth: supported ? "registered-headers" : "unqualified",
    tools: supported,
    resources: supported,
    structuredContent: supported,
    resourceTemplates: false,
    subscriptions: false,
    oauth: false,
    scope: "exact-operation",
    code: supported ? null : "BOT_CONNECTIONS_UNSUPPORTED",
  };
}

/** Registered endpoint only; bounded SDK methods, no redirects/auth flow/process launch/retries. */
export async function withBotsHttpClient<T>(
  config: McpServerConfig,
  check: () => void,
  signal: AbortSignal,
  methods: readonly string[],
  run: (client: Client) => Promise<T>,
  authorize?: BotsMcpAuthorize,
  network: McpNetworkPolicy = {},
): Promise<T> {
  if (config.type !== "http" || botsMcpCapabilities(config).status !== "supported")
    throw new Error("BOT_CONNECTIONS_UNSUPPORTED");
  // The MCP SDK loads with the first connection, not with the daemon.
  const { Client: McpSdkClient } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { StreamableHTTPClientTransport } =
    await import("@modelcontextprotocol/sdk/client/streamableHttp.js");
  const url = new URL(config.url);
  const admittedFetch = createMcpAdmittedFetch({
    allowedPrivateHosts: mcpAllowedPrivateHostsFromEnv(process.env),
    ...network,
    configuredUrls: [config.url],
  });
  let requests = 0;
  let effects = 0;
  const budget = { bytes: 0 };
  const checkProof = (guard: void | (() => void)) => {
    if (guard) guard();
    else check();
    if (signal.aborted) throw new Error("BOT_CONNECTIONS_DENIED");
  };
  const current = async () => {
    // A fresh async proof may replace a legitimately retired receipt-write epoch.
    if (!authorize) check();
    if (signal.aborted) throw new Error("BOT_CONNECTIONS_DENIED");
    const guard = await authorize?.();
    checkProof(guard);
    return guard;
  };
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: { headers: config.headers },
    reconnectionOptions: {
      maxRetries: 0,
      initialReconnectionDelay: 1000,
      maxReconnectionDelay: 1000,
      reconnectionDelayGrowFactor: 1,
    },
    fetch: async (input, init) => {
      const sendGuard = await current();
      const address = input instanceof Request ? input.url : String(input);
      if (address !== url.href || ++requests > 14) throw new Error("BOT_CONNECTIONS_LIMIT");
      if (init?.body) {
        if (typeof init.body !== "string") throw new Error("BOT_CONNECTIONS_UNSUPPORTED");
        const message = JSON.parse(init.body);
        if (
          message.method &&
          !["initialize", "notifications/initialized", ...methods].includes(message.method)
        )
          throw new Error("BOT_CONNECTIONS_UNSUPPORTED");
        if (["tools/call", "resources/read"].includes(message.method) && ++effects > 1)
          throw new Error("BOT_CONNECTIONS_UNKNOWN");
      }
      // current() may resolve before a queued revoke/config change. Fence the actual send.
      checkProof(sendGuard);
      const response = await admittedFetch(input, {
        ...init,
        redirect: "error",
        signal: AbortSignal.any([signal, ...(init?.signal ? [init.signal] : [])]),
      });
      try {
        const responseGuard = await current();
        return await boundedResponse(response, () => checkProof(responseGuard), budget);
      } catch (error) {
        await response.body?.cancel().catch(() => undefined);
        throw error;
      }
    },
  });
  const client = new McpSdkClient(
    { name: "Amble Bots reviewed sources", version: "1.0.0" },
    { capabilities: {} },
  );
  try {
    await current();
    await client.connect(transport, { signal, timeout: 8000 });
    await current();
    const result = await run(client);
    await current();
    return result;
  } finally {
    await client.close().catch(() => undefined);
    await transport.close().catch(() => undefined);
  }
}

export async function discoverBotsHttpSources(
  config: McpServerConfig,
  check: () => void,
  signal: AbortSignal,
  authorize?: BotsMcpAuthorize,
  network?: McpNetworkPolicy,
) {
  return withBotsHttpClient(
    config,
    check,
    signal,
    ["tools/list", "resources/list"],
    async (client) => {
      const tools: Awaited<ReturnType<Client["listTools"]>>["tools"] = [];
      const resources: Awaited<ReturnType<Client["listResources"]>>["resources"] = [];
      let partial = false;
      const capabilities = client.getServerCapabilities();
      for (const kind of ["tools", "resources"] as const) {
        if (!capabilities?.[kind]) continue;
        let cursor: string | undefined;
        const seen = new Set<string>();
        for (let page = 0; page < 4; page++) {
          check();
          const params = cursor ? { cursor } : undefined;
          const options = { signal, timeout: 8000 };
          const result:
            | { kind: "tools"; value: Awaited<ReturnType<Client["listTools"]>> }
            | { kind: "resources"; value: Awaited<ReturnType<Client["listResources"]>> } =
            kind === "tools"
              ? { kind: "tools", value: await client.listTools(params, options) }
              : { kind: "resources", value: await client.listResources(params, options) };
          const items = result.kind === "tools" ? result.value.tools : result.value.resources;
          const list = kind === "tools" ? tools : resources;
          const room = 128 - list.length;
          if (result.kind === "tools") tools.push(...result.value.tools.slice(0, room));
          else resources.push(...result.value.resources.slice(0, room));
          partial ||= items.length > room;
          cursor = result.value.nextCursor;
          if (!cursor) break;
          if (list.length >= 128 || page === 3 || cursor.length > 2048 || seen.has(cursor)) {
            partial = true;
            break;
          }
          seen.add(cursor);
        }
      }
      return { tools, resources, partial };
    },
    authorize,
    network,
  );
}

export async function readBotsHttpResource(
  config: McpServerConfig,
  uri: string,
  check: () => void,
  signal: AbortSignal,
  authorize?: BotsMcpAuthorize,
  network?: McpNetworkPolicy,
) {
  return withBotsHttpClient(
    config,
    check,
    signal,
    ["resources/read"],
    async (client) => {
      const result = await client.readResource({ uri }, { signal, timeout: 30000 });
      // A server cannot widen one reviewed URI into another resource's outgoing content.
      if (result.contents.some((part) => part.uri !== uri))
        throw new Error("BOT_CONNECTIONS_DENIED");
      return botsMcpContent(
        {
          content: result.contents.map((part) =>
            "text" in part ? { type: "text", text: part.text } : { type: "blob" },
          ),
        },
        config,
        network?.unrestricted,
      );
    },
    authorize,
    network,
  );
}
