// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import { McpServerRegistrySchema, type McpServerRegistry } from "@getpaseo/protocol/mcp-registry";
import {
  AMBLE_MCP_SERVER_NAME,
  isAmbleMcpServerName,
} from "@getpaseo/protocol/tool-name-normalization";

/**
 * The name the daemon injects for its own agent tool endpoint. A host registry
 * entry may not newly claim it. Existing explicit connections keep their names
 * and endpoints; a collision makes built-in MCP unavailable, not permission to
 * replace or silently discard a saved connection.
 */
export const RESERVED_MCP_SERVER_NAME = AMBLE_MCP_SERVER_NAME;

export interface McpLaunchProjection {
  externalServers: Record<string, McpServerConfig>;
  runtimeServers: Record<string, McpServerConfig>;
  unresolvedNames: string[];
}

// Process-local ownership evidence, not serialized configuration or an authority
// grant. Only a current host/request declaration or the runtime factory records it.
// Weak identity retires the evidence with the configuration object itself.
const origins = new WeakMap<McpServerConfig, "external" | "runtime">();

export function declareExternalMcpServers(
  servers: Readonly<Record<string, McpServerConfig>> | undefined,
): void {
  for (const server of Object.values(servers ?? {})) {
    // A caller cannot turn an actual run credential into a persistent external one.
    if (origins.get(server) !== "runtime") origins.set(server, "external");
  }
}

/** Called only for a new server object constructed by the host runtime factory. */
export function declareRuntimeMcpServer<T extends McpServerConfig>(server: T): T {
  if (origins.has(server)) throw new Error("INVALID_CONFIG: MCP runtime origin is unavailable.");
  origins.set(server, "runtime");
  return server;
}

export function projectMcpServers(
  servers: Readonly<Record<string, McpServerConfig>> | undefined,
): McpLaunchProjection {
  const projection: McpLaunchProjection = {
    externalServers: Object.create(null) as Record<string, McpServerConfig>,
    runtimeServers: Object.create(null) as Record<string, McpServerConfig>,
    unresolvedNames: [],
  };
  for (const [name, server] of Object.entries(servers ?? {})) {
    const origin = origins.get(server);
    if (origin === "external") projection.externalServers[name] = server;
    else if (origin === "runtime") projection.runtimeServers[name] = server;
    else projection.unresolvedNames.push(name);
  }
  return projection;
}

export type McpRegistryValidation =
  | { ok: true; servers: McpServerRegistry }
  | { ok: false; reason: "reserved-name" | "invalid"; name: string };

/**
 * Validate a registry before it is persisted. The schema is the authority for
 * shape; this adds only the rules a schema cannot express.
 */
export function validateMcpServerRegistry(input: McpServerRegistry): McpRegistryValidation {
  for (const [name, server] of Object.entries(input)) {
    if (isAmbleMcpServerName(name)) return { ok: false, reason: "reserved-name", name };
    const parsed = McpServerRegistrySchema.safeParse({ [name]: server });
    if (!parsed.success) return { ok: false, reason: "invalid", name };
    const patterns = [...(server.toolFilter?.include ?? []), ...(server.toolFilter?.exclude ?? [])];
    if (patterns.some((pattern) => /\s/.test(pattern))) {
      return { ok: false, reason: "invalid", name };
    }
  }
  return { ok: true, servers: input };
}

/**
 * Names of the external servers a launch configuration will actually carry: the
 * host registry plus whatever the agent request added, minus the daemon's own
 * runtime endpoint. Only actual factory provenance exempts that endpoint from
 * the provider-MCP check. An external or unknown connection keeps counting even
 * if its name is `amble`, `lyre` or `paseo`.
 */
export function externalMcpServerNames(
  config: { mcpServers?: Record<string, McpServerConfig> },
  projection = projectMcpServers(config.mcpServers),
): string[] {
  // An unknown connection is never exempted from provider support by its name.
  return Object.keys(config.mcpServers ?? {}).filter(
    (name) => projection.runtimeServers[name] !== config.mcpServers?.[name],
  );
}

/**
 * Merge the host registry into a launch configuration.
 *
 * Precedence is deliberate: a server named in the agent's own request is more
 * specific than a host-wide default, so the request wins. The registry is applied
 * to the launch config only and never to the stored config — a per-agent snapshot
 * of a host-wide setting would freeze whatever the registry held when the agent
 * was created and would never see a later edit.
 */
export function withHostMcpServers<
  T extends { mcpServers?: Record<string, McpServerConfig> },
>(params: { config: T; servers: McpServerRegistry | undefined }): T {
  const { servers } = params;
  // This boundary receives actual host settings and a prepared current request,
  // never provider-handle metadata. Reserved-name rejection applies to new writes;
  // existing explicit settings are preserved without rewriting their keys.
  declareExternalMcpServers(servers);
  declareExternalMcpServers(params.config.mcpServers);
  if (!servers || Object.keys(servers).length === 0) return params.config;

  const merged: Record<string, McpServerConfig> = {};
  for (const [name, server] of Object.entries(servers)) {
    merged[name] = server;
  }
  for (const [name, server] of Object.entries(params.config.mcpServers ?? {})) {
    merged[name] = server;
  }

  // A registry that held nothing usable must leave the key absent rather than
  // setting an empty map: providers normalize the two differently.
  if (Object.keys(merged).length === 0) return params.config;
  return { ...params.config, mcpServers: merged };
}
