import { describe, expect, it, vi } from "vitest";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import type { Agent } from "@/stores/session-store";
import type { WorkspaceTab } from "./model";
import { closeFinishedAgentTabs, selectFinishedAgentTabs } from "./finished-agents";

function agent(id: string, extra: Partial<Agent> = {}): Agent {
  return {
    serverId: "host-a",
    id,
    provider: "codex",
    workspaceId: "ws",
    status: "idle",
    turn: { phase: "idle", cancellationRequestId: null },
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

function tab(agentId: string): WorkspaceTab {
  return { createdAt: 0, tabId: `agent_${agentId}`, target: { kind: "agent", agentId } };
}

function select(agents: Agent[], tabs = agents.map((item) => tab(item.id)), queued: string[] = []) {
  return selectFinishedAgentTabs({
    tabs,
    agents: new Map(agents.map((item) => [item.id, item])),
    workspaceId: "ws",
    hasQueuedMessages: (id) => queued.includes(id),
  });
}

describe("finished agent views", () => {
  it("selects reviewed idle and closed agents across panes, including a finished child", () => {
    const agents = [
      agent("root"),
      agent("closed", { status: "closed" }),
      agent("child", { parentAgentId: "root" }),
    ];
    expect(select(agents).map((item) => item.tabId)).toEqual([
      "agent_root",
      "agent_closed",
      "agent_child",
    ]);
  });

  it.each([
    [
      "open turn",
      { turn: { phase: "open", turnId: "turn", startedAt: null, cancellationRequestId: null } },
    ],
    ["initializing", { status: "initializing" }],
    ["failed", { status: "error" }],
    ["unread result", { requiresAttention: true, attentionReason: "finished" }],
    [
      "permission",
      {
        pendingPermissions: [
          { id: "p", provider: "codex", name: "shell", kind: "tool", input: {} },
        ],
      },
    ],
    ["archived", { archivedAt: new Date(0) }],
    ["other workspace", { workspaceId: "other" }],
  ] satisfies Array<[string, Partial<Agent>]>)("keeps an agent with %s open", (_name, extra) => {
    expect(select([agent("busy", extra), agent("done")]).map((item) => item.tabId)).toEqual([
      "agent_done",
    ]);
  });

  it("leaves Bot chats out", () => {
    const descriptor = {
      version: 1,
      dotId: "bot",
      name: "Bot",
      instructions: "Help",
      createdAt: 0,
    };
    const labels = { [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify(descriptor) };
    expect(select([agent("bot", { labels }), agent("done")])).toEqual([tab("done")]);
  });

  it("keeps queued follow-ups and unknown agents open", () => {
    expect(select([agent("queued")], [tab("queued"), tab("missing")], ["queued"])).toEqual([]);
  });

  it("keeps a parent with a running nested child or unread child result open", () => {
    const agents = [
      agent("parent"),
      agent("child", { parentAgentId: "parent" }),
      agent("grandchild", {
        parentAgentId: "child",
        turn: { phase: "open", turnId: "t", startedAt: null, cancellationRequestId: null },
      }),
    ];
    expect(select(agents)).toEqual([]);
    agents[2] = agent("grandchild", {
      parentAgentId: "child",
      requiresAttention: true,
      attentionReason: "finished",
    });
    expect(select(agents)).toEqual([]);
  });

  it("leaves every non-agent tab untouched", () => {
    const tabs: WorkspaceTab[] = [
      tab("done"),
      { createdAt: 0, tabId: "draft", target: { kind: "draft", draftId: "draft" } },
      { createdAt: 0, tabId: "file", target: { kind: "file", path: "draft.md" } },
      { createdAt: 0, tabId: "terminal", target: { kind: "terminal", terminalId: "terminal" } },
      { createdAt: 0, tabId: "browser", target: { kind: "browser", browserId: "browser" } },
      { createdAt: 0, tabId: "desktop", target: { kind: "remote_desktop" } },
    ];
    expect(select([agent("done")], tabs)).toEqual([tab("done")]);
  });
});

describe("close finished agents", () => {
  it("does nothing without candidates or when confirmation is canceled", async () => {
    const confirm = vi.fn(async () => false);
    const closeAgentTab = vi.fn();
    await closeFinishedAgentTabs({ readFinishedTabs: () => [], confirm, closeAgentTab });
    expect(confirm).not.toHaveBeenCalled();
    await closeFinishedAgentTabs({ readFinishedTabs: () => [tab("one")], confirm, closeAgentTab });
    expect(confirm).toHaveBeenCalledWith(1);
    expect(closeAgentTab).not.toHaveBeenCalled();
  });

  it("rechecks after confirmation without adding newly finished agents", async () => {
    let finished = [tab("one"), tab("two")];
    const closeAgentTab = vi.fn(async (_tab: WorkspaceTab) => {});
    await closeFinishedAgentTabs({
      readFinishedTabs: () => finished,
      confirm: async () => {
        finished = [tab("two"), tab("new")];
        return true;
      },
      closeAgentTab,
    });
    expect(closeAgentTab.mock.calls.map(([item]) => item.tabId)).toEqual(["agent_two"]);
  });

  it("rechecks between sequential closes and leaves a newly active agent open", async () => {
    let finished = [tab("one"), tab("two"), tab("three")];
    const closeAgentTab = vi.fn(async (_tab: WorkspaceTab) => {
      finished = [tab("three")];
    });
    await closeFinishedAgentTabs({
      readFinishedTabs: () => finished,
      confirm: async () => true,
      closeAgentTab,
    });
    expect(closeAgentTab.mock.calls.map(([item]) => item.tabId)).toEqual([
      "agent_one",
      "agent_three",
    ]);
  });
});
