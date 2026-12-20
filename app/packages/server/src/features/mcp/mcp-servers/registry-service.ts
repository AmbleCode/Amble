// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import {
  McpServerRegistrySchema,
  type McpServerRegistry,
  type McpToolFilter,
} from "@getpaseo/protocol/mcp-registry";

import {
  RESERVED_MCP_SERVER_NAME,
  externalMcpServerNames,
  validateMcpServerRegistry,
  withHostMcpServers,
} from "./registry.js";

/**
 * Placeholder shown in place of a stored secret. The real value never leaves the
 * host: a client that sends this back unchanged keeps what is stored, so editing a
 * server cannot silently blank a token.
 */
export const SAVED_SECRET_PLACEHOLDER = "•••• (saved)";

export type McpServerTransport = "stdio" | "http" | "sse";

export interface McpServerSummary {
  name: string;
  transport: McpServerTransport;
  /** The command line, for a local server. Arguments are shown, never env values. */
  command: string | null;
  /** Host only, for a remote server. The row subtitle shows this and nothing more. */
  host: string | null;
  /** Full remote URL without `user:password@`, so an edit round-trips. */
  url: string | null;
  alwaysLoad: boolean;
  /** Per-server include/exclude tool-name patterns, omitted when no filter is saved. */
  toolFilter?: McpToolFilter;
  /** Secret variable or header names, with values masked. */
  secretNames: string[];
  envNames: string[];
  headerNames: string[];
}

export interface McpRegistrySnapshot {
  servers: McpServerSummary[];
}

function transportOf(server: McpServerConfig): McpServerTransport {
  return server.type;
}

/** Secret values of whichever transport the server uses. */
function secretValuesOf(server: McpServerConfig): string[] {
  if (server.type === "stdio") return Object.values(server.env ?? {});
  return Object.values(server.headers ?? {});
}

/**
 * Split a remote URL into the host the row shows and the full URL the editor needs.
 * Both are null when the host cannot parse it: the raw string may embed a token in
 * its userinfo, and a value the host cannot understand is not one to echo back.
 */
function remotePartsOf(server: McpServerConfig): { host: string | null; url: string | null } {
  if (server.type !== "http" && server.type !== "sse") return { host: null, url: null };
  try {
    const parsed = new URL(server.url);
    parsed.username = "";
    parsed.password = "";
    return { host: parsed.host, url: parsed.toString() };
  } catch {
    return { host: null, url: null };
  }
}

function commandLineOf(server: McpServerConfig): string | null {
  if (server.type !== "stdio") return null;
  return [server.command, ...(server.args ?? [])].join(" ");
}

export function summarizeMcpServer(name: string, server: McpServerConfig): McpServerSummary {
  const remote = remotePartsOf(server);
  const envNames = server.type === "stdio" ? Object.keys(server.env ?? {}).sort() : [];
  const headerNames =
    server.type === "http" || server.type === "sse" ? Object.keys(server.headers ?? {}).sort() : [];
  const toolFilter = server.toolFilter
    ? {
        ...(server.toolFilter.include?.length ? { include: [...server.toolFilter.include] } : {}),
        ...(server.toolFilter.exclude?.length ? { exclude: [...server.toolFilter.exclude] } : {}),
      }
    : null;
  return {
    name,
    transport: transportOf(server),
    command: commandLineOf(server),
    host: remote.host,
    url: remote.url,
    alwaysLoad: server.alwaysLoad === true,
    ...(toolFilter && Object.keys(toolFilter).length > 0 ? { toolFilter } : {}),
    secretNames: [],
    envNames,
    headerNames,
  };
}

export function summarizeMcpRegistry(registry: McpServerRegistry): McpRegistrySnapshot {
  return {
    servers: Object.entries(registry)
      .map(([name, server]) => summarizeMcpServer(name, server))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export interface McpRegistryWrite {
  /** Additions and edits, keyed by name. A masked secret value keeps the stored one. */
  servers?: McpServerRegistry;
  removeServers?: string[];
}

export type McpRegistryWriteResult =
  | { ok: true; snapshot: McpRegistrySnapshot }
  | { ok: false; code: McpRegistryErrorCode; name: string };

export type McpRegistryErrorCode =
  | "RESERVED_NAME"
  | "INVALID_CONFIG"
  | "DUPLICATE_NAME"
  | "INVALID_NAME";

const NAME_PATTERN = /^[A-Za-z0-9_-]+$/;

/**
 * Apply a write to the host registry.
 *
 * A value equal to `SAVED_SECRET_PLACEHOLDER` means "unchanged": the caller only
 * ever received a mask, so echoing it back must not overwrite the stored token.
 */
export function applyMcpRegistryWrite(params: {
  current: McpServerRegistry;
  write: McpRegistryWrite;
  /** Host-owned persistence; resolved secrets never enter the returned summary. */
  persist?: (write: McpRegistryWrite) => void;
}): McpRegistryWriteResult {
  const { current, write } = params;
  const additions = write.servers ?? {};
  const removals = new Set(write.removeServers ?? []);
  const resolvedAdditions: McpServerRegistry = {};

  for (const name of removals) {
    if (additions[name] !== undefined) {
      return { ok: false, code: "DUPLICATE_NAME", name };
    }
  }
  for (const [name, server] of Object.entries(additions)) {
    if (!NAME_PATTERN.test(name)) {
      return { ok: false, code: "INVALID_NAME", name };
    }
    if (name === RESERVED_MCP_SERVER_NAME) {
      return { ok: false, code: "RESERVED_NAME", name };
    }
    const resolved = resolveMaskedSecrets(current[name], server);
    if (!resolved) return { ok: false, code: "INVALID_CONFIG", name };
    const validation = validateMcpServerRegistry({ [name]: resolved });
    if (!validation.ok) {
      return {
        ok: false,
        code: validation.reason === "reserved-name" ? "RESERVED_NAME" : "INVALID_CONFIG",
        name,
      };
    }
    resolvedAdditions[name] = resolved;
  }

  const next: McpServerRegistry = {};
  for (const [name, server] of Object.entries(current)) {
    if (removals.has(name) || additions[name] !== undefined) continue;
    next[name] = server;
  }
  for (const [name, server] of Object.entries(resolvedAdditions)) {
    next[name] = server;
  }

  params.persist?.({
    ...(write.servers !== undefined ? { servers: resolvedAdditions } : {}),
    ...(write.removeServers !== undefined ? { removeServers: [...removals] } : {}),
  });
  return { ok: true, snapshot: summarizeMcpRegistry(next) };
}

/** Replace masks with the stored value; a real new value wins. Null means a mask with nothing to restore. */
function resolveMaskedSecrets(
  previous: McpServerConfig | undefined,
  incoming: McpServerConfig,
): McpServerConfig | null {
  const restore = (
    previousSecrets: Record<string, string> | undefined,
    incomingSecrets: Record<string, string> | undefined,
  ): Record<string, string> | null | undefined => {
    if (!incomingSecrets) return undefined;
    const next = { ...incomingSecrets };
    for (const [key, value] of Object.entries(next)) {
      if (value !== SAVED_SECRET_PLACEHOLDER) continue;
      const stored = previousSecrets?.[key];
      if (stored === undefined) return null;
      next[key] = stored;
    }
    return Object.keys(next).length > 0 ? next : undefined;
  };

  // A transport change leaves no previous secret set, so a mask here is a value the
  // client never received and cannot be honoured.
  if (!previous || previous.type !== incoming.type) {
    return secretValuesOf(incoming).includes(SAVED_SECRET_PLACEHOLDER) ? null : incoming;
  }

  if (incoming.type === "stdio" && previous.type === "stdio") {
    const env = restore(previous.env, incoming.env);
    if (env === null) return null;
    return { ...incoming, ...(env ? { env } : {}) };
  }

  if (incoming.type !== "stdio" && previous.type !== "stdio") {
    const headers = restore(previous.headers, incoming.headers);
    if (headers === null) return null;
    return { ...incoming, ...(headers ? { headers } : {}) };
  }

  return null;
}

export {
  McpServerRegistrySchema,
  RESERVED_MCP_SERVER_NAME,
  externalMcpServerNames,
  validateMcpServerRegistry,
  withHostMcpServers,
};
export type { McpServerConfig, McpServerRegistry };
