import type { Agent, SessionState } from "@/stores/session-store";
import type { WatchTarget } from "./controller";
import type { WatchStatus } from "./contract";
import { prepareCrossHostPermissionResponse } from "@/features/cross-host/cross-host-orchestration";
import { prepareWatchCommand, watchCommandText } from "./command";

export interface PhoneWatchConnection {
  online: boolean;
  identity: string;
  permissions: readonly string[] | undefined;
}
type PhoneSession = Pick<
  SessionState,
  "agents" | "workspaces" | "agentStreamTail" | "hasHydratedAgents"
> & {
  /** Live permission requests by key; the chat card prefers these over the agent snapshot. */
  pendingPermissions?: SessionState["pendingPermissions"];
};
export interface PhoneWatchSource {
  hosts: readonly { serverId: string; label: string }[];
  sessions: Record<string, PhoneSession | undefined>;
  connection(serverId: string): PhoneWatchConnection | null;
  isWorking(serverId: string, agent: Agent): boolean;
  /** A reply read for the watch, when it is newer than the messages the phone holds. */
  reply?(serverId: string, agent: Agent, held: string): string;
}

type PendingRequest = Agent["pendingPermissions"][number];

interface WatchActionIds {
  allow?: string;
  deny?: string;
}

/**
 * The actions the wrist names itself. OpenCode lists "once" and "always" (allow) and "reject"
 * (deny), and the generic validator will not guess between them, so the wrist names the one-time
 * allow and the deny. It never names "always". Another provider's action ids are not known to be
 * non-lasting, so those stay on the phone.
 */
function watchActionIds(request: PendingRequest): WatchActionIds {
  if (request.provider !== "opencode") return {};
  const lists = (id: string, behavior: "allow" | "deny") =>
    request.actions?.some((action) => action.id === id && action.behavior === behavior) ?? false;
  return {
    ...(lists("once", "allow") ? { allow: "once" } : {}),
    ...(lists("reject", "deny") ? { deny: "reject" } : {}),
  };
}

/**
 * The one pending request the watch may answer, or undefined. Reuses the cross-host
 * validator: if either decision needs a chosen action (ACP rules, lasting allow, plans,
 * questions, unknown providers) the answer stays on the phone. The only chosen action is a
 * one-time allow; the watch never selects "always".
 */
export function watchApprovalFor(
  agent: Pick<Agent, "pendingPermissions">,
): WatchTarget["approval"] | undefined {
  const requests = agent.pendingPermissions;
  if (requests.length !== 1) return undefined;
  const request = requests[0]!;
  if (request.kind !== "tool") return undefined;
  const listsActions = request.actions?.length ? watchActionIds(request) : {};
  const allowActionId = listsActions.allow;
  const denyActionId = listsActions.deny;
  try {
    prepareCrossHostPermissionResponse(requests, request.id, {
      behavior: "allow",
      ...(allowActionId ? { selectedActionId: allowActionId } : {}),
    });
    prepareCrossHostPermissionResponse(requests, request.id, {
      behavior: "deny",
      ...(denyActionId ? { selectedActionId: denyActionId } : {}),
    });
  } catch {
    return undefined;
  }
  return {
    requestId: request.id,
    title: request.title?.trim() || request.name,
    detail: request.description?.trim() || request.name,
    ...watchCommand(request),
    ...(allowActionId ? { allowActionId } : {}),
    ...(denyActionId ? { denyActionId } : {}),
  };
}

/** The full command, redacted and capped. Absent when the request has no command-shaped text. */
function watchCommand(
  request: PendingRequest,
): Pick<
  NonNullable<WatchTarget["approval"]>,
  "command" | "commandTruncated" | "commandRedacted"
> | null {
  const text = watchCommandText({
    name: request.name,
    title: request.title,
    description: request.description,
    input: request.input,
  });
  const prepared = prepareWatchCommand(text);
  if (!prepared) return null;
  return {
    command: prepared.command,
    commandTruncated: prepared.truncated,
    commandRedacted: prepared.redacted,
  };
}

/**
 * The agent's pending requests, read the way the chat card reads them: the live requests first,
 * then the agent snapshot. The snapshot list can be empty while the live one holds the request.
 */
export function pendingRequestsFor(
  session: Pick<PhoneSession, "pendingPermissions">,
  agent: Pick<Agent, "id" | "pendingPermissions">,
): PendingRequest[] {
  const live: PendingRequest[] = [];
  for (const pending of session.pendingPermissions?.values() ?? []) {
    if (pending.agentId === agent.id) live.push(pending.request);
  }
  return live.length ? live : agent.pendingPermissions;
}

/** What a chat waits on, for requests the wrist cannot answer as well as those it can. */
function pendingSummary(pending: readonly PendingRequest[]): Pick<WatchTarget, "pending"> {
  const request = pending[0];
  if (!request) return {};
  return {
    pending: {
      requestId: request.id,
      kind: request.kind,
      count: pending.length,
      summary: request.title?.trim() || request.description?.trim() || request.name,
    },
  };
}

function agentStatus(agent: Agent, hasPending: boolean, working: boolean): WatchStatus {
  if (hasPending || agent.attentionReason === "permission") return "needsInput";
  if (agent.status === "error" || agent.attentionReason === "error") return "error";
  if (working) return "working";
  if (agent.requiresAttention && agent.attentionReason === "finished") return "ready";
  return "idle";
}

/** The newest reply in the messages the phone holds for a chat. */
function heldReply(session: PhoneSession, agentId: string): string {
  const latest = session.agentStreamTail
    .get(agentId)
    ?.findLast((item) => item.kind === "assistant_message");
  return latest?.kind === "assistant_message" ? latest.text : "";
}

function workspaceProjectLabel(workspace: {
  projectCustomName?: string | null;
  projectDisplayName: string | null;
}): string {
  return workspace.projectCustomName || workspace.projectDisplayName || "";
}

/** Only live, host-filtered development sessions can contribute watch data. */
export function readPhoneWatchTargets(source: PhoneWatchSource): WatchTarget[] {
  const result: WatchTarget[] = [];
  for (const host of source.hosts) {
    const session = source.sessions[host.serverId];
    const connection = source.connection(host.serverId);
    if (
      !session?.hasHydratedAgents ||
      !connection?.online ||
      !connection.permissions?.includes("workspace.read") ||
      !connection.permissions.includes("workspace.write")
    )
      continue;
    for (const agent of session.agents.values()) {
      const workspace = agent.workspaceId ? session.workspaces.get(agent.workspaceId) : null;
      if (agent.archivedAt || !workspace || workspace.archivingAt) continue;
      const held = heldReply(session, agent.id);
      const pending = pendingRequestsFor(session, agent);
      result.push({
        serverId: host.serverId,
        agentId: agent.id,
        identity: JSON.stringify([connection.identity, workspace.id, workspace.projectId]),
        title: agent.title?.trim() || "Untitled agent",
        computer: host.label,
        project: workspaceProjectLabel(workspace),
        status: agentStatus(agent, pending.length > 0, source.isWorking(host.serverId, agent)),
        latestReply: source.reply?.(host.serverId, agent, held) ?? held,
        updatedAt: agent.lastActivityAt.getTime(),
        approval: watchApprovalFor({ pendingPermissions: pending }),
        ...pendingSummary(pending),
      });
    }
  }
  return result;
}
