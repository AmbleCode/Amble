/** Which reply the Live Activity follows, and what changed since it was last written. */

export interface ReplyAgent {
  serverId: string;
  id: string;
  workspaceId?: string;
  title: string | null;
  status: string;
  lastUserMessageAt: Date | null;
  waiting: boolean;
}

export type ReplyPhase = "working" | "waiting" | "done" | "failed";

export interface ShownReply {
  key: string;
  serverId: string;
  agentId: string;
  workspaceId?: string;
  title: string | null;
  startedAt: number;
  phase: ReplyPhase;
}

export type ReplyChange =
  | { type: "start"; reply: ShownReply }
  | { type: "update"; reply: ShownReply }
  | { type: "end"; reply: ShownReply };

const keyOf = (agent: ReplyAgent) => `${agent.serverId}:${agent.id}`;
const isRunning = (agent: ReplyAgent) => agent.status === "running";

function runningPhase(agent: ReplyAgent): ReplyPhase {
  return agent.waiting ? "waiting" : "working";
}

/**
 * The newest running chat a person wrote to. Delegated agents have no message from a person,
 * so they never take over the Lock Screen.
 */
function pickReply(agents: readonly ReplyAgent[]): ReplyAgent | null {
  let newest: ReplyAgent | null = null;
  for (const agent of agents) {
    if (!isRunning(agent) || !agent.lastUserMessageAt) continue;
    if (!newest || agent.lastUserMessageAt > newest.lastUserMessageAt!) newest = agent;
  }
  return newest;
}

/** One activity at a time: it stays with its chat until that reply ends or a newer one starts. */
export function nextReplyChanges(input: {
  shown: ShownReply | null;
  agents: readonly ReplyAgent[];
  now: number;
}): { shown: ShownReply | null; changes: ReplyChange[] } {
  const { agents, now } = input;
  let shown = input.shown;
  const changes: ReplyChange[] = [];
  const current = shown ? agents.find((agent) => keyOf(agent) === shown!.key) : undefined;
  const picked = pickReply(agents);

  if (shown && current) {
    const superseded =
      picked !== null &&
      keyOf(picked) !== shown.key &&
      picked.lastUserMessageAt!.getTime() > shown.startedAt;
    if (!isRunning(current) || superseded) {
      const phase: ReplyPhase = current.status === "error" ? "failed" : "done";
      changes.push({ type: "end", reply: { ...shown, phase } });
      shown = null;
    } else {
      const next = { ...shown, title: current.title, phase: runningPhase(current) };
      if (next.phase !== shown.phase || next.title !== shown.title) {
        changes.push({ type: "update", reply: next });
        shown = next;
      }
    }
  }
  // A chat missing from the list (its computer is out of reach) keeps its last state.

  if (!shown && picked) {
    shown = {
      key: keyOf(picked),
      serverId: picked.serverId,
      agentId: picked.id,
      workspaceId: picked.workspaceId,
      title: picked.title,
      startedAt: now,
      phase: runningPhase(picked),
    };
    changes.push({ type: "start", reply: shown });
  }
  return { shown, changes };
}
