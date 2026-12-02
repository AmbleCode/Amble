import type { McpServerSummary } from "@getpaseo/protocol/mcp-registry";
import type { McpSheetTarget } from "@/features/mcp/mcp-servers";

export type TaskConnectionId = "github" | "linear" | "figma";
export interface TaskConnection {
  id: TaskConnectionId;
  name: string;
  documentationUrl: string;
  suggestedUrl: string | null;
  officialHost: string;
  paths: readonly string[];
}

/** Public metadata only. Configuration and credentials remain with the Tools owner. */
export const taskConnectionCatalog: readonly TaskConnection[] = [
  {
    id: "github",
    name: "GitHub",
    officialHost: "api.githubcopilot.com",
    documentationUrl: "https://github.com/github/github-mcp-server",
    suggestedUrl: "https://api.githubcopilot.com/mcp/readonly",
    paths: ["/mcp", "/mcp/readonly"],
  },
  {
    id: "linear",
    name: "Linear",
    officialHost: "mcp.linear.app",
    documentationUrl: "https://linear.app/docs/mcp",
    suggestedUrl: "https://mcp.linear.app/mcp/readonly",
    paths: ["/mcp", "/mcp/readonly", "/sse"],
  },
  {
    id: "figma",
    name: "Figma",
    officialHost: "mcp.figma.com",
    documentationUrl: "https://developers.figma.com/docs/figma-mcp-server/",
    // Figma restricts remote access to catalog-approved clients. Amble is not verified.
    suggestedUrl: null,
    paths: ["/mcp"],
  },
];

/** Names and substring matches are not evidence that a configured server is official. */
export function resolveTaskConnection(
  connection: TaskConnection,
  servers: readonly McpServerSummary[],
): McpServerSummary | null {
  return (
    servers.find((server) => {
      if (server.transport === "stdio" || !server.url) return false;
      try {
        const url = new URL(server.url);
        return (
          url.protocol === "https:" &&
          !url.username &&
          !url.password &&
          url.hostname === connection.officialHost &&
          connection.paths.includes(url.pathname.replace(/\/+$/, ""))
        );
      } catch {
        return false;
      }
    }) ?? null
  );
}

/** Opening a proposed draft never saves, installs or starts a connection. */
export function taskConnectionTarget(
  connection: TaskConnection,
  servers: readonly McpServerSummary[],
): McpSheetTarget | null {
  const existing = resolveTaskConnection(connection, servers);
  if (existing) return { mode: "edit", server: existing };
  if (!connection.suggestedUrl) return null;
  const taken = new Set(servers.map((server) => server.name));
  let name = connection.id as string;
  let suffix = 2;
  while (taken.has(name)) name = `${connection.id}-${suffix++}`;
  return {
    mode: "add",
    suggestedName: name,
    duplicateOf: {
      name,
      transport: "http",
      url: connection.suggestedUrl,
      host: connection.officialHost,
      command: null,
      alwaysLoad: false,
      envNames: [],
      headerNames: [],
    },
  };
}
