import {
  FileBotsPagesPersistence,
  BotsPagesError,
  BotsPagesService,
  type BotsPagesAccess,
  type BotsPageToolPort,
  type BotsPagesPorts,
} from "../pages/index.js";

export interface BotsAgentScope {
  agentId: string;
  principalId: string | null;
  workspaceId: string | null;
  active: boolean;
  foreignExecution: boolean;
}
export interface BotsPagesHostPorts {
  agentCeiling?: BotsPagesPorts["agentCeiling"];
  directory: string;
  onBindingInvalidated?: BotsPagesPorts["onBindingInvalidated"];
  onBindingChanged?(agentId: string): Promise<void> | void;
  agentScope(agentId: string): Promise<BotsAgentScope | null>;
  principalIsOwner(principalId: string): boolean;
  /** Exact attested private channel identity; does not make its principal an owner. */
  authorizeScopedAgent?(scope: BotsAgentScope): Promise<boolean>;
  workspaceCurrent(workspaceId: string): Promise<boolean>;
  readTimeline(agentId: string): Promise<{
    epoch: string;
    sequence: number;
    rows: ReadonlyArray<{ item: { type: string; text?: string } }>;
  }>;
}

/** One selected computer's store, shared only by its currently authorized full owners. */
export function createBotsPagesHost(ports: BotsPagesHostPorts) {
  const authorizeAgent = async (agentId: string) => {
    const scope = await ports.agentScope(agentId);
    if (!scope || !scope.active || scope.foreignExecution || scope.agentId !== agentId)
      return false;
    const scoped = !!scope.principalId && !ports.principalIsOwner(scope.principalId);
    if (scoped && !(await ports.authorizeScopedAgent?.(scope))) return false;
    if (scope.workspaceId && !(await ports.workspaceCurrent(scope.workspaceId))) return false;
    const current = await ports.agentScope(agentId);
    return (
      !!current &&
      current.active &&
      current.agentId === agentId &&
      !current.foreignExecution &&
      current.principalId === scope.principalId &&
      current.workspaceId === scope.workspaceId &&
      (scoped
        ? (await ports.authorizeScopedAgent?.(current)) === true
        : !current.principalId || ports.principalIsOwner(current.principalId))
    );
  };
  const service = new BotsPagesService({
    agentCeiling: ports.agentCeiling,
    persistence: new FileBotsPagesPersistence(ports.directory),
    onBindingInvalidated: ports.onBindingInvalidated,
    onBindingChanged: ports.onBindingChanged,
    readConversation: async (access, agentId, signal) => {
      if (signal?.aborted || !(await access.authorize()) || !(await authorizeAgent(agentId)))
        throw new BotsPagesError("SONG_PAGES_DENIED");
      const timeline = await ports.readTimeline(agentId);
      const messages: Array<{ role: string; text: string }> = [];
      let length = 0;
      for (const row of timeline.rows) {
        let role: string | null = null;
        if (row.item.type === "user_message") role = "user";
        else if (row.item.type === "assistant_message") role = "assistant";
        if (!role || typeof row.item.text !== "string") continue;
        length += row.item.text.length;
        if (length > 100000 || messages.length >= 10000)
          throw new BotsPagesError("SONG_PAGES_LIMIT");
        messages.push({ role, text: row.item.text });
      }
      if (signal?.aborted || !(await access.authorize()) || !(await authorizeAgent(agentId)))
        throw new BotsPagesError("SONG_PAGES_DENIED");
      return { epoch: timeline.epoch, sequence: timeline.sequence, messages };
    },
  });
  const tools: BotsPageToolPort = {
    service,
    resolveAccess: async (agentId): Promise<BotsPagesAccess | null> => {
      if (!(await authorizeAgent(agentId))) return null;
      return {
        ownerId: "owner",
        actor: "agent",
        agentId,
        authorize: () => authorizeAgent(agentId),
      };
    },
  };
  return { service, tools, authorizeAgent };
}
