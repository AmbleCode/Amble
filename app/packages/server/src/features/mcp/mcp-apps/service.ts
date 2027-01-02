import {
  createMcpAdmittedFetch,
  mcpAllowedPrivateHostsFromEnv,
  type McpNetworkPolicy,
} from "../../safety/mcp-network-admission/index.js";
import { ambleSwitchOff, isOutsideWork } from "../../safety/amble-permissions/index.js";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type {
  McpAppDeclaration,
  McpAppDocument,
  McpAppsErrorCode,
} from "@getpaseo/protocol/mcp-apps";
export type {
  McpAppDeclaration,
  McpAppDocument,
  McpAppsErrorCode,
} from "@getpaseo/protocol/mcp-apps";

export interface McpAppsScope {
  kind: "host-registry" | "project";
  sessionId: string;
  projectId?: string;
}
export class McpAppsError extends Error {
  constructor(public readonly code: McpAppsErrorCode) {
    super(code);
    this.name = "McpAppsError";
  }
}
export interface McpAppsDependencies {
  /** Additional explicit private/local hosts (plus LYRE_MCP_ALLOWED_PRIVATE_HOSTS). The configured server URL is always admitted for its own host:port. */
  network?: McpNetworkPolicy;
  /** Must check current developer/project grants, including revocation; never UI visibility. */
  authorize(scope: McpAppsScope): boolean;
  /** Resolve only from host-owned selected registry. revision changes on credential/config edits. */
  resolveServer(
    scope: McpAppsScope,
    name: string,
  ): { type: string; url?: string; headers?: Record<string, string>; revision: string } | undefined;
}
const MAX_BYTES = 512 * 1024;
const MAX_TOOLS = 128;
const TIMEOUT_MS = 10_000;
function validateScopeName(scope: McpAppsScope, name: string) {
  if (
    !scope.sessionId ||
    (scope.kind === "project" && !scope.projectId) ||
    !name ||
    name.length > 100
  )
    throw new McpAppsError("MCP_APPS_DENIED");
}
function qualifiedUrl(value: string) {
  const url = new URL(value);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new McpAppsError("MCP_APPS_UNSUPPORTED");
  return url;
}
function containsSecret(value: unknown, secrets: readonly string[]): boolean {
  if (typeof value === "string") return secrets.some((secret) => value.includes(secret));
  if (Array.isArray(value)) return value.some((entry) => containsSecret(entry, secrets));
  return (
    !!value &&
    typeof value === "object" &&
    Object.values(value).some((entry) => containsSecret(entry, secrets))
  );
}

function declarations(
  tools: Awaited<ReturnType<Client["listTools"]>>["tools"],
): McpAppDeclaration[] {
  if (tools.length > MAX_TOOLS) throw new McpAppsError("MCP_APPS_LIMIT");
  const result: McpAppDeclaration[] = [];
  for (const tool of tools) {
    const ui = tool._meta?.ui;
    if (!ui || typeof ui !== "object") continue;
    const uri = (ui as Record<string, unknown>).resourceUri;
    if (typeof uri !== "string" || !/^ui:\/\/[^\s]+$/.test(uri) || uri.length > 2048) continue;
    if (tool.name.length > 256) throw new McpAppsError("MCP_APPS_LIMIT");
    result.push({ toolName: tool.name, resourceUri: uri });
  }
  return result;
}

/** Short-lived reads only: no tool execution, provider runtime, durable handles or credential delivery. */
export function createMcpAppsService(deps: McpAppsDependencies) {
  const active = new Set<AbortController>();
  let disposed = false;
  async function run<T>(
    scope: McpAppsScope,
    name: string,
    action: (client: Client, check: () => void, signal: AbortSignal) => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    // The MCP SDK loads with the first connection, not with the daemon.
    const { Client: McpSdkClient } = await import("@modelcontextprotocol/sdk/client/index.js");
    const { StreamableHTTPClientTransport: HttpTransport } =
      await import("@modelcontextprotocol/sdk/client/streamableHttp.js");
    const deny = () => {
      if (disposed || signal?.aborted || !deps.authorize(scope))
        throw new McpAppsError("MCP_APPS_DENIED");
    };
    deny();
    validateScopeName(scope, name);
    const config = deps.resolveServer(scope, name);
    if (!config || config.type !== "http" || !config.url)
      throw new McpAppsError("MCP_APPS_UNSUPPORTED");
    const check = () => {
      deny();
      if (deps.resolveServer(scope, name)?.revision !== config.revision)
        throw new McpAppsError("MCP_APPS_DENIED");
    };
    if (active.size >= 4) throw new McpAppsError("MCP_APPS_LIMIT");
    const controller = new AbortController();
    const operationSignal = signal
      ? AbortSignal.any([controller.signal, signal])
      : controller.signal;
    active.add(controller);
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const client = new McpSdkClient(
      { name: "Amble read-only MCP Apps", version: "1.0.0" },
      {
        capabilities: {
          extensions: {
            "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] },
          },
        },
      },
    );
    const admittedFetch = createMcpAdmittedFetch({
      allowedPrivateHosts: mcpAllowedPrivateHostsFromEnv(process.env),
      // Never for a request from a device that is not the owner's.
      unrestricted: ambleSwitchOff() && !isOutsideWork(),
      ...deps.network,
      configuredUrls: [config.url],
    });
    let transport: StreamableHTTPClientTransport | undefined;
    try {
      const url = qualifiedUrl(config.url);
      // Bound bytes before SDK parsing. JSON-only is intentional; streaming/SSE remains unsupported.
      transport = new HttpTransport(url, {
        requestInit: { headers: config.headers },
        reconnectionOptions: {
          maxRetries: 0,
          initialReconnectionDelay: 1000,
          maxReconnectionDelay: 1000,
          reconnectionDelayGrowFactor: 1,
        },
        fetch: async (input, init) => {
          check();
          const response = await admittedFetch(input, {
            ...init,
            redirect: "error",
            signal: AbortSignal.any([operationSignal, ...(init?.signal ? [init.signal] : [])]),
          });
          check();
          if (response.status === 405 || response.status === 202 || response.status === 204) {
            await response.body?.cancel();
            return new Response(null, { status: response.status, headers: response.headers });
          }
          if (response.headers.get("content-type")?.includes("text/event-stream")) {
            await response.body?.cancel();
            throw new McpAppsError("MCP_APPS_UNSUPPORTED");
          }
          const reader = response.body?.getReader();
          let size = 0;
          const chunks: Uint8Array[] = [];
          try {
            while (true) {
              if (!reader) break;
              const part = await reader.read();
              check();
              if (part.done) break;
              size += part.value.byteLength;
              if (size > MAX_BYTES) throw new McpAppsError("MCP_APPS_LIMIT");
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
        },
      });
      await client.connect(transport, { signal: operationSignal, timeout: TIMEOUT_MS });
      check();
      const result = await action(client, check, operationSignal);
      check();
      const secrets = Object.values(config.headers ?? {}).flatMap((secret) => {
        const token = secret.replace(/^Bearer\s+/i, "");
        return token
          ? [secret, token, encodeURIComponent(token), Buffer.from(token).toString("base64")]
          : [];
      });
      if (containsSecret(result, secrets)) throw new McpAppsError("MCP_APPS_RESOURCE");
      return result;
    } catch (error) {
      if (error instanceof McpAppsError) throw error;
      check();
      throw new McpAppsError(controller.signal.aborted ? "MCP_APPS_LIMIT" : "MCP_APPS_CONNECTION");
    } finally {
      clearTimeout(timer);
      controller.abort();
      await client.close().catch(() => undefined);
      await transport?.close().catch(() => undefined);
      active.delete(controller);
    }
  }
  return {
    list(scope: McpAppsScope, serverName: string, signal?: AbortSignal) {
      return run(
        scope,
        serverName,
        async (client, check, requestSignal) => {
          const result = await client.listTools(undefined, {
            signal: requestSignal,
            timeout: TIMEOUT_MS,
          });
          check();
          if (result.nextCursor) throw new McpAppsError("MCP_APPS_LIMIT");
          return declarations(result.tools);
        },
        signal,
      );
    },
    read(
      scope: McpAppsScope,
      serverName: string,
      toolName: string,
      resourceUri: string,
      signal?: AbortSignal,
    ) {
      return run(
        scope,
        serverName,
        async (client, check, requestSignal): Promise<McpAppDocument> => {
          const tools = await client.listTools(undefined, {
            signal: requestSignal,
            timeout: TIMEOUT_MS,
          });
          check();
          if (tools.nextCursor) throw new McpAppsError("MCP_APPS_LIMIT");
          const declaration = declarations(tools.tools).find(
            (item) => item.toolName === toolName && item.resourceUri === resourceUri,
          );
          if (!declaration) throw new McpAppsError("MCP_APPS_UNDECLARED");
          const result = await client.readResource(
            { uri: declaration.resourceUri },
            { signal: requestSignal, timeout: TIMEOUT_MS },
          );
          check();
          if (result.contents.length !== 1) throw new McpAppsError("MCP_APPS_RESOURCE");
          const content = result.contents[0]!;
          if (
            content.uri !== resourceUri ||
            content.mimeType !== "text/html;profile=mcp-app" ||
            !("text" in content)
          )
            throw new McpAppsError("MCP_APPS_RESOURCE");
          if (Buffer.byteLength(content.text, "utf8") > 256 * 1024)
            throw new McpAppsError("MCP_APPS_LIMIT");
          // Raw metadata (permissions, CSP domains, credentials) never reaches the client.
          return {
            ...declaration,
            serverName,
            html: content.text,
            mimeType: "text/html;profile=mcp-app",
            provenance: "tools/list → resources/read",
          };
        },
        signal,
      );
    },
    /** Composition owner calls on disconnect, project switch, revocation and shutdown. */
    dispose() {
      disposed = true;
      for (const controller of active) controller.abort();
    },
  };
}
