// Joins the share service to the agent manager and registries that own chats and workspaces.
import { homedir } from "node:os";
import { PARENT_AGENT_ID_LABEL } from "@getpaseo/protocol/agent-labels";
import { getAgentProviderDefinition } from "@getpaseo/protocol/provider-manifest";
import { foldItems } from "@getpaseo/protocol/workspace-share-timeline";
import type { Logger } from "pino";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import type { AgentStorage } from "../../../server/agent/agent-storage.js";
import { ensureAgentLoaded } from "../../../server/agent/agent-loading.js";
import type { AgentStreamEvent } from "../../../server/agent/agent-sdk-types.js";
import type { WorkspaceRegistry } from "../../../server/workspace-registry.js";
import { isLocalOwnerPrincipalId } from "../../../server/authorization/local-owner.js";
import { BOT_CALL_REQUEST_LABEL } from "../../agent-session/bots/call-request/index.js";
import { toFeedEvent, toGuestItem, type ProjectionContext } from "./collab/guest-projection.js";
import { CODES, WorkspaceShareError } from "./error.js";
import type { SharedAgentView, WorkspaceShareHost } from "./service.js";
import { createTurnStopper } from "./turn-stop.js";

/** How often a joined turn is checked for having finished. */
const IDLE_CHECK_MS = 500;

/** Settles once the chat has no work in flight, so a stop can still reach a joined message. */
function untilIdle(agentManager: AgentManager, agentId: string): Promise<void> {
  return new Promise((resolve) => {
    const check = () => {
      if (!agentManager.hasInFlightRun(agentId)) {
        resolve();
        return;
      }
      setTimeout(check, IDLE_CHECK_MS).unref?.();
    };
    check();
  });
}

/** The manager publishes the turn to the Owner's clients; this only keeps it moving. */
async function drain(events: AsyncIterable<AgentStreamEvent>): Promise<void> {
  for await (const _event of events) {
    // Nothing is forwarded from here.
  }
}

type LiveAgent = ReturnType<AgentManager["getAgent"]>;
type StoredAgent = Awaited<ReturnType<AgentStorage["get"]>>;

/** What names the chat and places it, from the loaded chat or its saved record. */
function identity(agentId: string, live: LiveAgent, record: StoredAgent) {
  return {
    agentId,
    title: record?.title ?? live?.config?.title ?? "Chat",
    workspaceId: live?.workspaceId ?? record?.workspaceId ?? null,
    archived: Boolean(record?.archivedAt),
  };
}

/** A Manager or a chat run on another computer's model carries authority of its own. */
function runsForAnother(live: LiveAgent, record: StoredAgent): boolean {
  if (live?.config?.managerCoordinator === true) return true;
  if (record?.config?.managerCoordinator === true) return true;
  // The saved record counts too: a chat released from memory is still run on that model.
  return (
    live?.config?.remoteInference !== undefined || record?.config?.remoteInference !== undefined
  );
}

/** What the manager knows only while the chat is loaded. */
function activity(agentManager: AgentManager, live: LiveAgent) {
  if (!live) return { busy: false, pendingPermissions: 0, failed: false };
  return {
    busy: agentManager.hasInFlightRun(live.id),
    pendingPermissions: live.pendingPermissions.size,
    failed: live.lifecycle === "error",
  };
}

/** What the chat's records alone cannot say about whose it is. */
export interface ChatGuards {
  /** True when a Bots record names the chat. Throws when a record cannot be read. */
  botChat(agentId: string): Promise<boolean>;
  /** True for the Owner's local connections and paired Owner devices. */
  isOwnerPrincipal(principalId: string): boolean;
}

/** The Owner is this computer's own connection, or a paired device that manages it. */
export function ownerPrincipals(access: {
  requirePrincipal(principalId: string): { permissions: readonly string[] };
}): ChatGuards["isOwnerPrincipal"] {
  return (principalId) =>
    isLocalOwnerPrincipalId(principalId) ||
    access.requirePrincipal(principalId).permissions.includes("daemon.manage");
}

/** Labels of chats a Slack or chat channel connection runs for other people. */
const SERVICE_LABEL_PREFIXES = ["lyre.slack.", "lyre.channel."];

function labelledForAService(labels: Record<string, string>): boolean {
  if (BOT_CALL_REQUEST_LABEL in labels) return true;
  return Object.keys(labels).some((key) =>
    SERVICE_LABEL_PREFIXES.some((prefix) => key.startsWith(prefix)),
  );
}

type ChatOwner = NonNullable<StoredAgent>["owner"];

function ownedByAnother(owner: ChatOwner, guards: ChatGuards): boolean {
  if (!owner) return false;
  return owner.kind !== "device" || !guards.isOwnerPrincipal(owner.principalId);
}

interface ChatSources extends ChatGuards {
  agentManager: AgentManager;
  agentStorage: AgentStorage;
  logger: Logger;
}

/**
 * True for a Bot's, a Manager's, a service's or another computer's chat: it acts with more than
 * the Owner's own say, so it is never shared. Anything that cannot be read counts as true.
 */
async function belongsToAnother(
  sources: ChatSources,
  live: LiveAgent,
  record: StoredAgent,
  agentId: string,
  labels: Record<string, string>,
): Promise<boolean> {
  try {
    if (runsForAnother(live, record) || labelledForAService(labels)) return true;
    if ([live?.owner, record?.owner].some((owner) => ownedByAnother(owner, sources))) return true;
    if (await sources.agentManager.isHostMetadataProtectedAgent(agentId)) return true;
    return await sources.botChat(agentId);
  } catch {
    sources.logger.warn(
      { code: CODES.AGENT_MANAGED },
      "A chat could not be checked, so it is treated as one that can't be shared",
    );
    return true;
  }
}

/** The mode the chat runs in now, named as its agent names it. */
function modeName(live: LiveAgent, record: StoredAgent): string | null {
  const provider = live?.provider ?? record?.provider;
  const id = live ? live.currentModeId : (record?.lastModeId ?? record?.config?.modeId);
  if (!provider || !id) return null;
  try {
    return getAgentProviderDefinition(provider).modes.find((mode) => mode.id === id)?.label ?? id;
  } catch {
    // A custom agent the app has no names for.
    return id;
  }
}

async function sharedAgentView(
  sources: ChatSources,
  agentId: string,
): Promise<SharedAgentView | null> {
  const { agentManager, agentStorage } = sources;
  const record = await agentStorage.get(agentId);
  const live = agentManager.getAgent(agentId);
  if ((!record && !live) || record?.internal || live?.internal) return null;
  const labels = { ...record?.labels, ...live?.labels };
  return {
    ...identity(agentId, live, record),
    hasParent: Boolean(labels[PARENT_AGENT_ID_LABEL]),
    managed: await belongsToAnother(sources, live, record, agentId, labels),
    mode: modeName(live, record),
    ...activity(agentManager, live),
  };
}

/** Paths in a chat are shown to guests relative to its folder, or with the home folder as `~`. */
async function projectionContext(
  agentManager: AgentManager,
  agentStorage: AgentStorage,
  agentId: string,
): Promise<ProjectionContext> {
  const cwd =
    agentManager.getAgent(agentId)?.config?.cwd ?? (await agentStorage.get(agentId))?.cwd ?? null;
  return { cwd, home: homedir() };
}

export function createWorkspaceShareHost(
  input: ChatSources & {
    workspaces: Pick<WorkspaceRegistry, "get" | "subscribeToMutations">;
    routes: WorkspaceShareHost["routes"];
    paid: WorkspaceShareHost["paid"];
    /** A guest wrote to this agent, so it may no longer act on the Owner's behalf for them. */
    onGuestMessage?: (agentId: string) => void;
  },
): WorkspaceShareHost {
  const { agentManager, agentStorage, logger } = input;
  const load = (agentId: string) =>
    ensureAgentLoaded(agentId, { agentManager, agentStorage, logger });
  const turns = createTurnStopper(async (agentId, clientMessageId) => {
    // Revoking stops the turn even after something else was added to it.
    const result = await agentManager.cancelAgentRunIfCurrent(agentId, {
      clientMessageId,
      includeAmended: true,
    });
    return result.status !== "not_current";
  });

  return {
    paid: input.paid,
    async workspace(id) {
      const record = await input.workspaces.get(id);
      if (!record) return null;
      return {
        id: record.workspaceId,
        label: record.title ?? record.displayName,
        archived: Boolean(record.archivedAt),
      };
    },
    agent: (agentId) => sharedAgentView(input, agentId),
    async history(agentId) {
      await ensureAgentLoaded(agentId, {
        agentManager,
        agentStorage,
        purpose: "history",
        logger,
      });
      const context = await projectionContext(agentManager, agentStorage, agentId);
      const { rows, epoch } = await agentManager.fetchTimeline(agentId, {
        direction: "tail",
        limit: 0,
      });
      const last = rows.reduce((max, row) => Math.max(max, row.seq), -1);
      return {
        items: foldItems(rows.flatMap((row) => toGuestItem(row.item, context) ?? [])),
        through: last >= 0 ? { epoch, seq: last } : null,
      };
    },
    async send(agentId, prompt, clientMessageId, admit) {
      await load(agentId);
      // Sending into a waiting request would dismiss it, which is answering it.
      const assertNothingWaiting = () => {
        if ((agentManager.getAgent(agentId)?.pendingPermissions.size ?? 0) > 0)
          throw new WorkspaceShareError(CODES.AGENT_BUSY);
      };
      assertNothingWaiting();
      input.onGuestMessage?.(agentId);
      const options = {
        clientMessageId,
        goalUserRequest: false,
        // Another agent must not receive text a guest influenced.
        suppressRoutineCompletion: true,
      };
      const run = (events: AsyncIterable<AgentStreamEvent>) => {
        turns.begin(agentId, clientMessageId);
        return {
          done: drain(events).finally(() => turns.finish(clientMessageId)),
          steered: false,
        };
      };
      if (agentManager.hasInFlightRun(agentId)) {
        await admit();
        // Join the running turn; a program that cannot take it restarts the turn with it.
        const result = await agentManager.steerOrReplaceActiveTurn(agentId, prompt, {
          ...options,
          assertCanRun: assertNothingWaiting,
          assertAdmissionCurrent: admit,
        });
        if (result.status === "steered")
          return { done: untilIdle(agentManager, agentId), steered: true };
        if (result.status === "replaced") return run(result.iterator);
      }
      return run(
        agentManager.streamAgent(agentId, prompt, { ...options, assertAdmissionCurrent: admit }),
      );
    },
    async stop(agentId, clientMessageId, steered) {
      // A message that joined someone else's turn can only be stopped with that turn.
      if (steered) await agentManager.cancelAgentRun(agentId);
      else await turns.stop(agentId, clientMessageId);
    },
    markPendingPermissions: (agentId) => agentManager.markSharedPermissions(agentId),
    onTimeline(wanted, listener) {
      return agentManager.subscribe(
        (event) => {
          if (event.type === "timeline_replacement") {
            if (wanted(event.agentId)) listener(event.agentId, { type: "reset" });
            return;
          }
          if (event.type !== "agent_stream" || !wanted(event.agentId)) return;
          const cwd = agentManager.getAgent(event.agentId)?.config?.cwd ?? null;
          const projected = toFeedEvent(event.event, { cwd, home: homedir() });
          // Guests learn the chat's state from the share, so only rows are passed on.
          if (projected?.type !== "item") return;
          const position =
            event.seq !== undefined && event.epoch !== undefined
              ? { epoch: event.epoch, seq: event.seq }
              : undefined;
          listener(event.agentId, { ...projected, ...(position ? { position } : {}) });
        },
        { replayState: false },
      );
    },
    onAgentChange(listener) {
      return agentManager.subscribe(
        (event) => {
          if (event.type === "agent_state") listener(event.agent.id);
          // History rows are checked as they are passed on, so they are not a change of the chat.
          else if (
            event.type === "agent_removed" ||
            (event.type === "agent_stream" && event.event.type !== "timeline")
          )
            listener(event.agentId);
        },
        { replayState: false },
      );
    },
    onChatLabels: (listener) => agentManager.subscribeLabelWrites(listener),
    onWorkspaceChange(listener) {
      return input.workspaces.subscribeToMutations?.(() => listener()) ?? (() => {});
    },
    routes: input.routes,
  };
}
