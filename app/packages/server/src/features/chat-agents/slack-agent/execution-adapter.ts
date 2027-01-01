import {
  approvalCard,
  approvalScopesFor,
  isAnsweredApproval,
  permissionResponseFor,
} from "../channel-prompts/index.js";
import { createHash } from "node:crypto";
import type { AgentPermissionRequest } from "@getpaseo/protocol/agent-types";
import { safeSlackText } from "./service.js";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";
import type { WorkspaceProvisioningService } from "../../../server/session/workspace-provisioning/workspace-provisioning-service.js";
import {
  botChatProfileQualified,
  type ProviderAccountSharingMetadata,
} from "../../models/model-lending/index.js";
import { ProjectScopePolicy } from "../../safety/project-scope-policy/index.js";
import {
  SlackHostError,
  type SlackAgentConnectionConfig,
  type SlackConversation,
  type SlackExecution,
  type SlackInboundJob,
  type SlackChatToolAdmission,
} from "./types.js";
import { asOutsideWork } from "../../safety/amble-permissions/index.js";
export interface SlackAgentAdapterDependencies {
  agentManager: Pick<
    AgentManager,
    | "getAgent"
    | "createAgent"
    | "streamAgent"
    | "cancelAgentRun"
    | "respondToPermission"
    | "steerOrReplaceActiveTurn"
  > & {
    loadStoredAgentHistory(agentId: string): Promise<unknown>;
  } & Partial<
      Pick<AgentManager, "getTimeline" | "cancelAgentRunIfCurrent" | "getCurrentForegroundRun">
    >;
  chatTools?: SlackChatToolAdmission;
  projects: Pick<ProjectRegistry, "get">;
  workspaces: Pick<WorkspaceRegistry, "get" | "listAll">;
  provisioning: Pick<WorkspaceProvisioningService, "createChatWorkspace">;
  paseoHome: string;
  /** Saved provider provenance; omitted means every native provider is treated as a subscription. */
  providerDefinition?: (provider: string) => ProviderAccountSharingMetadata | undefined;
}
export function slackPrivatePrincipal(
  connection: Pick<
    SlackAgentConnectionConfig,
    "connectionId" | "installationId" | "teamId" | "userId"
  >,
) {
  return `slack:${createHash("sha256")
    .update(
      JSON.stringify([
        connection.connectionId,
        connection.installationId,
        connection.teamId,
        connection.userId,
      ]),
    )
    .digest("hex")}`;
}
const principal = slackPrivatePrincipal;
function agentId(key: string) {
  const hex = createHash("sha256").update(key).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
function createdProfileCurrent(
  mode: SlackInboundJob["mode"],
  config: { remoteInference?: boolean; model?: string },
  tools: { model: string } | null | undefined,
) {
  if (mode !== "chat") return true;
  return tools
    ? config.remoteInference !== true && config.model === tools.model
    : config.remoteInference === true;
}
/** Compose existing manager/provisioning owners. No provider, credentials or runner is constructed. */
export function createSlackAgentExecutionAdapter(
  deps: SlackAgentAdapterDependencies,
): SlackExecution {
  function policy(connection: SlackAgentConnectionConfig, projectId: string) {
    return new ProjectScopePolicy(
      {
        principalId: principal(connection),
        projectIds: connection.channels.some((channel) => channel.projectId === projectId)
          ? [projectId]
          : [],
      },
      {
        projects: deps.projects,
        workspaces: deps.workspaces,
        agent: async (id) => deps.agentManager.getAgent(id),
      },
    );
  }
  function own(
    connection: SlackAgentConnectionConfig,
    conversation: SlackConversation,
    mode: SlackInboundJob["mode"],
  ) {
    const agent = deps.agentManager.getAgent(conversation.agentId);
    return (
      !!agent &&
      agent.workspaceId === conversation.workspaceId &&
      agent.owner?.kind === "device" &&
      agent.owner.principalId === principal(connection) &&
      agent.labels["amble.slack.connection"] === connection.connectionId &&
      agent.labels["amble.slack.mode"] === mode &&
      agent.provider === connection.provider &&
      (mode !== "chat" || agent.config.provider === connection.provider)
    );
  }
  async function chatProfile(
    connection: SlackAgentConnectionConfig,
    job: SlackInboundJob,
    conversation: SlackConversation,
  ) {
    const agent = deps.agentManager.getAgent(conversation.agentId);
    if (!agent) return false;
    if (agent.config.remoteInference === true) return true;
    return (await deps.chatTools?.authorize(connection, job, conversation)) === true;
  }
  async function loadOwnedHistory(
    connection: SlackAgentConnectionConfig,
    conversation: SlackConversation,
    mode: SlackInboundJob["mode"],
  ) {
    if (!deps.agentManager.getAgent(conversation.agentId)) {
      try {
        // The manager loads private metadata and history without starting a provider.
        // Ownership and resource checks still decide whether this binding may run it.
        await deps.agentManager.loadStoredAgentHistory(conversation.agentId);
      } catch {
        return false;
      }
    }
    return own(connection, conversation, mode);
  }
  async function chooseWorkspace(connection: SlackAgentConnectionConfig, job: SlackInboundJob) {
    let workspace;
    if (job.mode === "chat") {
      if (!chatQualified(connection.provider))
        throw new SlackHostError("SLACK_CHAT_PROFILE_UNSUPPORTED");
      workspace = await deps.provisioning.createChatWorkspace(deps.paseoHome, {
        expectsInitialAgent: true,
      });
      if (connection.chatWorkspaceId && workspace.workspaceId !== connection.chatWorkspaceId)
        throw new SlackHostError("SLACK_CHAT_WORKSPACE_DENIED");
    } else {
      if (!job.projectId || !(await policy(connection, job.projectId).allowsProject(job.projectId)))
        throw new SlackHostError("SLACK_PROJECT_DENIED");
      workspace = (await deps.workspaces.listAll())
        .filter((w) => w.projectId === job.projectId && !w.archivedAt)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
      if (
        !workspace ||
        !(await policy(connection, job.projectId).allowsWorkspace(workspace.workspaceId))
      )
        throw new SlackHostError("SLACK_WORKSPACE_DENIED");
    }
    return workspace;
  }
  const chatQualified = (provider: string) =>
    botChatProfileQualified(provider, deps.providerDefinition?.(provider));
  return {
    supportsChat: chatQualified,
    async exists(conversation) {
      // An archived workspace can no longer answer, so its DM starts over instead of going quiet.
      const workspace = await deps.workspaces.get(conversation.workspaceId);
      if (!workspace || workspace.archivedAt) return false;
      if (deps.agentManager.getAgent(conversation.agentId)) return true;
      try {
        await deps.agentManager.loadStoredAgentHistory(conversation.agentId);
        return true;
      } catch (error) {
        // Only a missing record counts; any other failure keeps the saved conversation.
        return !(error instanceof Error && error.message.startsWith("Agent not found"));
      }
    },
    async authorize(connection, job, conversation) {
      if (!connection.enabled) return false;
      if (job.mode === "project") {
        if (!job.projectId) return false;
        const resources = policy(connection, job.projectId);
        if (!(await resources.allowsProject(job.projectId))) return false;
        return (
          !conversation ||
          ((await loadOwnedHistory(connection, conversation, job.mode)) &&
            (await resources.allowsAgent(conversation.agentId)))
        );
      }
      if (!connection.chatEnabled || job.projectId !== null || !chatQualified(connection.provider))
        return false;
      if (!conversation) return true;
      const workspace = await deps.workspaces.get(conversation.workspaceId);
      if (!workspace || workspace.archivedAt) return false;
      // A projectless workspace has no project that could be archived.
      if (workspace.projectId) {
        const project = await deps.projects.get(workspace.projectId);
        if (!project || project.archivedAt) return false;
      }
      return (
        (await loadOwnedHistory(connection, conversation, job.mode)) &&
        (await chatProfile(connection, job, conversation))
      );
    },
    async create(connection, job, key, signal) {
      if (signal.aborted) throw new SlackHostError("SLACK_GRANT_REVOKED");
      const workspace = await chooseWorkspace(connection, job);
      if (signal.aborted) throw new SlackHostError("SLACK_GRANT_REVOKED");
      const id = agentId(key);
      const preparation = {
        connection,
        job,
        creationKey: key,
        target: { agentId: id, workspaceId: workspace.workspaceId },
        principalId: principal(connection),
        signal,
      };
      const existing = deps.agentManager.getAgent(id);
      if (existing) {
        const conversation = { agentId: id, workspaceId: workspace.workspaceId };
        if (
          !own(connection, conversation, job.mode) ||
          (job.mode === "chat" && !(await chatProfile(connection, job, conversation)))
        )
          throw new SlackHostError("SLACK_CONVERSATION_DENIED");
        return conversation;
      }
      const tools = job.mode === "chat" ? await deps.chatTools?.prepare(preparation) : null;
      if (signal.aborted) throw new SlackHostError("SLACK_GRANT_REVOKED");
      // Somebody in the chat app will write here, so the chat is marked before it is opened.
      const agent = await asOutsideWork(() =>
        deps.agentManager.createAgent(
          {
            provider: connection.provider,
            cwd: workspace.cwd,
            model: tools?.model ?? connection.model,
            ...(job.mode === "chat" ? { remoteInference: !tools } : {}),
          },
          id,
          {
            workspaceId: workspace.workspaceId,
            owner: { kind: "device", principalId: principal(connection) },
            labels: {
              "amble.slack.connection": connection.connectionId,
              "amble.slack.mode": job.mode,
            },
            initialTitle: "Slack conversation",
          },
        ),
      );
      const conversation = { agentId: agent.id, workspaceId: workspace.workspaceId };
      const profileCurrent = createdProfileCurrent(job.mode, agent.config, tools);
      if (signal.aborted || !own(connection, conversation, job.mode) || !profileCurrent) {
        await deps.agentManager.cancelAgentRun(agent.id);
        throw new SlackHostError("SLACK_CONVERSATION_DENIED");
      }
      if (job.mode === "chat") await deps.chatTools?.admit(preparation);
      if (signal.aborted) throw new SlackHostError("SLACK_GRANT_REVOKED");
      return conversation;
    },
    async run(connection, job, conversation, signal, assertLive, onSubmitted, interaction) {
      assertLive();
      if (!(await this.authorize(connection, job, conversation)))
        throw new SlackHostError("SLACK_CONVERSATION_DENIED");
      const agent = deps.agentManager.getAgent(conversation.agentId)!;
      if (agent.pendingPermissions.size || agent.activeTurnId)
        return {
          status: "needs_input",
          text: "Open Amble to review the existing request before continuing this conversation.",
        };
      // Approval cards go only to the turn's author (the connection owner, checked again here),
      // only for project work, and are answered only while the request is still pending in Amble.
      // Anything not answered stays pending exactly as before.
      const approveInChat = async (
        request: AgentPermissionRequest,
      ): Promise<"handled" | "needs_input" | "canceled"> => {
        if (!interaction || job.mode !== "project") return "needs_input";
        if (request.name.startsWith("site_login")) return "needs_input";
        // Keys are typed into Amble's own card; a chat app never gets an Allow button for it.
        if (request.name === "secure_key_entry") return "needs_input";
        const requestId = request.id;
        const card = approvalCard(request, agent.config.cwd);
        const detail = safeSlackText(card.detail);
        const status = await interaction.requestApproval({
          title: safeSlackText(card.title).slice(0, 150),
          detail,
          // Never approvable from chat when the card hides part of the command.
          ...(card.complete && detail === card.detail ? {} : { denyOnly: true }),
          scopes: approvalScopesFor(request),
          stillPending: () =>
            deps.agentManager.getAgent(conversation.agentId)?.pendingPermissions.has(requestId) ===
            true,
        });
        if (status === "cancelled") return "canceled";
        // Settled elsewhere (for example in the Amble app) while the card was up: the card is
        // gone and the turn simply continues.
        if (
          !isAnsweredApproval(status) &&
          !deps.agentManager.getAgent(conversation.agentId)?.pendingPermissions.has(requestId)
        )
          return "handled";
        if (!isAnsweredApproval(status)) return "needs_input";
        assertLive();
        if (!(await this.authorize(connection, job, conversation)))
          throw new SlackHostError("SLACK_CONVERSATION_DENIED");
        const live = deps.agentManager.getAgent(conversation.agentId);
        if (!live?.pendingPermissions.has(requestId)) return "needs_input";
        await deps.agentManager.respondToPermission(
          conversation.agentId,
          requestId,
          permissionResponseFor(status, request),
        );
        return "handled";
      };
      const abort = () => {
        void this.cancel(conversation, job.id).catch(() => undefined);
      };
      signal.addEventListener("abort", abort, { once: true });
      let text = "";
      let completed = false;
      try {
        const events = deps.agentManager.streamAgent(conversation.agentId, job.text, {
          clientMessageId: `slack-${job.id}`,
          assertCanRun: () => {
            assertLive();
            if (!own(connection, conversation, job.mode))
              throw new SlackHostError("SLACK_CONVERSATION_DENIED");
          },
          assertRemoteExecutionAuthority: async () => {
            assertLive();
            if (!(await this.authorize(connection, job, conversation)))
              throw new SlackHostError("SLACK_RESOURCE_DENIED");
          },
          remoteExecutionActor: { kind: "owner" },
        });
        for await (const event of events) {
          assertLive();
          if (event.type === "turn_started" || event.type === "permission_requested")
            onSubmitted?.();
          if (event.type === "timeline" && event.item.type === "assistant_message")
            text = (text + event.item.text).slice(0, 3000);
          if (event.type === "permission_requested") {
            const outcome = await approveInChat(event.request);
            if (outcome === "handled") continue;
            if (outcome === "canceled")
              return { status: "canceled", text: "Stopped this Amble conversation." };
            return {
              status: "needs_input",
              text: "Amble needs your approval. Open this conversation in Amble to review the request.",
            };
          }
          if (event.type === "turn_completed") completed = true;
          if (event.type === "turn_failed") throw new SlackHostError("SLACK_PROVIDER_FAILED");
          if (event.type === "turn_canceled")
            return { status: "canceled", text: "Stopped this Amble conversation." };
        }
        if (!completed) throw new SlackHostError("SLACK_TURN_OUTCOME_UNKNOWN");
        if (job.mode === "chat" && !text.trim())
          return {
            status: "needs_input",
            text: "Amble completed the turn without an available text answer. Open the conversation in Amble to inspect it.",
          };
        return {
          status: "completed",
          text:
            job.mode === "chat"
              ? text.slice(0, 3000)
              : "Finished this project request. Open Amble to review the changes and test results.",
        };
      } finally {
        signal.removeEventListener("abort", abort);
      }
    },
    async steer(connection, job, conversation, targetJobId, signal, assertLive) {
      assertLive();
      if (signal.aborted) throw new SlackHostError("SLACK_GRANT_REVOKED");
      if (!(await this.authorize(connection, job, conversation)))
        throw new SlackHostError("SLACK_CONVERSATION_DENIED");
      assertLive();
      const agent = deps.agentManager.getAgent(conversation.agentId);
      if (!agent || !own(connection, conversation, job.mode))
        throw new SlackHostError("SLACK_CONVERSATION_DENIED");
      // Only the exact Slack turn that this thread started may be steered, never an unrelated
      // Owner run in the same private conversation.
      const current = deps.agentManager.getCurrentForegroundRun?.(conversation.agentId);
      if (!current || current.clientMessageId !== `slack-${targetJobId}`) return "inactive";
      // A pending permission is answered only by its explicit owner, never by steering.
      if (agent.pendingPermissions.size > 0) return "pending_permission";
      try {
        const result = await deps.agentManager.steerOrReplaceActiveTurn(
          conversation.agentId,
          job.text,
          {
            allowReplace: false,
            clearPendingPermissions: false,
            clientMessageId: `slack-${job.id}`,
            remoteExecutionActor: { kind: "owner" },
            assertCanRun: () => {
              assertLive();
              if (!own(connection, conversation, job.mode))
                throw new SlackHostError("SLACK_CONVERSATION_DENIED");
              const live = deps.agentManager.getAgent(conversation.agentId);
              if (!live) throw new SlackHostError("SLACK_CONVERSATION_DENIED");
              if (live.pendingPermissions.size > 0)
                throw new SlackHostError("SLACK_STEER_PENDING_PERMISSION");
            },
            assertAdmissionCurrent: async () => {
              assertLive();
              if (!(await this.authorize(connection, job, conversation)))
                throw new SlackHostError("SLACK_RESOURCE_DENIED");
            },
          },
        );
        if (result.status === "steered") return "steered";
        return result.status === "inactive" ? "inactive" : "busy";
      } catch (error) {
        if (error instanceof SlackHostError && error.code === "SLACK_STEER_PENDING_PERMISSION")
          return "pending_permission";
        throw error;
      }
    },
    async cancel(conversation, expectedJobId) {
      if (expectedJobId) {
        const current = deps.agentManager.getCurrentForegroundRun?.(conversation.agentId);
        if (current) {
          if (current.clientMessageId !== `slack-${expectedJobId}`)
            throw new SlackHostError("SLACK_STOP_REQUEST_CHANGED");
        } else {
          const timeline = await deps.agentManager.getTimeline?.(conversation.agentId);
          const latest = timeline?.findLast((item) => item.type === "user_message");
          if (
            !latest ||
            latest.type !== "user_message" ||
            (latest.clientMessageId ?? latest.messageId) !== `slack-${expectedJobId}`
          )
            throw new SlackHostError("SLACK_STOP_REQUEST_CHANGED");
        }
      }
      const result = expectedJobId
        ? await deps.agentManager.cancelAgentRunIfCurrent?.(conversation.agentId, {
            clientMessageId: `slack-${expectedJobId}`,
            // A Slack steer amended this same turn; Stop still names its original job.
            includeAmended: true,
          })
        : await deps.agentManager.cancelAgentRun(conversation.agentId);
      if (!result) throw new SlackHostError("SLACK_CANCEL_NOT_ACKNOWLEDGED");
      if (result.status === "refused") throw new SlackHostError("SLACK_CANCEL_NOT_ACKNOWLEDGED");
    },
  };
}
