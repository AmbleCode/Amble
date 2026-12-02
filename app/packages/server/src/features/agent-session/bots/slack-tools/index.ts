import type {
  SongSlackToolGrant,
  SongSlackToolsRequest,
  SongSlackToolsResult,
} from "@getpaseo/protocol/song-slack-tools";
import type { BotsPagesService } from "../pages/index.js";
import type { BotsKnowledgeService } from "../knowledge/index.js";
import type { BotsConnectionsService } from "../connections/index.js";
import type { BotsRuntimeService } from "../runtime/index.js";
import type { BotsAgentScope } from "../pages-host/index.js";
import { createBotsInitialAdmission } from "../creation/index.js";
import type { SlackChatToolAdmission } from "../../../chat-agents/slack-agent/index.js";
import type {
  BotsWorkflowsService,
  BotsWorkflowsAccess,
  BotsSlackToolGrantPorts,
  BotsSlackToolContext,
} from "../workflows/index.js";
import { SONG_SLACK_TOOL_NAMES } from "./profile.js";
export {
  SONG_SLACK_TOOL_NAMES,
  applyBotsSlackToolProfile,
  verifyBotsSlackToolProfile,
} from "./profile.js";

export interface BotsSlackCanonicalAgent {
  id: string;
  workspaceId: string | null;
  principalId: string | null;
  provider: string;
  model: string | null;
  connectionId: string | null;
  mode: string | null;
  active: boolean;
}
export interface BotsSlackToolsHostPorts {
  workflows: BotsWorkflowsService;
  pages: Pick<BotsPagesService, "execute">;
  knowledge: Pick<BotsKnowledgeService, "execute">;
  connections: Pick<
    BotsConnectionsService,
    "reserveManagedAgent" | "enrollManagedAgent" | "execute"
  >;
  runtime: Pick<BotsRuntimeService, "enrollAgent" | "assertAgentAllowed">;
  models(): Promise<Array<{ id: string; label: string }>>;
  readAgent(agentId: string): Promise<BotsSlackCanonicalAgent | null>;
  workspaceCurrent(workspaceId: string): Promise<boolean>;
  nativeProfileVerified(agentId: string): Promise<boolean>;
  /** Abort owned effects synchronously; native completion is not a prerequisite for revocation. */
  invalidateAgent(agentId: string): void;
}

/** Composes existing owners and a private channel target; it creates no provider, transport or thread. */
export function createBotsSlackToolsHost(ports: BotsSlackToolsHostPorts) {
  const admission = createBotsInitialAdmission({ pages: ports.pages, knowledge: ports.knowledge });
  const sameContext = async (context: BotsSlackToolContext) => {
    const current = await ports.workflows.getToolTarget(context.target.agentId);
    return (
      !!current &&
      JSON.stringify(current.target) === JSON.stringify(context.target) &&
      JSON.stringify(current.grant) === JSON.stringify(context.grant)
    );
  };
  const ownAgent = async (context: BotsSlackToolContext) => {
    const agent = await ports.readAgent(context.target.agentId);
    return (
      !!agent &&
      agent.active &&
      agent.id === context.target.agentId &&
      agent.workspaceId === context.target.workspaceId &&
      agent.principalId === context.target.principalId &&
      agent.provider === "claude" &&
      agent.model === context.grant.model &&
      agent.connectionId === context.target.connectionId &&
      agent.mode === "chat"
    );
  };
  const baseAuthorize = async (context: BotsSlackToolContext) => {
    try {
      return (
        (await sameContext(context)) &&
        (await ownAgent(context)) &&
        (await ports.workspaceCurrent(context.target.workspaceId)) &&
        (await ports.nativeProfileVerified(context.target.agentId)) &&
        (await sameContext(context))
      );
    } catch {
      return false;
    }
  };
  const ownerAccess = (context: BotsSlackToolContext, signal?: AbortSignal) => ({
    ownerId: context.binding.ownerId,
    actor: "owner" as const,
    callerId: `song-slack-${context.target.creationId}`,
    authorize: async () => !signal?.aborted && (await sameContext(context)),
    authorizeAgent: async (agentId: string) =>
      agentId === context.target.agentId && !signal?.aborted && (await baseAuthorize(context)),
  });
  const grantCurrent = async (context: BotsSlackToolContext) => {
    const access = ownerAccess(context);
    const pages = await ports.pages.execute(access, { action: "list_bindings" });
    const page =
      pages.type === "bindings" &&
      pages.bindings.find((row) => row.agentId === context.target.agentId);
    if (
      !page ||
      page.dotId !== context.target.dotId ||
      page.mode !== context.grant.pageMode ||
      page.defaultSpaceId !== context.grant.defaultSpaceId ||
      page.spaceIds.length !== context.grant.spaceIds.length ||
      !page.spaceIds.every((id) => context.grant.spaceIds.includes(id))
    )
      return false;
    const knowledge = await ports.knowledge.execute(access, {
      action: "snapshot",
      agentId: context.target.agentId,
    });
    const policy = knowledge.type === "snapshot" && knowledge.snapshot.binding;
    if (
      !policy ||
      policy.dotId !== context.target.dotId ||
      policy.pageBindingRevision !== page.revision ||
      !Object.entries(context.grant.policy).every(
        ([name, value]) => policy.policy[name as keyof typeof policy.policy] === value,
      )
    )
      return false;
    const connections = await ports.connections.execute(access, {
      action: "snapshot",
      target: {
        agentId: context.target.agentId,
        dotId: context.target.dotId,
        workspaceId: context.target.workspaceId,
      },
    });
    const binding = connections.type === "snapshot" && connections.snapshot.binding;
    return (
      !!binding &&
      binding.pageBindingRevision === page.revision &&
      binding.dotId === context.target.dotId &&
      binding.workspaceId === context.target.workspaceId &&
      binding.agentId === context.target.agentId &&
      (await sameContext(context))
    );
  };
  const authorize = async (context: BotsSlackToolContext) => {
    try {
      return (
        (await baseAuthorize(context)) &&
        (await grantCurrent(context)) &&
        (await baseAuthorize(context))
      );
    } catch {
      return false;
    }
  };
  const validate = async (
    access: BotsWorkflowsAccess,
    grant: SongSlackToolGrant,
    signal?: AbortSignal,
  ) => {
    if (signal?.aborted || !(await access.authorize()) || access.ownerId !== "owner")
      throw new Error("SONG_SLACK_TOOLS_DENIED");
    if (!(await ports.models()).some((model) => model.id === grant.model))
      throw new Error("SONG_SLACK_TOOLS_MODEL_UNAVAILABLE");
    const spaces = await ports.pages.execute(
      { ...access, actor: "owner" },
      { action: "list_spaces" },
      signal,
    );
    if (
      spaces.type !== "spaces" ||
      grant.spaceIds.some((id) => !spaces.spaces.some((space) => space.id === id))
    )
      throw new Error("SONG_SLACK_TOOLS_SPACE_DENIED");
    if (signal?.aborted || !(await access.authorize())) throw new Error("SONG_SLACK_TOOLS_DENIED");
  };
  const workflowPorts: BotsSlackToolGrantPorts = {
    models: ports.models,
    validate,
    authorize,
    invalidateAgent: ports.invalidateAgent,
    async prepare(context, signal) {
      await validate(
        {
          ownerId: context.binding.ownerId,
          authorize: async () => !signal.aborted && (await sameContext(context)),
        },
        context.grant,
        signal,
      );
      const target = {
        agentId: context.target.agentId,
        dotId: context.target.dotId,
        workspaceId: context.target.workspaceId,
      };
      await ports.connections.reserveManagedAgent(
        {
          ...ownerAccess(context, signal),
          authorizePreparedWorkspace: async (input) =>
            input.agentId === target.agentId &&
            input.dotId === target.dotId &&
            input.workspaceId === target.workspaceId &&
            !signal.aborted &&
            (await ports.workspaceCurrent(target.workspaceId)) &&
            (await sameContext(context)),
        },
        target,
      );
      if (signal.aborted || !(await sameContext(context)))
        throw new Error("SONG_SLACK_TOOLS_REVOKED");
    },
    async admit(context, signal) {
      if (!(await baseAuthorize(context)) || signal.aborted)
        throw new Error("SONG_SLACK_TOOLS_DENIED");
      const access = ownerAccess(context, signal);
      await ports.runtime.enrollAgent(access, context.target.agentId, context.target.dotId);
      await ports.runtime.assertAgentAllowed(context.target.agentId, access.ownerId);
      const result = await admission(
        access,
        context.target.agentId,
        {
          draftId: `slack-${context.target.creationId}`,
          dotId: context.target.dotId,
          spaceIds: context.grant.spaceIds,
          defaultSpaceId: context.grant.defaultSpaceId,
          pageMode: context.grant.pageMode,
          policy: context.grant.policy,
          managedConnections: true,
        },
        signal,
      );
      await ports.connections.enrollManagedAgent(access, {
        agentId: context.target.agentId,
        dotId: context.target.dotId,
        workspaceId: context.target.workspaceId,
        pageBindingRevision: result.binding.revision,
        connectedApps: context.grant.connectedApps,
      });
      if (!(await authorize(context)) || signal.aborted)
        throw new Error("SONG_SLACK_TOOLS_REVOKED");
    },
  };
  const adapter: SlackChatToolAdmission = {
    prepare: (context) => ports.workflows.prepareToolChat(context),
    admit: (context) => ports.workflows.admitToolChat(context),
    authorize: (connection, job, conversation) =>
      ports.workflows.authorizeToolChat(connection, job, conversation),
  };
  const toolWithinGrant = (context: BotsSlackToolContext, name: string, input: unknown) => {
    if (!SONG_SLACK_TOOL_NAMES.has(name)) return false;
    if (
      ["create_space_page", "edit_space_page"].includes(name) &&
      context.grant.pageMode !== "write"
    )
      return false;
    if (name.includes("bot_connection") && !context.grant.connectedApps) return false;
    if (
      [
        "record_bot_research",
        "read_bot_research",
        "read_bot_public_sources",
        "search_bot_public_sources",
      ].includes(name) &&
      !context.grant.policy.research
    )
      return false;
    if (name === "recall_bot_memories" && !context.grant.policy.memory) return false;
    if (name === "propose_bot_learning" && !context.grant.policy.learning) return false;
    if (name.startsWith("copilotkit_") && !context.grant.policy.skillDelivery) return false;
    return (
      !input ||
      typeof input !== "object" ||
      !("spaceId" in input) ||
      input.spaceId === undefined ||
      (typeof input.spaceId === "string" && context.grant.spaceIds.includes(input.spaceId))
    );
  };
  return {
    workflowPorts,
    adapter,
    async pagesCeiling(agentId: string) {
      const context = await ports.workflows.getToolTarget(agentId);
      return context
        ? {
            dotId: context.target.dotId,
            spaceIds: context.grant.spaceIds,
            defaultSpaceId: context.grant.defaultSpaceId,
            mode: context.grant.pageMode,
          }
        : null;
    },
    async knowledgeCeiling(agentId: string) {
      const context = await ports.workflows.getToolTarget(agentId);
      return context
        ? {
            dotId: context.target.dotId,
            spaceIds: context.grant.spaceIds,
            policy: context.grant.policy,
          }
        : null;
    },
    async connectionsCeiling(agentId: string) {
      const context = await ports.workflows.getToolTarget(agentId);
      return context
        ? {
            dotId: context.target.dotId,
            spaceIds: context.grant.spaceIds,
            connectedApps: context.grant.connectedApps,
          }
        : null;
    },
    execute: (
      access: BotsWorkflowsAccess,
      request: SongSlackToolsRequest,
      signal?: AbortSignal,
    ): Promise<SongSlackToolsResult> => ports.workflows.executeTools(access, request, signal),
    async authorizeScopedAgent(scope: BotsAgentScope) {
      try {
        const context = await ports.workflows.getToolTarget(scope.agentId);
        return (
          !!context &&
          scope.active &&
          !scope.foreignExecution &&
          scope.principalId === context.target.principalId &&
          scope.workspaceId === context.target.workspaceId &&
          (await baseAuthorize(context))
        );
      } catch {
        return false;
      }
    },
    async nativeProfile(agentId: string) {
      return !!(await ports.workflows.getToolTarget(agentId));
    },
    async assertTool(agentId: string, name: string, _input: unknown) {
      const context = await ports.workflows.getToolTarget(agentId);
      if (!context) return;
      if (!toolWithinGrant(context, name, _input) || !(await authorize(context)))
        throw new Error("SONG_SLACK_TOOLS_DENIED");
      await ports.runtime.assertAgentAllowed(agentId, context.binding.ownerId);
      if (!(await authorize(context))) throw new Error("SONG_SLACK_TOOLS_REVOKED");
    },
  };
}
