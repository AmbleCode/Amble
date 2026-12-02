import type { MutableDaemonConfig } from "@getpaseo/protocol/messages";
import { publicNativeAccountParams } from "./account-config-patch.js";
import { projectToolConfigForRecipient } from "../../app-development/project-tools/index.js";
import { publicProviderParams } from "./public-params.js";

// Endpoints, and the two storage locations the provider installer reads before it writes its
// defaults. None of them is a credential.
const PUBLIC_PROVIDER_ENV = new Set([
  "OPENAI_BASE_URL",
  "ANTHROPIC_BASE_URL",
  "XDG_DATA_HOME",
  "OPENCODE_DB",
]);

function safePublicEnv(name: string, value: string): boolean {
  if (!PUBLIC_PROVIDER_ENV.has(name)) return false;
  if (name !== "OPENAI_BASE_URL" && name !== "ANTHROPIC_BASE_URL") return true;
  try {
    const url = new URL(value);
    return !url.username && !url.password && !url.search && !url.hash;
  } catch {
    return false;
  }
}

/** Remote desktop relay credentials belong to a session that manages the computer. */
function withoutRelayCredentials(
  config: MutableDaemonConfig,
  canManage: boolean,
): MutableDaemonConfig {
  const iceServers = config.remoteDesktop?.iceServers;
  if (canManage || !config.remoteDesktop || !iceServers) return config;
  return {
    ...config,
    remoteDesktop: {
      ...config.remoteDesktop,
      iceServers: iceServers.map(({ username: _name, credential: _secret, ...server }) => server),
    },
  };
}

/**
 * The settings a client is sent. Provider environment variables are removed except the ones
 * listed above, provider params that hold a credential are removed, and the MCP registry is
 * removed entirely: its stdio `env` and HTTP `headers` hold API tokens, and the registry has
 * its own `daemon.manage` reads (`mcp.registry.list`). A session without `daemon.manage` also
 * loses relay credentials and stream app launch arguments. README.md lists what is still sent.
 */
export function publicDaemonConfig(
  config: MutableDaemonConfig,
  canManage = false,
): MutableDaemonConfig {
  const mcp = { ...config.mcp };
  delete mcp.servers;
  const shown: MutableDaemonConfig = {
    ...config,
    mcp,
    providers: Object.fromEntries(
      Object.entries(config.providers).map(([id, provider]) => {
        const env = provider.env as Record<string, string> | undefined;
        if (!env)
          return [
            id,
            {
              ...provider,
              params: publicProviderParams(
                publicNativeAccountParams(provider.params as Record<string, unknown> | undefined),
              ),
            },
          ];
        return [
          id,
          {
            ...provider,
            params: publicProviderParams(
              publicNativeAccountParams(provider.params as Record<string, unknown> | undefined),
            ),
            env: Object.fromEntries(
              Object.entries(env).filter(([name, value]) => safePublicEnv(name, value)),
            ),
          },
        ];
      }),
    ),
  };
  return withoutRelayCredentials(projectToolConfigForRecipient(shown, canManage), canManage);
}
