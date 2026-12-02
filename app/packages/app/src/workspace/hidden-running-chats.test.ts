import { describe, expect, it } from "vitest";
import type { Agent } from "@/stores/session-store";
import { selectHiddenRunningWorkspaceChatIds } from "./hidden-running-chats";

function agent(id: string, extra: Partial<Agent> = {}): Agent {
  return {
    serverId: "host",
    id,
    provider: "codex",
    workspaceId: "workspace-a",
    status: "running",
    turn: { phase: "open", turnId: "turn", startedAt: null, cancellationRequestId: null },
    createdAt: new Date(0),
    updatedAt: new Date(0),
    lastActivityAt: new Date(0),
    lastUserMessageAt: null,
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
    pendingPermissions: [],
    persistence: null,
    title: id,
    cwd: "/repo",
    model: null,
    parentAgentId: null,
    archivedAt: null,
    labels: {},
    ...extra,
  };
}

function select(
  agents: Agent[],
  hidden: string[],
  extra: {
    moved?: string[];
    workspaceId?: string;
    open?: string[];
    agentsHydrated?: boolean;
  } = {},
) {
  return selectHiddenRunningWorkspaceChatIds({
    agents: new Map(agents.map((item) => [item.id, item])),
    workspaceId: extra.workspaceId ?? "workspace-a",
    hiddenAgentIds: new Set(hidden),
    movedAgentIds: new Set(extra.moved ?? []),
    openAgentIds: new Set(extra.open ?? []),
    agentsHydrated: extra.agentsHydrated ?? true,
  });
}

describe("selectHiddenRunningWorkspaceChatIds", () => {
  it("returns only hidden chats in this workspace that are still working", () => {
    expect(
      select(
        [
          agent("running"),
          agent("initializing", {
            status: "initializing",
            turn: { phase: "idle", cancellationRequestId: null },
          }),
          agent("visible", { status: "running" }),
          agent("idle", { status: "idle", turn: { phase: "idle", cancellationRequestId: null } }),
          agent("closed", {
            status: "closed",
            turn: { phase: "idle", cancellationRequestId: null },
          }),
          agent("errored", {
            status: "error",
            turn: { phase: "idle", cancellationRequestId: null },
          }),
        ],
        ["running", "initializing", "idle", "closed", "errored"],
      ),
    ).toEqual(["running", "initializing"]);
  });

  it("ignores archived chats, other workspaces and views moved to another window", () => {
    expect(
      select(
        [
          agent("archived", { archivedAt: new Date(1) }),
          agent("elsewhere", { workspaceId: "workspace-b" }),
          agent("moved"),
        ],
        ["archived", "elsewhere", "moved"],
        { moved: ["moved"] },
      ),
    ).toEqual([]);
  });

  it("keeps hidden chats whose provider process is running without an open turn idle", () => {
    expect(
      select(
        [
          agent("idle-provider", {
            status: "running",
            turn: { phase: "idle", cancellationRequestId: null },
          }),
        ],
        ["idle-provider"],
      ),
    ).toEqual([]);
  });

  it("reopens running orphaned subagents that have no reachable parent track", () => {
    expect(
      select(
        [
          agent("orphan", { parentAgentId: "missing-parent" }),
          agent("parent", { status: "idle", turn: { phase: "idle", cancellationRequestId: null } }),
          agent("child", { parentAgentId: "parent" }),
        ],
        [],
      ),
    ).toEqual(["orphan"]);
  });

  it("leaves an orphaned subagent alone when its tab is already open here", () => {
    expect(
      select([agent("orphan", { parentAgentId: "missing-parent" })], [], { open: ["orphan"] }),
    ).toEqual([]);
  });

  it("does not guess orphanhood before the agent directory has hydrated", () => {
    expect(
      select([agent("orphan", { parentAgentId: "missing-parent" })], [], {
        agentsHydrated: false,
      }),
    ).toEqual([]);
  });

  it("excludes orphaned subagents that are idle, archived, moved or elsewhere", () => {
    expect(
      select(
        [
          agent("idle", {
            parentAgentId: "missing-parent",
            status: "idle",
            turn: { phase: "idle", cancellationRequestId: null },
          }),
          agent("archived", { parentAgentId: "missing-parent", archivedAt: new Date(1) }),
          agent("moved", { parentAgentId: "missing-parent" }),
          agent("elsewhere", { parentAgentId: "missing-parent", workspaceId: "workspace-b" }),
        ],
        [],
        { moved: ["moved"] },
      ),
    ).toEqual([]);
  });
});
