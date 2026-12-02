import type { McpServerRegistry } from "@getpaseo/protocol/mcp-registry";

/**
 * The `mcp` part of a daemon config patch. `servers` adds or replaces the named tools and
 * `removeServers` removes them; every tool it does not name stays as it is.
 */
export interface McpConfigPatch {
  /** The protocol's `mcp` patch object is open to other keys. */
  [setting: string]: unknown;
  injectIntoAgents?: boolean;
  servers?: McpServerRegistry;
  removeServers?: string[];
}

/** The fields of an `mcp` patch the config store accepts, or nothing when it carries none. */
export function pickMcpConfigPatch(patch: McpConfigPatch | undefined): McpConfigPatch | undefined {
  const picked: McpConfigPatch = {
    ...(patch?.injectIntoAgents !== undefined ? { injectIntoAgents: patch.injectIntoAgents } : {}),
    ...(patch?.servers !== undefined ? { servers: patch.servers } : {}),
    ...(patch?.removeServers !== undefined ? { removeServers: patch.removeServers } : {}),
  };
  return Object.keys(picked).length > 0 ? picked : undefined;
}

/**
 * Turns a patch's additions and removals into the complete registry the store commits to
 * memory and to disk. An empty registry means no saved tools remain.
 */
export function resolveMcpConfigPatch<Patch extends { mcp?: McpConfigPatch }>(
  current: { servers?: McpServerRegistry } | undefined,
  patch: Patch,
): Patch {
  const { servers, removeServers, ...settings } = patch.mcp ?? {};
  if (servers === undefined && removeServers === undefined) return patch;
  const next: McpServerRegistry = { ...current?.servers };
  for (const name of removeServers ?? []) delete next[name];
  Object.assign(next, servers);
  return { ...patch, mcp: { ...settings, servers: next } };
}
