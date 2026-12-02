import { expect, test } from "vitest";
import { createWorkspaceLayoutStore } from "@/stores/workspace-layout-store";

test("directory reconciliation and tab removal for a move never publish a close gesture", () => {
  const store = createWorkspaceLayoutStore();
  store.getState().reconcileTabs("host:workspace", {
    activeAgentIds: ["a"],
    autoOpenAgentIds: ["a"],
    agentsHydrated: true,
    knownTerminalIds: [],
    standaloneTerminalIds: [],
    terminalsHydrated: true,
    hasActivePendingTerminalCreate: false,
    hasActivePendingDraftCreate: false,
  });
  expect(store.getState().chatVisibilityIntent).toBeNull();
  const tab = store
    .getState()
    .getWorkspaceTabs("host:workspace")
    .find((item) => item.target.kind === "agent")!;
  store.getState().closeTab("host:workspace", tab.tabId);
  expect(store.getState().chatVisibilityIntent).toBeNull();
});
test("explicit dismissal and reopen publish the exact workspace and chat; drafts do not", () => {
  const store = createWorkspaceLayoutStore();
  store.getState().hideAgent("host:workspace", "a");
  expect(store.getState().chatVisibilityIntent).toEqual({
    workspaceKey: "host:workspace",
    agentId: "a",
    visible: false,
  });
  store.getState().openTab({
    workspaceKey: "host:workspace",
    target: { kind: "agent", agentId: "a" },
    intent: "reveal",
  });
  const reopened = store.getState().chatVisibilityIntent;
  expect(reopened).toEqual({ workspaceKey: "host:workspace", agentId: "a", visible: true });
  store.getState().openTab({
    workspaceKey: "host:workspace",
    target: { kind: "draft", draftId: "unsent" },
    intent: "new",
  });
  expect(store.getState().chatVisibilityIntent).toBe(reopened);
});
