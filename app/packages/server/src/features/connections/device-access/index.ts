// What an agent acting for a paired device without "Use my connected accounts" does not get.
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";

export const CONNECTED_ACCOUNTS_DENIED =
  "This chat was started from a device that isn't allowed to use this computer's connected accounts. The owner can allow it in Settings > Devices.";

export const CONNECTED_ACCOUNTS_CHAT_DENIED =
  "This chat can use this computer's connected accounts, and this device can't. Start a new chat, or ask the owner to allow it in Settings > Devices.";

/**
 * Whether words or approvals from all of `senders` may go into a chat owned by `chat`. A sender
 * without the accounts may only reach a chat that doesn't have them either.
 */
export function mayReachChat<Owner>(
  mayUse: (owner: Owner | undefined) => boolean,
  senders: readonly (Owner | undefined)[],
  chat: Owner | undefined,
): boolean {
  return senders.every(mayUse) || !mayUse(chat);
}

/** Where a server connects. Tokens are refreshed in place, so credentials are not compared. */
function target(server: McpServerConfig): string {
  return server.type === "http" || server.type === "sse"
    ? server.url
    : JSON.stringify([server.command, server.args ?? []]);
}

/**
 * The launch without the computer's own MCP servers, which carry the owner's sign-ins and keys.
 * A server the request defined for itself stays, unless it is the computer's under the same name.
 */
export function withoutHostAccountServers<
  T extends { mcpServers?: Record<string, McpServerConfig> },
>(config: T, hostServers: Record<string, McpServerConfig>): T {
  if (!config.mcpServers) return config;
  const kept = Object.entries(config.mcpServers).filter(([name, server]) => {
    const host = Object.hasOwn(hostServers, name) ? hostServers[name] : undefined;
    return !host || target(host) !== target(server);
  });
  if (kept.length === Object.keys(config.mcpServers).length) return config;
  if (kept.length === 0) {
    const { mcpServers: _mcpServers, ...rest } = config;
    return rest as T;
  }
  return { ...config, mcpServers: Object.fromEntries(kept) };
}

type ToolHandler<Input, Context, Result> = (input: Input, context: Context) => Promise<Result>;
type Register<Config, Input, Context, Result> = (
  name: string,
  config: Config,
  handler: ToolHandler<Input, Context, Result>,
) => void;

/**
 * A `registerTool` for tools that spend the owner's saved credentials. The check runs on every
 * call, so turning the permission off stops a chat that is already running.
 */
export function guardConnectedAccountTools<Config, Input, Context, Result>(
  registerTool: Register<Config, Input, Context, Result>,
  callerAgentId: string | undefined,
  agents: { agentMayUseConnectedAccounts?(agentId: string): boolean },
): Register<Config, Input, Context, Result> {
  if (!callerAgentId) return registerTool;
  return (name, config, handler) =>
    registerTool(name, config, async (input, context) => {
      if (agents.agentMayUseConnectedAccounts?.(callerAgentId) === false)
        return {
          content: [{ type: "text", text: CONNECTED_ACCOUNTS_DENIED }],
          isError: true,
        } as Result;
      return handler(input, context);
    });
}
