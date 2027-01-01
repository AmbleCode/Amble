import { accessAdmits } from "./access-policy.js";
import {
  approvalCard,
  approvalScopesFor,
  isAnsweredApproval,
  permissionResponseFor,
} from "../channel-prompts/index.js";
import { createHash } from "node:crypto";

import type { AgentPermissionRequest } from "@getpaseo/protocol/agent-types";
import { safeChannelText } from "./service.js";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import type { AgentPromptInput } from "../../../server/agent/agent-sdk-types.js";
import { buildAgentPrompt } from "../../../server/agent/prompt-attachments.js";
import { writeUploadedFile } from "../../../server/file-upload/index.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";
import type { WorkspaceProvisioningService } from "../../../server/session/workspace-provisioning/workspace-provisioning-service.js";
import {
  botChatProfileQualified,
  type ProviderAccountSharingMetadata,
} from "../../models/model-lending/index.js";
import { ProjectScopePolicy } from "../../safety/project-scope-policy/index.js";
import type {
  ChannelConnection,
  ChannelConversation,
  ChannelExecution,
  ChannelInboundMessage,
} from "./contracts.js";
import { asOutsideWork } from "../../safety/amble-permissions/index.js";

export interface ChannelAgentAdapterDependencies {
  agentManager: Pick<
    AgentManager,
    | "getAgent"
    | "createAgent"
    | "streamAgent"
    | "cancelAgentRun"
    | "getTimeline"
    | "cancelAgentRunIfCurrent"
    | "respondToPermission"
  > & { loadStoredAgentHistory(agentId: string): Promise<unknown> };
  projects: Pick<ProjectRegistry, "get">;
  workspaces: Pick<WorkspaceRegistry, "get" | "listAll">;
  provisioning: Pick<WorkspaceProvisioningService, "createChatWorkspace">;
  paseoHome: string;
  /** Saved provider provenance; omitted means every native provider is treated as a subscription. */
  providerDefinition?: (provider: string) => ProviderAccountSharingMetadata | undefined;
}
const INLINE_FILE_LIMIT = 60_000;
/** A UTF-8 text file's content; undefined for anything binary. */
function readableText(data: string): string | undefined {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.from(data, "base64"));
    return text.includes("\u0000") ? undefined : text;
  } catch {
    return undefined;
  }
}
/**
 * General chat has no tools, so a text file is put in the prompt and any other file is named as
 * unreadable. Project work gets the saved file, which the agent reads under its usual permissions.
 */
async function promptFor(
  connection: ChannelConnection,
  message: ChannelInboundMessage,
  paseoHome: string,
): Promise<AgentPromptInput> {
  const files = message.files ?? [];
  if (!files.length)
    return message.images?.length ? buildAgentPrompt(message.text, message.images) : message.text;
  if (connection.mode === "project") {
    const attachments = await Promise.all(
      files.map((file) =>
        writeUploadedFile({
          paseoHome,
          fileName: file.name,
          mimeType: file.mimeType,
          bytes: Buffer.from(file.data, "base64"),
        }),
      ),
    );
    return buildAgentPrompt(message.text, message.images, attachments);
  }
  let room = INLINE_FILE_LIMIT;
  const parts = files.map((file) => {
    const content = readableText(file.data);
    if (content === undefined)
      return `[Attached file ${file.name} is not text and cannot be read in General chat.]`;
    const shown = content.slice(0, room);
    room -= shown.length;
    const cut = shown.length < content.length ? "\n[File cut here.]" : "";
    return `[Attached file ${file.name}]\n${shown}${cut}\n[End of ${file.name}]`;
  });
  return buildAgentPrompt([message.text, ...parts].join("\n\n"), message.images);
}
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function channelPrivatePrincipal(
  connection: ChannelConnection,
  message: ChannelInboundMessage,
) {
  const who = message.sharedRoom ? "shared-room" : message.userId;
  return `channel:${digest([connection.connectionId, connection.platform, message.workspaceId, message.channelId, who])}`;
}
function stableAgentId(key: string) {
  const hex = digest(key);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Compose existing provider, permission and workspace owners without a new runtime. */
export function createChannelAgentExecutionAdapter(
  deps: ChannelAgentAdapterDependencies,
): ChannelExecution {
  function policy(connection: ChannelConnection, message: ChannelInboundMessage) {
    return new ProjectScopePolicy(
      {
        principalId: channelPrivatePrincipal(connection, message),
        projectIds:
          connection.mode === "project" && connection.projectId ? [connection.projectId] : [],
      },
      {
        projects: deps.projects,
        workspaces: deps.workspaces,
        agent: async (id) => deps.agentManager.getAgent(id),
      },
    );
  }
  function owns(
    connection: ChannelConnection,
    message: ChannelInboundMessage,
    conversation: ChannelConversation,
  ) {
    const agent = deps.agentManager.getAgent(conversation.agentId);
    return (
      !!agent &&
      agent.workspaceId === conversation.workspaceId &&
      agent.owner?.kind === "device" &&
      agent.owner.principalId === channelPrivatePrincipal(connection, message) &&
      agent.labels["amble.channel.connection"] === connection.connectionId &&
      agent.labels["amble.channel.mode"] === connection.mode &&
      agent.provider === connection.provider &&
      agent.config.provider === connection.provider &&
      (connection.mode !== "chat" || agent.config.remoteInference === true)
    );
  }
  async function conversationAllowed(
    connection: ChannelConnection,
    message: ChannelInboundMessage,
    conversation: ChannelConversation,
  ) {
    if (!deps.agentManager.getAgent(conversation.agentId)) {
      try {
        await deps.agentManager.loadStoredAgentHistory(conversation.agentId);
      } catch {
        return false;
      }
    }
    if (!owns(connection, message, conversation)) return false;
    const workspace = await deps.workspaces.get(conversation.workspaceId);
    const project = workspace?.projectId ? await deps.projects.get(workspace.projectId) : null;
    if (!workspace || workspace.archivedAt || !project || project.archivedAt) return false;
    if (connection.mode === "chat") return true;
    return (
      workspace.projectId === connection.projectId &&
      (await policy(connection, message).allowsAgent(conversation.agentId))
    );
  }
  const adapter: ChannelExecution = {
    async authorize(connection, message, conversation) {
      if (
        !connection.enabled ||
        (connection.mode === "chat" &&
          !botChatProfileQualified(
            connection.provider,
            deps.providerDefinition?.(connection.provider),
          ))
      )
        return false;
      if (connection.mode === "project") {
        if (!connection.projectId) return false;
        const project = await deps.projects.get(connection.projectId);
        if (!project || project.archivedAt) return false;
      }
      if (!message) return !conversation;
      if (
        connection.platform !== message.platform ||
        !accessAdmits(connection, {
          userId: message.userId,
          channelId: message.channelId,
          chatKind: message.chatKind,
          skipSenderRules: true,
        })
      )
        return false;
      if (
        connection.mode === "project" &&
        !(await policy(connection, message).allowsProject(connection.projectId!))
      )
        return false;
      if (!conversation) return true;
      return conversationAllowed(connection, message, conversation);
    },
    async create(connection, message, key, signal) {
      if (signal.aborted || !(await adapter.authorize(connection, message)))
        throw new Error("CHANNEL_SCOPE_DENIED");
      const id = stableAgentId(key);
      // Deterministic identity recovers a lost create reply without creating a
      // second agent. Read persisted metadata before attempting creation.
      if (!deps.agentManager.getAgent(id)) {
        try {
          await deps.agentManager.loadStoredAgentHistory(id);
        } catch {
          /* A never-created identity is expected. */
        }
      }
      const existing = deps.agentManager.getAgent(id);
      if (existing) {
        if (!existing.workspaceId) throw new Error("CHANNEL_CONVERSATION_DENIED");
        const conversation = { agentId: id, workspaceId: existing.workspaceId };
        if (!(await adapter.authorize(connection, message, conversation)))
          throw new Error("CHANNEL_CONVERSATION_DENIED");
        return conversation;
      }
      const workspace =
        connection.mode === "chat"
          ? await deps.provisioning.createChatWorkspace(deps.paseoHome, {
              expectsInitialAgent: true,
            })
          : (await deps.workspaces.listAll())
              .filter((entry) => entry.projectId === connection.projectId && !entry.archivedAt)
              .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
      if (!workspace || signal.aborted) throw new Error("CHANNEL_WORKSPACE_DENIED");
      if (
        connection.mode === "project" &&
        !(await policy(connection, message).allowsWorkspace(workspace.workspaceId))
      )
        throw new Error("CHANNEL_WORKSPACE_DENIED");
      if (signal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
      // Somebody in the chat app will write here, so the chat is marked before it is opened.
      const agent = await asOutsideWork(() =>
        deps.agentManager.createAgent(
          {
            provider: connection.provider,
            cwd: workspace.cwd,
            ...(connection.mode === "chat" ? { remoteInference: true } : {}),
          },
          id,
          {
            workspaceId: workspace.workspaceId,
            owner: { kind: "device", principalId: channelPrivatePrincipal(connection, message) },
            labels: {
              "amble.channel.connection": connection.connectionId,
              "amble.channel.mode": connection.mode,
              "amble.channel.platform": connection.platform,
            },
            initialTitle: `${
              {
                "microsoft-teams": "Teams",
                discord: "Discord",
                telegram: "Telegram",
                matrix: "Matrix",
                mattermost: "Mattermost",
                "google-chat": "Google Chat",
                "whatsapp-cloud": "WhatsApp",
                email: "Email",
                sms: "SMS",
                line: "LINE",
                webex: "Webex",
                zulip: "Zulip",
                rocketchat: "Rocket.Chat",
                feishu: "Feishu / Lark",
                dingtalk: "DingTalk",
                wecom: "WeCom",
                qq: "QQ",
                irc: "IRC",
                "nextcloud-talk": "Nextcloud Talk",
                "synology-chat": "Synology Chat",
                imessage: "iMessage",
                a2a: "A2A",
              }[connection.platform] ?? connection.platform
            } conversation`,
          },
        ),
      );
      const conversation = { agentId: agent.id, workspaceId: workspace.workspaceId };
      if (signal.aborted || !(await adapter.authorize(connection, message, conversation))) {
        await deps.agentManager.cancelAgentRun(agent.id);
        throw new Error("CHANNEL_CONVERSATION_DENIED");
      }
      return conversation;
    },
    async run(connection, message, conversation, signal, assertLive, interaction, onText) {
      assertLive();
      if (!(await adapter.authorize(connection, message, conversation)))
        throw new Error("CHANNEL_CONVERSATION_DENIED");
      const agent = deps.agentManager.getAgent(conversation.agentId)!;
      if (agent.pendingPermissions.size || agent.activeTurnId)
        return {
          status: "needs_input",
          text: "Open this conversation in Amble to review the existing request before continuing.",
        };
      // Approval cards go only to the turn's author, only for project work, and never for
      // sign-in or code requests (those carry their own private flow). Anything not answered
      // stays pending in Amble exactly as before.
      async function approveInChat(
        request: AgentPermissionRequest,
      ): Promise<"handled" | "needs_input" | "canceled"> {
        if (!interaction || connection.mode !== "project") return "needs_input";
        if (request.name.startsWith("site_login")) return "needs_input";
        // Keys are typed into Amble's own card; a chat app never gets an Allow button for it.
        if (request.name === "secure_key_entry") return "needs_input";
        const requestId = request.id;
        const card = approvalCard(request, agent.config.cwd);
        const detail = safeChannelText(card.detail, 256_000);
        const status = await interaction.requestApproval({
          title: safeChannelText(card.title).slice(0, 150),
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
        // Owner-only: the author must still be allowlisted for this project at answer time.
        if (!(await adapter.authorize(connection, message, conversation)))
          throw new Error("CHANNEL_CONVERSATION_DENIED");
        const live = deps.agentManager.getAgent(conversation.agentId);
        // A request already settled in Amble (or lost) cannot be answered from a stale card.
        if (!live?.pendingPermissions.has(requestId)) return "needs_input";
        await deps.agentManager.respondToPermission(
          conversation.agentId,
          requestId,
          permissionResponseFor(status, request),
        );
        return "handled";
      }
      const abort = () => {
        void adapter.cancel(conversation, message.eventId).catch(() => undefined);
      };
      signal.addEventListener("abort", abort, { once: true });
      let text = "",
        complete = false,
        truncated = false;
      try {
        const prompt = await promptFor(connection, message, deps.paseoHome);
        assertLive();
        const events = deps.agentManager.streamAgent(conversation.agentId, prompt, {
          clientMessageId: `channel-${message.eventId}`,
          assertCanRun: () => {
            assertLive();
            if (!owns(connection, message, conversation))
              throw new Error("CHANNEL_CONVERSATION_DENIED");
          },
          assertRemoteExecutionAuthority: async () => {
            assertLive();
            if (!(await adapter.authorize(connection, message, conversation)))
              throw new Error("CHANNEL_RESOURCE_DENIED");
          },
          remoteExecutionActor: { kind: "owner" },
        });
        for await (const event of events) {
          assertLive();
          if (event.type === "timeline" && event.item.type === "assistant_message") {
            truncated ||= text.length + event.item.text.length > 30_000;
            text = (text + event.item.text).slice(0, 30_000);
            // Project answers never reach the chat, so they are not streamed to it either.
            if (connection.mode === "chat") onText?.(text);
          }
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
          if (event.type === "turn_completed") complete = true;
          if (event.type === "turn_failed") throw new Error("CHANNEL_PROVIDER_FAILED");
          if (event.type === "turn_canceled")
            return { status: "canceled", text: "Stopped this Amble conversation." };
        }
        if (!complete) throw new Error("CHANNEL_TURN_OUTCOME_UNKNOWN");
        let answer =
          "The turn completed without an available text answer. Open this conversation in Amble to inspect it.";
        if (text.trim())
          answer =
            text + (truncated ? "\n\n[Reply truncated. Open Amble for the complete answer.]" : "");
        if (connection.mode === "project")
          answer =
            "Finished this project request. Open Amble to review the changes and test results.";
        return {
          status: "completed",
          text: answer,
        };
      } finally {
        signal.removeEventListener("abort", abort);
      }
    },
    async cancel(conversation, expectedEventId) {
      if (expectedEventId) {
        const latest = (await deps.agentManager.getTimeline(conversation.agentId)).findLast(
          (item) => item.type === "user_message",
        );
        if (
          !latest ||
          latest.type !== "user_message" ||
          (latest.clientMessageId ?? latest.messageId) !== `channel-${expectedEventId}`
        )
          throw new Error("CHANNEL_STOP_REQUEST_CHANGED");
      }
      const result = expectedEventId
        ? await deps.agentManager.cancelAgentRunIfCurrent(conversation.agentId, {
            clientMessageId: `channel-${expectedEventId}`,
          })
        : await deps.agentManager.cancelAgentRun(conversation.agentId);
      if (!result || result.status === "refused")
        throw new Error("CHANNEL_CANCEL_NOT_ACKNOWLEDGED");
    },
  };
  return adapter;
}
