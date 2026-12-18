import { expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "./model";
import { removeMovedTab } from "./move-source";

const key = buildWorkspaceTabPersistenceKey({ serverId: "host", workspaceId: "ws" })!;

function tabs() {
  return collectAllTabs(useWorkspaceLayoutStore.getState().layoutByWorkspace[key].root);
}

it("removes a moved chat from this window and can put it back if the move fails", () => {
  const tabId = useWorkspaceLayoutStore.getState().openTab({
    workspaceKey: key,
    target: { kind: "agent", agentId: "chat" },
    intent: "reveal",
  })!;
  const tab = tabs().find((entry) => entry.tabId === tabId)!;
  const paneId = useWorkspaceLayoutStore.getState().layoutByWorkspace[key].focusedPaneId!;

  removeMovedTab(key, tab);
  expect(tabs().map((entry) => entry.tabId)).not.toContain(tabId);

  useWorkspaceLayoutStore.getState().restoreMovedTab(key, tab, paneId, 0);
  expect(tabs().map((entry) => entry.tabId)).toContain(tabId);
});
