import { describe, expect, it, vi } from "vitest";
import type { Agent } from "@/stores/session-store";
import {
  countFinishedWorkspaceChats,
  runCloseFinishedChats,
  selectFinishedWorkspaceChatIds,
} from "./finished-agent-chats";

function agent(input: {
  id: string;
  workspaceId?: string;
  status?: Agent["status"];
  turn?: Agent["turn"];
  requiresAttention?: boolean;
  attentionReason?: Agent["attentionReason"];
  pendingPermissionCount?: number;
  archivedAt?: string | null;
  parentAgentId?: string | null;
  updatedAt?: Date;
  lastActivityAt?: Date;
  lastUserMessageAt?: Date | null;
  backgroundWork?: Agent["backgroundWork"];
}): Agent {
  return {
    serverId: "host-a",
    id: input.id,
    provider: "codex",
    status: input.status ?? "idle",
    turn:
      input.turn ??
      (input.status === "running"
        ? {
            phase: "open",
            turnId: "turn-1",
            startedAt: null,
            cancellationRequestId: null,
          }
        : { phase: "idle", cancellationRequestId: null }),
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: input.updatedAt ?? new Date("2026-01-01T00:00:00.000Z"),
    lastUserMessageAt: input.lastUserMessageAt ?? null,
    lastActivityAt: input.lastActivityAt ?? new Date("2026-01-01T00:00:00.000Z"),
    capabilities: {
      supportsStreaming: true,
      supportsSessionPersistence: true,
      supportsDynamicModes: true,
      supportsMcpServers: true,
      supportsReasoningStream: true,
      supportsToolInvocations: true,
    },
    currentModeId: null,
    availableModes: [],
    pendingPermissions: Array.from({ length: input.pendingPermissionCount ?? 0 }, (_, index) => ({
      id: `permission-${index}`,
      provider: "codex",
      name: "shell",
      kind: "tool",
      input: {},
    })),
    persistence: null,
    title: null,
    cwd: "/repo",
    workspaceId: input.workspaceId,
    model: null,
    requiresAttention: input.requiresAttention,
    attentionReason: input.attentionReason,
    attentionTimestamp: null,
    archivedAt: input.archivedAt ? new Date(input.archivedAt) : null,
    parentAgentId: input.parentAgentId ?? null,
    labels: {},
    backgroundWork: input.backgroundWork,
  };
}

function agentsMap(agents: Agent[]): Map<string, Agent> {
  return new Map(agents.map((entry) => [entry.id, entry]));
}

describe("finished workspace chats", () => {
  const now = Date.parse("2026-10-15T12:00:00Z");
  const gracePeriod = 5 * 60_000;

  it.each(["idle", "closed"] as const)(
    "retains a recently active %s chat until the full idle grace period elapses",
    (status) => {
      const input = {
        agents: agentsMap([
          agent({ id: "waiting", workspaceId: "ws-1", status, updatedAt: new Date(now) }),
        ]),
        workspaceId: "ws-1",
      };
      expect(selectFinishedWorkspaceChatIds({ ...input, now: now + gracePeriod - 1 })).toEqual([]);
      expect(countFinishedWorkspaceChats({ ...input, now: now + gracePeriod - 1 })).toBe(0);
      expect(selectFinishedWorkspaceChatIds({ ...input, now: now + gracePeriod })).toEqual([
        "waiting",
      ]);
      expect(countFinishedWorkspaceChats({ ...input, now: now + gracePeriod })).toBe(1);
    },
  );

  it.each(["updatedAt", "lastActivityAt", "lastUserMessageAt"] as const)(
    "restarts the wait after new %s even when the chat is already idle again",
    (field) => {
      const agents = agentsMap([agent({ id: "waiting", workspaceId: "ws-1" })]);
      expect(selectFinishedWorkspaceChatIds({ agents, workspaceId: "ws-1", now })).toEqual([
        "waiting",
      ]);
      agents.set("waiting", agent({ id: "waiting", workspaceId: "ws-1", [field]: new Date(now) }));
      expect(selectFinishedWorkspaceChatIds({ agents, workspaceId: "ws-1", now })).toEqual([]);
    },
  );

  it("retains chats with future or invalid activity times", () => {
    const agents = agentsMap([
      agent({ id: "future", workspaceId: "ws-1", updatedAt: new Date(now + 60_000) }),
      agent({ id: "invalid", workspaceId: "ws-1", lastActivityAt: new Date(NaN) }),
    ]);
    expect(selectFinishedWorkspaceChatIds({ agents, workspaceId: "ws-1", now })).toEqual([]);
  });

  it("selects idle root chats of the workspace", () => {
    const ids = selectFinishedWorkspaceChatIds({
      agents: agentsMap([
        agent({ id: "idle", workspaceId: "ws-1" }),
        agent({ id: "closed", workspaceId: "ws-1", status: "closed" }),
      ]),
      workspaceId: "ws-1",
    });
    expect(ids).toEqual(["idle", "closed"]);
  });

  it("excludes chats that are still running or initializing", () => {
    const ids = selectFinishedWorkspaceChatIds({
      agents: agentsMap([
        agent({ id: "running", workspaceId: "ws-1", status: "running" }),
        agent({ id: "initializing", workspaceId: "ws-1", status: "initializing" }),
        agent({
          id: "open-turn",
          workspaceId: "ws-1",
          status: "idle",
          turn: { phase: "open", turnId: null, startedAt: null, cancellationRequestId: null },
        }),
      ]),
      workspaceId: "ws-1",
    });
    expect(ids).toEqual([]);
  });

  it("excludes chats waiting on permission or unread attention", () => {
    const ids = selectFinishedWorkspaceChatIds({
      agents: agentsMap([
        agent({ id: "permission", workspaceId: "ws-1", pendingPermissionCount: 1 }),
        agent({
          id: "unread-finished",
          workspaceId: "ws-1",
          requiresAttention: true,
          attentionReason: "finished",
        }),
      ]),
      workspaceId: "ws-1",
    });
    expect(ids).toEqual([]);
  });

  it("excludes errored and archived chats", () => {
    const ids = selectFinishedWorkspaceChatIds({
      agents: agentsMap([
        agent({ id: "errored", workspaceId: "ws-1", status: "error" }),
        agent({ id: "archived", workspaceId: "ws-1", archivedAt: "2026-01-02T00:00:00.000Z" }),
      ]),
      workspaceId: "ws-1",
    });
    expect(ids).toEqual([]);
  });

  it("excludes chats of other workspaces", () => {
    const ids = selectFinishedWorkspaceChatIds({
      agents: agentsMap([
        agent({ id: "mine", workspaceId: "ws-1" }),
        agent({ id: "theirs", workspaceId: "ws-2" }),
        agent({ id: "unassigned" }),
      ]),
      workspaceId: "ws-1",
    });
    expect(ids).toEqual(["mine"]);
  });

  it("excludes same-workspace subagents and includes cross-workspace ones", () => {
    const parent = agent({ id: "parent", workspaceId: "ws-1" });
    const sameWorkspaceChild = agent({
      id: "child-same",
      workspaceId: "ws-1",
      parentAgentId: "parent",
    });
    const crossWorkspaceChild = agent({
      id: "child-cross",
      workspaceId: "ws-2",
      parentAgentId: "parent",
    });
    const agents = agentsMap([parent, sameWorkspaceChild, crossWorkspaceChild]);

    expect(selectFinishedWorkspaceChatIds({ agents, workspaceId: "ws-1" })).toEqual(["parent"]);
    expect(selectFinishedWorkspaceChatIds({ agents, workspaceId: "ws-2" })).toEqual([
      "child-cross",
    ]);
  });

  it("counts the same chats the selector returns", () => {
    const agents = agentsMap([
      agent({ id: "idle", workspaceId: "ws-1" }),
      agent({ id: "running", workspaceId: "ws-1", status: "running" }),
      agent({ id: "idle-2", workspaceId: "ws-1" }),
    ]);
    expect(countFinishedWorkspaceChats({ agents, workspaceId: "ws-1" })).toBe(2);
  });

  it.each(["idle", "closed"] as const)(
    "keeps a %s parent with a running child and excludes it from the count",
    (status) => {
      const agents = agentsMap([
        agent({ id: "parent", workspaceId: "ws-1", status }),
        agent({ id: "child", workspaceId: "ws-1", parentAgentId: "parent", status: "running" }),
        agent({ id: "finished", workspaceId: "ws-1" }),
      ]);
      expect(selectFinishedWorkspaceChatIds({ agents, workspaceId: "ws-1" })).toEqual(["finished"]);
      expect(countFinishedWorkspaceChats({ agents, workspaceId: "ws-1" })).toBe(1);
    },
  );

  it("keeps all attached ancestors across workspaces while a nested turn is open", () => {
    const agents = agentsMap([
      agent({ id: "parent", workspaceId: "ws-1" }),
      agent({ id: "child", workspaceId: "ws-2", parentAgentId: "parent" }),
      agent({
        id: "grandchild",
        workspaceId: "ws-2",
        parentAgentId: "child",
        status: "idle",
        turn: { phase: "open", turnId: null, startedAt: null, cancellationRequestId: null },
      }),
    ]);
    expect(selectFinishedWorkspaceChatIds({ agents, workspaceId: "ws-1" })).toEqual([]);
    expect(selectFinishedWorkspaceChatIds({ agents, workspaceId: "ws-2" })).toEqual([]);
    agents.set(
      "grandchild",
      agent({ id: "grandchild", workspaceId: "ws-2", parentAgentId: "child" }),
    );
    expect(selectFinishedWorkspaceChatIds({ agents, workspaceId: "ws-1" })).toEqual(["parent"]);
    expect(selectFinishedWorkspaceChatIds({ agents, workspaceId: "ws-2" })).toEqual(["child"]);
  });

  it("keeps a parent while its child initializes", () => {
    const agents = agentsMap([
      agent({ id: "parent", workspaceId: "ws-1" }),
      agent({ id: "child", workspaceId: "ws-1", parentAgentId: "parent", status: "initializing" }),
    ]);
    expect(selectFinishedWorkspaceChatIds({ agents, workspaceId: "ws-1" })).toEqual([]);
  });

  it("ignores archived children and unrelated detached running agents", () => {
    const agents = agentsMap([
      agent({ id: "parent", workspaceId: "ws-1" }),
      agent({
        id: "archived",
        workspaceId: "ws-1",
        parentAgentId: "parent",
        status: "running",
        archivedAt: "2026-01-02T00:00:00.000Z",
      }),
      agent({ id: "detached", workspaceId: "ws-1", status: "running" }),
    ]);
    expect(selectFinishedWorkspaceChatIds({ agents, workspaceId: "ws-1" })).toEqual(["parent"]);
  });

  it("protects a managed parent and its ancestors when a native child is running", () => {
    const input = {
      agents: agentsMap([
        agent({ id: "parent", workspaceId: "ws-1" }),
        agent({ id: "child", workspaceId: "ws-2", parentAgentId: "parent" }),
        agent({ id: "finished", workspaceId: "ws-1" }),
      ]),
      workspaceId: "ws-1",
      runningProviderParentAgentIds: new Set(["child"]),
    };
    expect(selectFinishedWorkspaceChatIds(input)).toEqual(["finished"]);
    expect(countFinishedWorkspaceChats(input)).toBe(1);
    expect(selectFinishedWorkspaceChatIds({ ...input, workspaceId: "ws-2" })).toEqual([]);
  });

  it("terminates ancestor traversal with missing parents or a cycle", () => {
    const agents = agentsMap([
      agent({ id: "parent", workspaceId: "ws-1" }),
      agent({ id: "orphan", workspaceId: "ws-2", parentAgentId: "missing", status: "running" }),
      agent({ id: "cycle-a", workspaceId: "ws-2", parentAgentId: "cycle-b", status: "running" }),
      agent({ id: "cycle-b", workspaceId: "ws-2", parentAgentId: "cycle-a" }),
    ]);
    expect(selectFinishedWorkspaceChatIds({ agents, workspaceId: "ws-1" })).toEqual(["parent"]);
  });
});

describe("runCloseFinishedChats", () => {
  it("archives sequentially and reports closed chats", async () => {
    const archiveAgent = vi.fn(async () => {});
    const outcome = await runCloseFinishedChats(["a", "b"], archiveAgent, () => true);

    expect(outcome.closedAgentIds).toEqual(["a", "b"]);
    expect(outcome.failures).toEqual([]);
    expect(archiveAgent.mock.calls).toEqual([["a"], ["b"]]);
  });

  it("keeps archiving after a failure and reports it", async () => {
    const error = new Error("archive failed");
    const archiveAgent = vi.fn(async (agentId: string) => {
      if (agentId === "a") throw error;
    });
    const outcome = await runCloseFinishedChats(["a", "b"], archiveAgent, () => true);

    expect(outcome.closedAgentIds).toEqual(["b"]);
    expect(outcome.failures).toEqual([{ agentId: "a", error }]);
    expect(archiveAgent).toHaveBeenCalledTimes(2);
  });

  it("rechecks each candidate and skips a parent whose child starts during cleanup", async () => {
    const agents = agentsMap([
      agent({ id: "first", workspaceId: "ws-1" }),
      agent({ id: "parent", workspaceId: "ws-1" }),
      agent({ id: "last", workspaceId: "ws-1" }),
    ]);
    const readFinished = () => selectFinishedWorkspaceChatIds({ agents, workspaceId: "ws-1" });
    const archiveAgent = vi.fn(async (id: string) => {
      if (id === "first") {
        agents.set(
          "child",
          agent({ id: "child", workspaceId: "ws-1", parentAgentId: "parent", status: "running" }),
        );
        agents.set("newly-finished", agent({ id: "newly-finished", workspaceId: "ws-1" }));
      }
    });
    const outcome = await runCloseFinishedChats(readFinished(), archiveAgent, (id) =>
      readFinished().includes(id),
    );
    expect(archiveAgent.mock.calls).toEqual([["first"], ["last"]]);
    expect(outcome).toEqual({ closedAgentIds: ["first", "last"], failures: [] });
  });
});

describe("finished chats with background work", () => {
  const select = (agents: Agent[]) =>
    selectFinishedWorkspaceChatIds({ agents: agentsMap(agents), workspaceId: "ws" });

  it("keeps a chat open while it has background work, running or waiting", () => {
    expect(
      select([
        agent({ id: "running", workspaceId: "ws", backgroundWork: { count: 1 } }),
        agent({ id: "waiting", workspaceId: "ws", backgroundWork: { count: 1, runningCount: 0 } }),
        agent({ id: "done", workspaceId: "ws", backgroundWork: { count: 0 } }),
      ]),
    ).toEqual(["done"]);
  });

  it("keeps a parent open while a child has background work", () => {
    expect(
      select([
        agent({ id: "parent", workspaceId: "ws" }),
        agent({
          id: "child",
          workspaceId: "ws",
          parentAgentId: "parent",
          backgroundWork: { count: 1 },
        }),
      ]),
    ).toEqual([]);
  });
});
