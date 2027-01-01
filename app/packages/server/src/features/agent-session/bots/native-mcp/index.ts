import type {
  AgentClient,
  AgentLaunchContext,
  AgentSession,
  AgentSessionConfig,
} from "../../../../server/agent/agent-sdk-types.js";

/** Host-private launch intent; never a public profile, label or persisted config. */
export type BotsMcpIsolation = "amble-only";

export function assertBotsNativeMcpClient(client: Pick<AgentClient, "assertNativeMcpIsolation">) {
  if (!client.assertNativeMcpIsolation) throw new Error("BOT_CONNECTIONS_PROVIDER_UNSUPPORTED");
  client.assertNativeMcpIsolation("amble-only");
}

const delegatedCreation = new Set([
  "create_bot",
  "handoff_to_bot",
  "create_agent",
  "create_agents",
  "queue_agent_tasks",
  "cross_host_agent",
  "create_schedule",
  "update_schedule",
  "resume_schedule",
  "run_schedule_once",
]);
const otherAgentExecution = new Set([
  "unload_agent",
  "send_agent_prompt",
  "update_agent",
  "switch_agent_account",
  "set_agent_mode",
  "respond_to_permission",
  "get_agent_activity",
]);
/** Existing exact-thread heartbeats stay usable; unrestricted child/remote execution cannot inherit reviewed authority. */
export async function assertBotsManagedToolDispatch(
  name: string,
  input: unknown,
  callerAgentId: string | undefined,
  isManaged: ((agentId: string) => Promise<boolean>) | undefined,
) {
  if (
    !callerAgentId ||
    !isManaged ||
    (!delegatedCreation.has(name) && !otherAgentExecution.has(name))
  )
    return;
  if (!(await isManaged(callerAgentId))) return;
  if (
    otherAgentExecution.has(name) &&
    input &&
    typeof input === "object" &&
    "agentId" in input &&
    input.agentId === callerAgentId
  )
    return;
  throw new Error("BOT_CONNECTIONS_DELEGATION_UNAVAILABLE");
}

/** Couples a durable host reservation to an exact filtered launch and live adapter. */
export class BotsNativeMcpAuthority {
  private readonly launches = new WeakMap<
    AgentSessionConfig,
    { agentId: string; slack: boolean }
  >();
  private readonly sessions = new WeakMap<AgentSession, { agentId: string; slack: boolean }>();
  constructor(
    private readonly isManaged: (agentId: string) => Promise<boolean>,
    private readonly isSlackProfile: (agentId: string) => Promise<boolean> = async () => false,
  ) {}

  /**
   * `lifted`: Amble permissions off, so a Bot keeps its other servers. A chat app profile never
   * does: the people talking to it are not the owner.
   */
  async prepare(agentId: string, config: AgentSessionConfig, lifted = false) {
    const slackProfile = await this.isSlackProfile(agentId);
    const bot = !slackProfile && (await this.isManaged(agentId));
    const managed = slackProfile || (bot && !lifted);
    return {
      managed,
      slackProfile,
      open: bot && lifted,
      config: managed ? { ...config, mcpServers: {} } : config,
    };
  }
  async isBot(agentId: string): Promise<boolean> {
    return !(await this.isSlackProfile(agentId)) && (await this.isManaged(agentId));
  }
  remember(agentId: string, config: AgentSessionConfig, managed: boolean, slack = false) {
    if (managed) this.launches.set(config, { agentId, slack });
  }
  configureContext(config: AgentSessionConfig, context: AgentLaunchContext) {
    // A copied or unrelated config must not inherit another launch's intent.
    delete context.mcpIsolation;
    delete context.botSlackTools;
    if (this.launches.has(config)) context.mcpIsolation = "amble-only";
    if (this.launches.get(config)?.slack) context.botSlackTools = true;
  }
  async register(session: AgentSession, config: AgentSessionConfig): Promise<boolean> {
    this.sessions.delete(session);
    const launch = this.launches.get(config);
    if (!launch) return true;
    const { agentId, slack } = launch;
    if (
      !(slack ? await this.isSlackProfile(agentId) : await this.isManaged(agentId)) ||
      !(slack
        ? await session.verifyBotSlackToolProfile?.()
        : await session.verifyNativeMcpIsolation?.("amble-only"))
    )
      return false;
    if (!(slack ? await this.isSlackProfile(agentId) : await this.isManaged(agentId))) return false;
    this.sessions.set(session, launch);
    return true;
  }
  /** Revalidate durable authority and actual final adapter config for every action admission. */
  async isSuppressed(agentId: string, session: AgentSession | null | undefined) {
    const launch = session && this.sessions.get(session);
    if (!session || !launch || launch.agentId !== agentId) return false;
    if (!(launch.slack ? await this.isSlackProfile(agentId) : await this.isManaged(agentId)))
      return false;
    const verified = launch.slack
      ? await session.verifyBotSlackToolProfile?.()
      : await session.verifyNativeMcpIsolation?.("amble-only");
    return (
      verified === true &&
      this.sessions.get(session) === launch &&
      (launch.slack ? await this.isSlackProfile(agentId) : await this.isManaged(agentId))
    );
  }
  async isSlackVerified(agentId: string, session: AgentSession | null | undefined) {
    return (
      !!session &&
      this.sessions.get(session)?.slack === true &&
      (await this.isSuppressed(agentId, session))
    );
  }
}

/** Applied after all ordinary SDK merges, including explicit subagent definitions. */
export function isolateBotsClaudeMcp<
  T extends {
    mcpServers?: Record<string, unknown>;
    strictMcpConfig?: boolean;
    extraArgs?: Record<string, string | null>;
    agents?: Record<string, { mcpServers?: unknown[] }>;
  },
>(options: T, enabled: boolean): T {
  if (!enabled) return options;
  const host = options.mcpServers?.amble;
  if (!host) throw new Error("BOT_CONNECTIONS_GATEWAY_UNAVAILABLE");
  const agents = options.agents
    ? Object.fromEntries(
        Object.entries(options.agents).map(([name, agent]) => [name, { ...agent, mcpServers: [] }]),
      )
    : undefined;
  return {
    ...options,
    mcpServers: { amble: host },
    strictMcpConfig: true,
    ...(agents ? { agents } : {}),
    extraArgs: Object.fromEntries(
      Object.entries(options.extraArgs ?? {}).filter(
        ([name]) =>
          !/mcp|^agents?$|^plugins?$|^plugin-dir$|^settings$|^setting-sources$|^chrome$/i.test(
            name,
          ),
      ),
    ),
  };
}

/** Empty TOML maps merge with native settings; they do not prove Codex suppression. */
export function assertBotsCodexMcpIsolation(isolation: BotsMcpIsolation | undefined): void {
  if (isolation) throw new Error("BOT_CONNECTIONS_PROVIDER_UNSUPPORTED");
}
