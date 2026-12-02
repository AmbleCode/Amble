import type { McpAppDeclaration } from "@getpaseo/protocol/mcp-apps";

interface AvailabilityClient {
  listMcpRegistry(): Promise<{ servers: { name: string; transport: string }[] }>;
  listMcpApps(serverName: string, signal?: AbortSignal): Promise<McpAppDeclaration[]>;
}
interface Discovery {
  controller: AbortController;
  ready: Promise<McpAppDeclaration[]>;
  owners: number;
}
const discoveries = new WeakMap<AvailabilityClient, Map<string, Discovery>>();

export async function readConversationDeclarations(
  client: AvailabilityClient,
  serverName: string,
  signal: AbortSignal,
): Promise<McpAppDeclaration[]> {
  const registry = await client.listMcpRegistry();
  signal.throwIfAborted();
  const matches = registry.servers.filter((server) => server.name === serverName);
  if (matches.length !== 1 || matches[0]?.transport !== "http") return [];
  return client.listMcpApps(serverName, signal);
}

/** Share discovery among mounted rows; explicit opens always use a fresh read. */
export function retainConversationDeclarations(client: AvailabilityClient, serverName: string) {
  let servers = discoveries.get(client);
  if (!servers) {
    servers = new Map();
    discoveries.set(client, servers);
  }
  let discovery = servers.get(serverName);
  if (!discovery) {
    const controller = new AbortController();
    discovery = {
      controller,
      ready: readConversationDeclarations(client, serverName, controller.signal),
      owners: 0,
    };
    servers.set(serverName, discovery);
  }
  const retained = discovery;
  retained.owners++;
  let released = false;
  return {
    ready: retained.ready,
    release: () => {
      if (released) return;
      released = true;
      if (--retained.owners !== 0) return;
      retained.controller.abort();
      if (servers.get(serverName) === retained) servers.delete(serverName);
    },
  };
}

export function invalidateConversationDeclarations(client: AvailabilityClient, serverName: string) {
  const servers = discoveries.get(client);
  servers?.get(serverName)?.controller.abort();
  servers?.delete(serverName);
}
