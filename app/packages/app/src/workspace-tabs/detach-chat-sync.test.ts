import AsyncStorage from "@react-native-async-storage/async-storage";
import { beforeEach, expect, test, vi } from "vitest";
import {
  collectAllTabs,
  createWorkspaceLayoutStore,
  findPaneContainingTab,
} from "@/stores/workspace-layout-store";

const workspaceKey = "host:workspace";
const snapshot = {
  activeAgentIds: ["a", "new"],
  autoOpenAgentIds: ["a", "new"],
  agentsHydrated: true,
  knownTerminalIds: [],
  standaloneTerminalIds: [],
  terminalsHydrated: true,
  hasActivePendingTerminalCreate: false,
  hasActivePendingDraftCreate: false,
};
beforeEach(async () => {
  await AsyncStorage.removeItem("workspace-layout-state");
});

async function setupMove() {
  const store = createWorkspaceLayoutStore();
  await store.persist.rehydrate();
  const state = store.getState();
  const tabId = state.openTab({
    workspaceKey,
    target: { kind: "agent", agentId: "a" },
    intent: "new",
  })!;
  const layout = store.getState().layoutByWorkspace[workspaceKey];
  const tab = collectAllTabs(layout.root).find((entry) => entry.tabId === tabId)!;
  const pane = findPaneContainingTab(layout.root, tabId)!;
  const index = pane.tabIds.indexOf(tabId);
  const lastIntent = store.getState().chatVisibilityIntent;
  state.hideAgent(workspaceKey, "a", { source: "move" });
  state.closeTab(workspaceKey, tabId);
  return { store, tab, pane, index, lastIntent };
}

test("moving a chat never publishes a close and keeps the source excluded from directory refresh", async () => {
  const { store, lastIntent } = await setupMove();
  expect(store.getState().chatVisibilityIntent).toBe(lastIntent);
  expect(store.getState().movedAgentIdsByWorkspace[workspaceKey]).toEqual(new Set(["a"]));
  store.getState().openTab({
    workspaceKey,
    target: { kind: "draft", draftId: "unsent" },
    intent: "new",
  });
  store.getState().reconcileTabs(workspaceKey, snapshot);
  expect(
    store
      .getState()
      .getWorkspaceTabs(workspaceKey)
      .map((tab) => tab.target),
  ).toEqual(
    expect.arrayContaining([
      { kind: "draft", draftId: "unsent" },
      { kind: "agent", agentId: "new" },
    ]),
  );
  expect(
    store
      .getState()
      .getWorkspaceTabs(workspaceKey)
      .map((tab) => tab.target),
  ).not.toContainEqual({ kind: "agent", agentId: "a" });
  expect(store.getState().chatVisibilityIntent).toBe(lastIntent);
});

test("failed move rollback restores the exact tab without publishing a reopen", async () => {
  const { store, tab, pane, index, lastIntent } = await setupMove();
  store.getState().restoreMovedTab(workspaceKey, tab, pane.id, index);
  expect(store.getState().getWorkspaceTabs(workspaceKey)).toContainEqual(tab);
  expect(
    findPaneContainingTab(store.getState().layoutByWorkspace[workspaceKey].root, tab.tabId)?.id,
  ).toBe(pane.id);
  expect(store.getState().movedAgentIdsByWorkspace[workspaceKey]).toBeUndefined();
  expect(store.getState().hiddenAgentIdsByWorkspace[workspaceKey]).toBeUndefined();
  expect(store.getState().chatVisibilityIntent).toBe(lastIntent);
});

test("a genuine close clears a moved exclusion even when the source was already hidden", async () => {
  const { store, lastIntent } = await setupMove();
  store.getState().hideAgent(workspaceKey, "a");
  expect(store.getState().movedAgentIdsByWorkspace[workspaceKey]).toBeUndefined();
  expect(store.getState().hiddenAgentIdsByWorkspace[workspaceKey]).toEqual(new Set(["a"]));
  expect(store.getState().chatVisibilityIntent).not.toBe(lastIntent);
  expect(store.getState().chatVisibilityIntent).toEqual({
    workspaceKey,
    agentId: "a",
    visible: false,
  });
});

test.each(["close", "reopen"] as const)(
  "late rollback preserves a newer %s while a window move is pending",
  async (newer) => {
    const { store, tab, pane, index } = await setupMove();
    let failMove!: () => void;
    const failedMove = new Promise<void>((resolve) => {
      failMove = resolve;
    });
    const rollback = (async () => {
      await failedMove;
      store.getState().restoreMovedTab(workspaceKey, tab, pane.id, index);
    })();
    if (newer === "close") store.getState().hideAgent(workspaceKey, "a");
    else
      store
        .getState()
        .openTab({ workspaceKey, target: { kind: "agent", agentId: "a" }, intent: "new" });
    const current = store.getState();
    failMove();
    await rollback;
    expect(store.getState()).toBe(current);
    if (newer === "close") {
      expect(
        store
          .getState()
          .getWorkspaceTabs(workspaceKey)
          .map((entry) => entry.target),
      ).not.toContainEqual({ kind: "agent", agentId: "a" });
    }
  },
);

test.each(["reveal", "replace", "convert", "unhide"] as const)(
  "an explicit %s clears local move placement and publishes a reopen",
  async (action) => {
    const { store, lastIntent } = await setupMove();
    const state = store.getState();
    if (action === "reveal") {
      state.openTab({ workspaceKey, target: { kind: "agent", agentId: "a" }, intent: "reveal" });
    } else if (action === "unhide") {
      state.unhideAgent(workspaceKey, "a");
    } else {
      const draftId = state.openTab({
        workspaceKey,
        target: { kind: "draft", draftId: "input" },
        intent: "new",
      })!;
      if (action === "replace")
        state.replaceTab(workspaceKey, draftId, { kind: "agent", agentId: "a" });
      else state.convertDraftToAgent(workspaceKey, draftId, "a");
    }
    expect(store.getState().movedAgentIdsByWorkspace[workspaceKey]).toBeUndefined();
    expect(store.getState().hiddenAgentIdsByWorkspace[workspaceKey]).toBeUndefined();
    expect(store.getState().chatVisibilityIntent).not.toBe(lastIntent);
    expect(store.getState().chatVisibilityIntent).toEqual({
      workspaceKey,
      agentId: "a",
      visible: true,
    });
  },
);

test("local moved placement survives reload and can be purged without a shared close", async () => {
  await setupMove();
  // Reload only after the ordered persistence queue has committed the move.
  await vi.waitFor(async () => {
    const raw = await AsyncStorage.getItem("workspace-layout-state");
    const state = JSON.parse(raw!).state;
    expect(state.movedAgentIdsByWorkspace).toEqual({ [workspaceKey]: ["a"] });
    expect(
      collectAllTabs(state.layoutByWorkspace[workspaceKey].root).some(
        (tab) => tab.target.kind === "agent" && tab.target.agentId === "a",
      ),
    ).toBe(false);
  });
  const raw = await AsyncStorage.getItem("workspace-layout-state");
  expect(JSON.parse(raw!).state.movedAgentIdsByWorkspace).toEqual({ [workspaceKey]: ["a"] });
  const restored = createWorkspaceLayoutStore();
  await restored.persist.rehydrate();
  expect(restored.getState().movedAgentIdsByWorkspace[workspaceKey]).toEqual(new Set(["a"]));
  expect(restored.getState().chatVisibilityIntent).toBeNull();
  restored.getState().reconcileTabs(workspaceKey, snapshot);
  expect(
    restored
      .getState()
      .getWorkspaceTabs(workspaceKey)
      .map((tab) => tab.target),
  ).not.toContainEqual({ kind: "agent", agentId: "a" });
  restored.getState().purgeWorkspace(workspaceKey);
  expect(restored.getState().movedAgentIdsByWorkspace[workspaceKey]).toBeUndefined();
  expect(restored.getState().chatVisibilityIntent).toBeNull();
  // Wait for the real queued purge before the external legacy blob replaces storage.
  await vi.waitFor(async () => {
    const saved = JSON.parse((await AsyncStorage.getItem("workspace-layout-state"))!).state;
    expect(saved.layoutByWorkspace[workspaceKey]).toBeUndefined();
    expect(saved.hiddenAgentIdsByWorkspace?.[workspaceKey]).toBeUndefined();
    expect(saved.movedAgentIdsByWorkspace?.[workspaceKey]).toBeUndefined();
  });
  // A legacy blob without the optional move field continues to hydrate normally.
  const legacy = JSON.parse(raw!);
  delete legacy.state.movedAgentIdsByWorkspace;
  await AsyncStorage.setItem("workspace-layout-state", JSON.stringify(legacy));
  await restored.persist.rehydrate();
  expect(restored.getState().movedAgentIdsByWorkspace).toEqual({});
  // Hidden-chat intents are memory-only on this foundation, so an older blob's list is ignored.
  expect(restored.getState().hiddenAgentIdsByWorkspace[workspaceKey]).toBeUndefined();
});

test("reattaching restores placement and added tabs without replacing the main layout or publishing visibility", async () => {
  const { store, tab, pane, index, lastIntent } = await setupMove();
  const id = store
    .getState()
    .openTab({ workspaceKey, target: { kind: "file", path: "main.ts" }, intent: "new" })!;
  const added = {
    tabId: "added-terminal",
    target: { kind: "terminal", terminalId: "t" } as const,
    createdAt: 72,
    state: { title: "Draft name" },
  };
  store
    .getState()
    .acceptReattachedTabs(workspaceKey, [{ tab, paneId: pane.id, index }, { tab: added }]);
  const tabs = store.getState().getWorkspaceTabs(workspaceKey);
  expect(tabs).toContainEqual(tab);
  expect(tabs).toContainEqual(added);
  expect(tabs.some((entry) => entry.tabId === id)).toBe(true);
  expect(
    findPaneContainingTab(store.getState().layoutByWorkspace[workspaceKey].root, tab.tabId)?.id,
  ).toBe(pane.id);
  expect(store.getState().movedAgentIdsByWorkspace[workspaceKey]).toBeUndefined();
  expect(store.getState().chatVisibilityIntent).toBe(lastIntent);
  store.getState().acceptReattachedTabs(workspaceKey, [{ tab }]);
  expect(
    store
      .getState()
      .getWorkspaceTabs(workspaceKey)
      .filter((entry) => entry.tabId === tab.tabId),
  ).toHaveLength(1);
});
