// `agy acp` loads a session's MCP servers inside session/new and session/load, which is before
// the host can register the agent. Refused then, it starts its first turn without the tools.
const LOADS_TOOLS_WHILE_OPENING = new Set(["antigravity"]);
/** What an agent may ask before it is registered. Tool calls are not among them. */
const DISCOVERY_METHODS = new Set([
  "server/discover",
  "initialize",
  "notifications/initialized",
  "tools/list",
]);

export type OpenToolDiscovery = () => () => void;

/** Which agents are opening right now and may therefore discover their tools. */
export function createOpeningAgentDiscovery() {
  const opening = new Map<string, symbol>();
  return {
    /** Returns the call that ends this window. */
    open(agentId: string): () => void {
      const window = Symbol(agentId);
      opening.set(agentId, window);
      return () => {
        if (opening.get(agentId) === window) opening.delete(agentId);
      };
    },
    isOpening(agentId: string): boolean {
      return opening.has(agentId);
    },
    /** True when an authenticated request from an unregistered agent must still be refused. */
    refuses(agentId: string, body: unknown): boolean {
      const method = (body as { method?: unknown } | null | undefined)?.method;
      return !opening.has(agentId) || !DISCOVERY_METHODS.has(method as string);
    },
  };
}

/** Run a native session open, with discovery allowed for a provider that needs it. */
export async function openWithToolDiscovery<Session>(
  provider: string,
  openDiscovery: OpenToolDiscovery | undefined,
  openSession: () => Promise<Session>,
): Promise<Session> {
  const end = LOADS_TOOLS_WHILE_OPENING.has(provider) ? openDiscovery?.() : undefined;
  try {
    return await openSession();
  } finally {
    end?.();
  }
}
