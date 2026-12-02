import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionState } from "@/stores/session-store";
import { accountListEntryKey, type AccountListEntry } from "@getpaseo/protocol/account-list-sync";
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
interface ListSessionFixture {
  agents: Map<string, { id: string; workspaceId: string }>;
  queuedMessages: SessionState["queuedMessages"];
  agentStreamTail: SessionState["agentStreamTail"];
  agentStreamHead: SessionState["agentStreamHead"];
}
const session = (workspaceId = "workspace"): ListSessionFixture => ({
  agents: new Map([["a", { id: "a", workspaceId }]]),
  queuedMessages: new Map(),
  agentStreamTail: new Map(),
  agentStreamHead: new Map(),
});
const fixture = vi.hoisted(() => ({
  sessions: {} as Record<string, ListSessionFixture>,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: { getState: () => ({ sessions: fixture.sessions }) },
}));
import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { useSidebarOrderStore } from "@/stores/sidebar-order-store";
import { readDeviceLists, applyDeviceLists, restoreDeviceLists } from "./lists";
const workspaceKey = "host:workspace";
const chat = (open: boolean): AccountListEntry => ({
  kind: "chat",
  workspaceKey,
  agentId: "a",
  open,
  hidden: !open,
  pinned: open,
});
const account = (open: boolean) => ({ [accountListEntryKey(chat(open))]: chat(open) });
const tabs = () =>
  collectAllTabs(useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey].root).map(
    (tab) => tab.target,
  );
beforeEach(() => {
  vi.useFakeTimers();
  useWorkspaceLayoutStore.setState({
    layoutByWorkspace: {},
    hiddenAgentIdsByWorkspace: {},
    movedAgentIdsByWorkspace: {},
    pinnedAgentIdsByWorkspace: {},
  });
  useSidebarOrderStore.setState({
    projectOrder: [],
    pinnedProjectKeys: [],
    pinnedWorkspaceOrder: [],
    workspaceOrderByProject: {},
  });
  fixture.sessions = { host: session() };
});
afterEach(async () => {
  try {
    await vi.runOnlyPendingTimersAsync();
  } finally {
    vi.useRealTimers();
  }
});
test("stale account close updates pins without closing host-owned chats or local work", () => {
  const state = useWorkspaceLayoutStore.getState();
  state.openTab({
    workspaceKey,
    target: { kind: "agent", agentId: "a" },
    intent: "new",
    pin: true,
  });
  state.openTab({ workspaceKey, target: { kind: "draft", draftId: "unsent" }, intent: "new" });
  state.openTab({
    workspaceKey,
    target: { kind: "terminal", terminalId: "running" },
    intent: "new",
  });
  applyDeviceLists(account(false));
  expect(tabs()).toContainEqual({ kind: "agent", agentId: "a" });
  expect(tabs()).toContainEqual({ kind: "draft", draftId: "unsent" });
  expect(tabs()).toContainEqual({ kind: "terminal", terminalId: "running" });
  expect(
    useWorkspaceLayoutStore.getState().hiddenAgentIdsByWorkspace[workspaceKey]?.has("a"),
  ).not.toBe(true);
  expect(useWorkspaceLayoutStore.getState().pinnedAgentIdsByWorkspace[workspaceKey].has("a")).toBe(
    false,
  );
});
test("account pins wait for the exact authorized host agent and never reopen a chat", () => {
  fixture.sessions = {};
  applyDeviceLists(account(true));
  expect(useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey]).toBeUndefined();
  fixture.sessions = {
    host: session("another-workspace"),
  };
  applyDeviceLists(account(true));
  expect(useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey]).toBeUndefined();
  fixture.sessions.host.agents.get("a")!.workspaceId = "workspace";
  applyDeviceLists(account(true));
  expect(useWorkspaceLayoutStore.getState().pinnedAgentIdsByWorkspace[workspaceKey].has("a")).toBe(
    true,
  );
  expect(useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey]).toBeUndefined();
});
test("sign-out restores independent pins and lists while retaining host-owned chats", () => {
  useWorkspaceLayoutStore
    .getState()
    .openTab({ workspaceKey, target: { kind: "agent", agentId: "a" }, intent: "new", pin: true });
  useSidebarOrderStore.getState().setProjectOrder(["local-project"]);
  const backup = readDeviceLists();
  const order: AccountListEntry = { kind: "order", scope: "projects", keys: ["account-project"] };
  applyDeviceLists({ ...account(false), [accountListEntryKey(order)]: order });
  expect(tabs()).toContainEqual({ kind: "agent", agentId: "a" });
  restoreDeviceLists(backup);
  expect(tabs()).toContainEqual({ kind: "agent", agentId: "a" });
  expect(useSidebarOrderStore.getState().projectOrder).toEqual(["local-project"]);
});
test("joining an existing account keeps chats that have no account visibility entry", () => {
  useWorkspaceLayoutStore
    .getState()
    .openTab({ workspaceKey, target: { kind: "agent", agentId: "a" }, intent: "new" });
  applyDeviceLists({});
  expect(tabs()).toContainEqual({ kind: "agent", agentId: "a" });
  expect(
    useWorkspaceLayoutStore.getState().hiddenAgentIdsByWorkspace[workspaceKey],
  ).toBeUndefined();
});

test("restoring the signed-out snapshot cannot undo a host-confirmed close", () => {
  const state = useWorkspaceLayoutStore.getState();
  const tabId = state.openTab({
    workspaceKey,
    target: { kind: "agent", agentId: "a" },
    intent: "new",
  })!;
  const backup = readDeviceLists();
  state.hideAgent(workspaceKey, "a");
  state.closeTab(workspaceKey, tabId);
  restoreDeviceLists(backup);
  expect(tabs()).not.toContainEqual({ kind: "agent", agentId: "a" });
  expect(useWorkspaceLayoutStore.getState().hiddenAgentIdsByWorkspace[workspaceKey].has("a")).toBe(
    true,
  );
});

test("moving a view keeps legacy account visibility open until a genuine close", () => {
  const state = useWorkspaceLayoutStore.getState();
  const tabId = state.openTab({
    workspaceKey,
    target: { kind: "agent", agentId: "a" },
    intent: "new",
  })!;
  state.hideAgent(workspaceKey, "a", { source: "move" });
  state.closeTab(workspaceKey, tabId);
  expect(readDeviceLists()[accountListEntryKey(chat(true))]).toMatchObject({
    open: true,
    hidden: false,
  });
  state.hideAgent(workspaceKey, "a");
  expect(readDeviceLists()[accountListEntryKey(chat(false))]).toMatchObject({
    open: false,
    hidden: true,
  });
});
