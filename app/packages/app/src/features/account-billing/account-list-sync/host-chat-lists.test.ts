import AsyncStorage from "@react-native-async-storage/async-storage";
import { setImmediate } from "node:timers/promises";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  collectAllTabs,
  findPaneById,
  useWorkspaceLayoutStore,
} from "@/stores/workspace-layout-store";
import { applyHostChatVisibility } from "./host-chat-lists";
import { useCreateFlowStore } from "@/stores/create-flow-store";

const windowMode = vi.hoisted(() => ({ detached: false }));
// The layout store only needs two schemas from these owners; their UI imports load React Native,
// which this node project cannot parse.
vi.mock("@/plugins/registry", () => ({ pluginRegistry: { getSnapshot: () => [] } }));
vi.mock(
  "@/features/conversations/chat-history-source",
  () => import("@/features/conversations/chat-history-source/target"),
);
vi.mock("@/workspace-tabs/window-mode", () => ({
  isDetachedPanelWindow: () => windowMode.detached,
}));

beforeEach(async () => {
  await useWorkspaceLayoutStore.persist.rehydrate();
  useCreateFlowStore.getState().clearAll();
  useWorkspaceLayoutStore.setState({
    layoutByWorkspace: {},
    hiddenAgentIdsByWorkspace: {},
    movedAgentIdsByWorkspace: {},
    pinnedAgentIdsByWorkspace: {},
    chatVisibilityIntent: null,
  });
});

afterEach(() => {
  windowMode.detached = false;
  vi.restoreAllMocks();
});

test("a detached window never imports the chats that live in other windows", () => {
  const state = useWorkspaceLayoutStore.getState();
  const workspaceKey = "host:workspace";
  const moved = { kind: "agent", agentId: "moved" } as const;
  state.acceptDetachedTab(workspaceKey, { tabId: "agent_moved", target: moved, createdAt: 1 });
  windowMode.detached = true;
  for (const agentId of ["moved", "stays-in-main", "also-in-main"])
    applyHostChatVisibility({ workspaceKey, agentId, visible: true });
  applyHostChatVisibility({ workspaceKey: "host:other", agentId: "elsewhere", visible: true });
  const chats = (key: string) =>
    state
      .getWorkspaceTabs(key)
      .map((tab) => tab.target)
      .filter((target) => target.kind === "agent");
  expect(chats(workspaceKey)).toEqual([moved]);
  expect(chats("host:other")).toEqual([]);
  // A shared close from another window or device still removes the view held here.
  applyHostChatVisibility({ workspaceKey, agentId: "moved", visible: false });
  expect(chats(workspaceKey)).toEqual([]);
});

test.each(["active", "sent"] as const)(
  "host visibility reserves the existing draft slot during %s creation",
  (lifecycle) => {
    const state = useWorkspaceLayoutStore.getState();
    const workspaceKey = "host:workspace";
    const otherTab = state.openTab({
      workspaceKey,
      target: { kind: "agent", agentId: "other" },
      intent: "reveal",
    });
    const draftTab = state.openTab({
      workspaceKey,
      target: { kind: "draft", draftId: "sending" },
      intent: "reveal",
    })!;
    const create = useCreateFlowStore.getState();
    create.setPending({
      draftId: "sending",
      serverId: "host",
      workspaceId: "workspace",
      agentId: null,
      clientMessageId: "first-message",
      text: "Keep CASE, please!",
      timestamp: 1,
    });
    if (lifecycle === "sent") {
      create.updateAgentId({ draftId: "sending", agentId: "created" });
      create.markLifecycle({ draftId: "sending", lifecycle });
    }
    applyHostChatVisibility({ workspaceKey, agentId: "created", visible: true });
    const chatIds = () =>
      state
        .getWorkspaceTabs(workspaceKey)
        .filter((tab) => tab.target.kind === "agent" || tab.target.kind === "draft")
        .map((tab) => tab.tabId);
    expect(chatIds()).toEqual([otherTab, draftTab]);
    state.replaceTab(workspaceKey, draftTab, { kind: "agent", agentId: "created" });
    applyHostChatVisibility({ workspaceKey, agentId: "created", visible: true });
    expect(chatIds()).toEqual([otherTab, draftTab]);
    const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
    expect(findPaneById(layout.root, layout.focusedPaneId)?.focusedTabId).toBe(draftTab);
  },
);

test("a draft composed in place records no workspace and still holds its host's new chat", () => {
  const state = useWorkspaceLayoutStore.getState();
  const workspaceKey = "host:workspace";
  const draftId = "composed-here";
  const draftTab = state.openTab({
    workspaceKey,
    target: { kind: "draft", draftId },
    intent: "reveal",
  })!;
  useCreateFlowStore.getState().setPending({
    draftId,
    serverId: "host",
    agentId: null,
    clientMessageId: "message",
    text: "Keep CASE",
    timestamp: 1,
  });
  applyHostChatVisibility({ workspaceKey, agentId: "created", visible: true });
  const chats = state
    .getWorkspaceTabs(workspaceKey)
    .filter((tab) => tab.target.kind === "agent" || tab.target.kind === "draft");
  expect(chats.map((tab) => tab.tabId)).toEqual([draftTab]);
});

test("a known creation does not defer other agents, other workspaces or other hosts", () => {
  const state = useWorkspaceLayoutStore.getState();
  const draftId = "sending";
  state.openTab({
    workspaceKey: "host:workspace",
    target: { kind: "draft", draftId },
    intent: "reveal",
  });
  useCreateFlowStore.getState().setPending({
    draftId,
    serverId: "host",
    workspaceId: "workspace",
    agentId: "created",
    clientMessageId: "message",
    text: "Keep CASE",
    timestamp: 1,
  });
  for (const intent of [
    { workspaceKey: "host:workspace", agentId: "other", visible: true },
    { workspaceKey: "host:another", agentId: "created", visible: true },
    { workspaceKey: "another-host:workspace", agentId: "created", visible: true },
  ]) {
    applyHostChatVisibility(intent);
    expect(state.getWorkspaceTabs(intent.workspaceKey)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ target: { kind: "agent", agentId: intent.agentId } }),
      ]),
    );
  }
});

test("an abandoned or closed draft cannot suppress host visibility", () => {
  const state = useWorkspaceLayoutStore.getState();
  const workspaceKey = "host:workspace";
  const draftId = "failed";
  const draftTab = state.openTab({
    workspaceKey,
    target: { kind: "draft", draftId },
    intent: "reveal",
  })!;
  const create = useCreateFlowStore.getState();
  create.setPending({
    draftId,
    serverId: "host",
    workspaceId: "workspace",
    agentId: null,
    clientMessageId: "message",
    text: "Keep CASE",
    timestamp: 1,
  });
  create.markLifecycle({ draftId, lifecycle: "abandoned" });
  applyHostChatVisibility({ workspaceKey, agentId: "other", visible: true });
  expect(
    state
      .getWorkspaceTabs(workspaceKey)
      .filter((tab) => tab.target.kind === "agent" || tab.target.kind === "draft"),
  ).toHaveLength(2);
  create.setPending({
    draftId,
    serverId: "host",
    workspaceId: "workspace",
    agentId: null,
    clientMessageId: "retry",
    text: "Keep CASE",
    timestamp: 2,
  });
  state.closeTab(workspaceKey, draftTab);
  applyHostChatVisibility({ workspaceKey, agentId: "another", visible: true });
  expect(
    state.getWorkspaceTabs(workspaceKey).filter((tab) => tab.target.kind === "agent"),
  ).toHaveLength(2);
});

test("host close/reopen preserves drafts, terminals and focus; repeated broadcasts do not save layout", async () => {
  useWorkspaceLayoutStore.setState({
    layoutByWorkspace: {},
    hiddenAgentIdsByWorkspace: {},
    movedAgentIdsByWorkspace: {},
    pinnedAgentIdsByWorkspace: {},
    chatVisibilityIntent: null,
  });
  const workspaceKey = "host:workspace";
  const state = useWorkspaceLayoutStore.getState();
  state.openTab({ workspaceKey, target: { kind: "agent", agentId: "a" }, intent: "new" });
  state.openTab({ workspaceKey, target: { kind: "draft", draftId: "unsent" }, intent: "new" });
  state.openTab({
    workspaceKey,
    target: { kind: "terminal", terminalId: "running" },
    intent: "new",
  });
  const before = state.getWorkspaceTabs(workspaceKey).filter((tab) => tab.target.kind !== "agent");
  const focus = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey].focusedPaneId;
  const change = { workspaceKey, agentId: "a", visible: false };
  applyHostChatVisibility(change);
  expect(state.getWorkspaceTabs(workspaceKey)).toEqual(before);
  applyHostChatVisibility({ ...change, visible: true });
  expect(state.getWorkspaceTabs(workspaceKey)).toEqual(expect.arrayContaining(before));
  expect(useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey].focusedPaneId).toBe(
    focus,
  );
  // Earlier transitions persist in a serialized microtask queue. Observe only
  // the duplicate broadcast after those legitimate saves have finished.
  await setImmediate();
  const saved = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
  const saves = vi.spyOn(AsyncStorage, "setItem");
  applyHostChatVisibility({ ...change, visible: true });
  await setImmediate();
  const layoutSaves = () => saves.mock.calls.filter(([key]) => key === "workspace-layout-state");
  expect(layoutSaves()).toEqual([]);
  expect(useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey]).toBe(saved);
  applyHostChatVisibility(change);
  await setImmediate();
  expect(layoutSaves().length).toBeGreaterThan(0);
  saves.mockClear();
  applyHostChatVisibility(change);
  await setImmediate();
  expect(layoutSaves()).toEqual([]);
  expect(
    collectAllTabs(useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey].root),
  ).toEqual(before);
  saves.mockRestore();
});

test("host refresh respects a moved source view; genuine close and manual reopen still work", () => {
  useWorkspaceLayoutStore.setState({
    layoutByWorkspace: {},
    hiddenAgentIdsByWorkspace: {},
    movedAgentIdsByWorkspace: {},
    chatVisibilityIntent: null,
  });
  const workspaceKey = "host:workspace";
  const state = useWorkspaceLayoutStore.getState();
  const tabId = state.openTab({
    workspaceKey,
    target: { kind: "agent", agentId: "a" },
    intent: "new",
  })!;
  const agentTabs = () =>
    state.getWorkspaceTabs(workspaceKey).filter((tab) => tab.target.kind === "agent");
  state.hideAgent(workspaceKey, "a", { source: "move" });
  state.closeTab(workspaceKey, tabId);
  const moveIntent = useWorkspaceLayoutStore.getState().chatVisibilityIntent;
  applyHostChatVisibility({ workspaceKey, agentId: "a", visible: true });
  expect(agentTabs()).toHaveLength(0);
  expect(useWorkspaceLayoutStore.getState().chatVisibilityIntent).toBe(moveIntent);
  applyHostChatVisibility({ workspaceKey, agentId: "a", visible: false });
  expect(agentTabs()).toHaveLength(0);
  expect(
    useWorkspaceLayoutStore.getState().movedAgentIdsByWorkspace[workspaceKey]?.has("a"),
  ).not.toBe(true);
  state.openTab({ workspaceKey, target: { kind: "agent", agentId: "a" }, intent: "reveal" });
  expect(agentTabs()).toHaveLength(1);
  expect(
    useWorkspaceLayoutStore.getState().movedAgentIdsByWorkspace[workspaceKey]?.has("a"),
  ).not.toBe(true);
});
