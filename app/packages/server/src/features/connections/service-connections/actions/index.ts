import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import { loadIntegrationCredential } from "../../integration-context/index.js";
import { GITHUB_WRITE_TOOLS, runGitHubWrite } from "./github.js";

/** The name the Owner sees in Bots Connections. A hand-added server with this name wins. */
export const GITHUB_ACTIONS_SERVER = "amble-service-github";
/** `.invalid` never resolves: a routing mistake sends the token nowhere. */
const GITHUB_ACTIONS_URL = "https://service-connection.invalid/github";

type BeforeSend = () => Promise<void | (() => void)>;

/**
 * Write actions of signed-in services, shaped as host connections so Bots Connections prepares,
 * holds and runs them (ADR-0439). Nothing here runs without that service's approval.
 */
export function createServiceActionConnections(options: {
  paseoHome: string;
  fetchImpl?: typeof fetch;
}) {
  return {
    /** Only services with a saved sign-in. The config is host memory, never written or sent. */
    servers(): Record<string, McpServerConfig> {
      let github: ReturnType<typeof loadIntegrationCredential>;
      try {
        github = loadIntegrationCredential(options.paseoHome, "github");
      } catch {
        // An unreadable sign-in is not offered. It never takes the other connections down.
        return {};
      }
      if (github.status !== "connected") return {};
      return {
        [GITHUB_ACTIONS_SERVER]: {
          type: "http",
          url: GITHUB_ACTIONS_URL,
          headers: { authorization: `Bearer ${github.credentials.token}` },
        },
      };
    },
    owns(config: McpServerConfig): boolean {
      return config.type === "http" && config.url === GITHUB_ACTIONS_URL;
    },
    async discover() {
      return {
        tools: GITHUB_WRITE_TOOLS.map((tool) =>
          Object.assign({}, tool, { annotations: { readOnlyHint: false } }),
        ),
        partial: false,
      };
    },
    /** The token is the one in the approved config, so a replaced token never sends an old approval. */
    async call(
      config: McpServerConfig,
      tool: string,
      args: Record<string, unknown>,
      check: () => void,
      signal: AbortSignal,
      authorize?: BeforeSend,
    ) {
      const authorization = config.type === "http" ? config.headers?.authorization : undefined;
      if (!authorization) throw new Error("BOT_CONNECTIONS_UNAVAILABLE");
      return runGitHubWrite({
        tool,
        args,
        authorization,
        signal,
        fetchImpl: options.fetchImpl ?? fetch,
        beforeSend: async () => {
          const guard = await authorize?.();
          if (guard) guard();
          else check();
        },
      });
    },
  };
}
export type ServiceActionConnections = ReturnType<typeof createServiceActionConnections>;
