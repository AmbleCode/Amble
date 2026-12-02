import type { Agent, WorkspaceDescriptor } from "@/stores/session-store";
import type { StreamItem, TodoEntry, ToolCallItem } from "@/types/stream";

export interface LiveWireSession {
  agents: ReadonlyMap<string, Agent>;
  workspaces: ReadonlyMap<string, WorkspaceDescriptor>;
  agentTasks: ReadonlyMap<string, TodoEntry[]>;
  agentStreamTail: ReadonlyMap<string, StreamItem[]>;
  agentStreamHead: ReadonlyMap<string, StreamItem[]>;
}

export interface LiveWireRow {
  key: string;
  serverId: string;
  agentId: string;
  workspaceId: string;
  projectId: string;
  projectName: string;
  title: string;
  kind: "assignment" | "task" | "message" | "handoff";
  status: string;
  text: string;
  timestamp: Date | null;
}

type RowContext = Pick<
  LiveWireRow,
  "serverId" | "agentId" | "workspaceId" | "projectId" | "projectName" | "title"
>;

// Only exact known coordination operations qualify; ordinary chat is not coordination.
function coordinationKind(name: string): LiveWireRow["kind"] | null {
  const leaf = name
    .trim()
    .toLowerCase()
    .split(/__|[./:]/)
    .at(-1);
  if (leaf === "send_agent_prompt" || leaf === "send_agent_message") return "message";
  if (leaf === "create_agent") return "assignment";
  if (leaf === "handoff") return "handoff";
  return null;
}

function inputText(input: unknown): string {
  if (!input || typeof input !== "object") return "";
  const fields = input as Record<string, unknown>;
  for (const key of ["message", "prompt", "initialPrompt", "task", "instructions", "title"]) {
    if (typeof fields[key] === "string") return fields[key].slice(0, 2000);
  }
  return "";
}

function contextForAgent(
  serverId: string,
  agent: Agent,
  session: LiveWireSession,
): RowContext | null {
  const workspace = agent.workspaceId ? session.workspaces.get(agent.workspaceId) : undefined;
  const projectId = workspace?.projectId ?? agent.projectPlacement?.projectKey;
  if (!projectId || agent.archivedAt) return null;
  return {
    serverId,
    agentId: agent.id,
    workspaceId: workspace?.id ?? agent.workspaceId ?? "",
    projectId,
    projectName: workspace?.projectDisplayName ?? agent.projectPlacement?.projectName ?? projectId,
    title: agent.title ?? agent.id,
  };
}

function assignmentRow(
  base: RowContext,
  agent: Agent,
  session: LiveWireSession,
): LiveWireRow | null {
  const parent = agent.parentAgentId ? session.agents.get(agent.parentAgentId) : undefined;
  if (!parent) return null;
  const parentContext = contextForAgent(base.serverId, parent, session);
  // An absent, archived or differently scoped parent cannot be disclosed from a label alone.
  if (!parentContext || parentContext.projectId !== base.projectId) return null;
  let status: string = agent.status;
  if (agent.turn.phase === "open") status = "running";
  else if (status === "running") status = "idle";
  return {
    ...base,
    key: `${base.serverId}\u0000${agent.id}\u0000assignment`,
    kind: "assignment",
    status,
    text: `${parentContext.title} → ${base.title}`,
    timestamp: null,
  };
}

function toolProjection(item: ToolCallItem): { kind: LiveWireRow["kind"]; text: string } | null {
  if (item.payload.source === "orchestrator") {
    const kind = coordinationKind(item.payload.data.toolName);
    return kind ? { kind, text: inputText(item.payload.data.arguments) } : null;
  }
  const { detail, name } = item.payload.data;
  if (detail.type === "sub_agent") return { kind: "assignment", text: detail.description ?? "" };
  const kind = coordinationKind(name);
  return kind
    ? { kind, text: inputText(detail.type === "unknown" ? detail.input : undefined) }
    : null;
}

function cachedRows(base: RowContext, session: LiveWireSession): LiveWireRow[] {
  const cached = new Map<string, StreamItem>();
  for (const item of [
    ...(session.agentStreamTail.get(base.agentId) ?? []),
    ...(session.agentStreamHead.get(base.agentId) ?? []),
  ])
    cached.set(item.id, item);
  const rows: LiveWireRow[] = [];
  for (const item of cached.values()) {
    if (item.kind !== "tool_call") continue;
    const projected = toolProjection(item);
    if (!projected) continue;
    rows.push({
      ...base,
      ...projected,
      key: `${base.serverId}\u0000${base.agentId}\u0000${item.id}`,
      status: item.payload.data.status,
      timestamp: item.timestamp,
    });
  }
  return rows;
}

function agentRows(base: RowContext, agent: Agent, session: LiveWireSession): LiveWireRow[] {
  const assignment = assignmentRow(base, agent, session);
  const rows = assignment ? [assignment] : [];
  for (const [index, task] of (session.agentTasks.get(agent.id) ?? []).entries()) {
    rows.push({
      ...base,
      key: `${base.serverId}\u0000${agent.id}\u0000task-${task.id ?? index}`,
      kind: "task",
      status: task.status ?? (task.completed ? "completed" : "pending"),
      text: task.text,
      timestamp: null,
    });
  }
  return [...rows, ...cachedRows(base, session)];
}

/** Read-only projection of authorized directory/task/cache data, never a persisted event log. */
export function buildLiveWireRows(
  sessions: Record<string, LiveWireSession | undefined>,
  scope: { serverIds: readonly string[]; serverId: string | null; projectKey: string | null },
): LiveWireRow[] {
  const rows: LiveWireRow[] = [];
  for (const serverId of scope.serverIds) {
    if (scope.serverId !== null && serverId !== scope.serverId) continue;
    const session = sessions[serverId];
    if (!session) continue;
    for (const agent of session.agents.values()) {
      const base = contextForAgent(serverId, agent, session);
      if (!base) continue;
      if (scope.projectKey !== null && scope.projectKey !== `${serverId}\u0000${base.projectId}`)
        continue;
      rows.push(...agentRows(base, agent, session));
    }
  }
  return rows.sort(
    (a, b) =>
      (b.timestamp?.getTime() ?? 0) - (a.timestamp?.getTime() ?? 0) || a.key.localeCompare(b.key),
  );
}
