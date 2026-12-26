import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { PARENT_AGENT_ID_LABEL } from "@getpaseo/protocol/agent-labels";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { seedSessionHosts } from "@/test/seed-session";
import { createWorkspaceTabClose } from "@/workspace-tabs/close/internal/command";
import { workspaceRef } from "@/workspace/ref";
import { applyHostChatVisibility } from "./host-chat-lists";
import {
  HOST_CHAT_VISIBILITY_LABEL,
  startHostChatSync,
  type HostChatPending,
  type HostChatSession,
} from "./host-chat-sync";

const SERVER_ID = "server-chat-close";
const WORKSPACE_ID = "workspace-1";
const WORKSPACE_KEY = workspaceRef(SERVER_ID, WORKSPACE_ID).key;
const VISIBLE = JSON.stringify({ visible: true, changeId: "opened-earlier" });

function agents(): Map<string, Agent> {
  return useSessionStore.getState().sessions[SERVER_ID]!.agents;
}

function putAgent(id: string, patch: Partial<Agent>): void {
  useSessionStore.getState().setAgents(SERVER_ID, (current) => {
    const previous = current.get(id);
    return new Map(current).set(id, {
      serverId: SERVER_ID,
      id,
      provider: "codex",
      status: "idle",
      turn: { phase: "idle", cancellationRequestId: null },
      title: id,
      cwd: "/repo",
      workspaceId: WORKSPACE_ID,
      parentAgentId: null,
      archivedAt: null,
      pendingPermissions: [],
      labels: {},
      ...previous,
      ...patch,
    } as Agent);
  });
}

function openChatIds(): string[] {
  const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[WORKSPACE_KEY]!;
  return collectAllTabs(layout.root).flatMap((tab) =>
    tab.target.kind === "agent" ? [tab.target.agentId] : [],
  );
}

function tabIdOf(agentId: string): string {
  const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[WORKSPACE_KEY]!;
  return collectAllTabs(layout.root).find(
    (tab) => tab.target.kind === "agent" && tab.target.agentId === agentId,
  )!.tabId;
}

/** The real close command and the real host chat sync over an in-memory host. */
function connect() {
  const close = createWorkspaceTabClose({
    confirm: async () => true,
    confirmSharedChatClose: async () => true,
    closeClientWhenConnected: () => ({ closeItems: vi.fn() }),
    reportError: (message) => {
      throw new Error(message);
    },
    getClient: () => null,
    setAgentArchiveDesired: () => 0,
    setAgentArchiveDesiredBatch: () => undefined,
    isAgentArchiving: () => false,
    queryClient: new QueryClient(),
  });
  const client = {
    isConnected: true,
    async updateAgent(id: string, input: { labels: Record<string, string> }) {
      putAgent(id, { labels: { ...agents().get(id)!.labels, ...input.labels } });
    },
  };
  useSessionStore.getState().updateSessionClient(SERVER_ID, client as unknown as DaemonClient);
  let pending: HostChatPending = {};
  const stop = startHostChatSync({
    sessions: () => ({
      [SERVER_ID]: {
        client,
        clientGeneration: 1,
        hasHydratedAgents: true,
        agents: agents(),
      } satisfies HostChatSession,
    }),
    pending: () => pending,
    savePending: (next) => {
      pending = next;
    },
    changeId: () => `change-${Math.random()}`,
    subscribeIntents: (listener) =>
      useWorkspaceLayoutStore.subscribe((state, previous) => {
        if (
          state.chatVisibilityIntent &&
          state.chatVisibilityIntent !== previous.chatVisibilityIntent
        )
          listener(state.chatVisibilityIntent);
      }),
    subscribeHosts: (listener) => useSessionStore.subscribe(listener),
    apply: applyHostChatVisibility,
  });
  return { close, stop };
}

function visibilityOf(agentId: string): unknown {
  return JSON.parse(agents().get(agentId)!.labels[HOST_CHAT_VISIBILITY_LABEL]!).visible;
}

let stopSync: (() => void) | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  useSessionStore.setState((state) => ({ ...state, sessions: {} }));
  seedSessionHosts([SERVER_ID]);
  useWorkspaceLayoutStore.setState({
    layoutMode: "split-panes",
    sheetsByWorkspace: {},
    layoutByWorkspace: {},
    explorerSidebarPaneIdByWorkspace: {},
    sidePaneIdByWorkspace: {},
    hiddenAgentIdsByWorkspace: {},
    movedAgentIdsByWorkspace: {},
    pinnedAgentIdsByWorkspace: {},
    chatVisibilityIntent: null,
  });
});

afterEach(() => {
  stopSync?.();
  stopSync = undefined;
  seedSessionHosts([]);
  vi.useRealTimers();
});

function seedChats(): void {
  putAgent("parent", { labels: { [HOST_CHAT_VISIBILITY_LABEL]: VISIBLE } });
  putAgent("child", {
    parentAgentId: "parent",
    labels: { [PARENT_AGENT_ID_LABEL]: "parent", [HOST_CHAT_VISIBILITY_LABEL]: VISIBLE },
  });
  // A Bot chat stays alive when its tab closes, and never carried a visibility label here.
  putAgent("bot", { labels: { [BOT_AGENT_DESCRIPTOR_LABEL]: "{\"name\":\"Scout\"}" } });
}

describe("a closed chat tab whose agent stays alive", () => {
  it.each(["child", "bot"])("stays closed when the host lists %s again", async (agentId) => {
    seedChats();
    const { close, stop } = connect();
    stopSync = stop;
    await vi.advanceTimersByTimeAsync(0);
    expect(openChatIds()).toContain(agentId);

    await close.closeTab(WORKSPACE_KEY, tabIdOf(agentId));
    // Any later change to the chat, such as the open-tab label clearing, re-reads the host list.
    putAgent(agentId, { title: "updated" });
    await vi.advanceTimersByTimeAsync(5000);

    expect(openChatIds()).not.toContain(agentId);
    expect(visibilityOf(agentId)).toBe(false);
  });

  it("stays closed when several tabs are closed together", async () => {
    seedChats();
    const { close, stop } = connect();
    stopSync = stop;
    await vi.advanceTimersByTimeAsync(0);

    await close.closeTabs(WORKSPACE_KEY, [tabIdOf("child"), tabIdOf("bot")], "others");
    putAgent("child", { title: "updated" });
    await vi.advanceTimersByTimeAsync(5000);

    expect(openChatIds()).toEqual(["parent"]);
    expect(visibilityOf("child")).toBe(false);
    expect(visibilityOf("bot")).toBe(false);
  });

  it("comes back when the person opens it again", async () => {
    seedChats();
    const { close, stop } = connect();
    stopSync = stop;
    await vi.advanceTimersByTimeAsync(0);
    await close.closeTab(WORKSPACE_KEY, tabIdOf("child"));
    await vi.advanceTimersByTimeAsync(5000);

    expect(close.reopenClosedTab(WORKSPACE_KEY)).toBe(true);
    await vi.advanceTimersByTimeAsync(5000);

    expect(openChatIds()).toContain("child");
    expect(visibilityOf("child")).toBe(true);
  });
});
