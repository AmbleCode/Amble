import { expect, test } from "vitest";
import type { WorkspaceLayout } from "@/stores/workspace-layout-actions";
import type { WorkspaceTab } from "@/workspace-tabs/model";
import {
  captureDesktopAgentReturnTarget,
  desktopAgentReturnTargetAvailable,
} from "./agent-return-target";

const selection = { serverId: "host-a", workspaceId: "workspace-a" };
const tabs: WorkspaceTab[] = [
  { tabId: "agent-a", target: { kind: "agent", agentId: "a" }, createdAt: 1 },
  {
    tabId: "draft-a",
    target: { kind: "draft", draftId: "unsent" },
    createdAt: 2,
    state: { text: "keep my draft" },
  },
  { tabId: "desktop", target: { kind: "remote_desktop" }, createdAt: 3 },
];
function layout(focusedTabId: string, currentTabs = tabs): WorkspaceLayout {
  const pane = {
    id: "pane",
    focusedTabId,
    tabs: currentTabs,
    tabIds: currentTabs.map((tab) => tab.tabId),
  };
  return { root: { kind: "pane", pane }, focusedPaneId: "pane" };
}

test.each(["agent-a", "draft-a"])("capture and return keep the exact existing %s tab", (tabId) => {
  const target = captureDesktopAgentReturnTarget("host-a", selection, layout(tabId), true);
  expect(target).toEqual({ ...selection, tabId });
  expect(desktopAgentReturnTargetAvailable("host-a", target, layout("desktop"), true)).toBe(true);
  expect(tabs[1].state).toEqual({ text: "keep my draft" });
});

test("host-only, another host, missing workspace and revoked authority cannot capture Agent", () => {
  expect(captureDesktopAgentReturnTarget("host-a", null, layout("draft-a"), true)).toBeNull();
  expect(captureDesktopAgentReturnTarget("host-b", selection, layout("draft-a"), true)).toBeNull();
  expect(captureDesktopAgentReturnTarget("host-a", selection, undefined, true)).toBeNull();
  expect(captureDesktopAgentReturnTarget("host-a", selection, layout("draft-a"), false)).toBeNull();
  expect(
    captureDesktopAgentReturnTarget("host-a", selection, layout("desktop", [tabs[2]]), true),
  ).toBeNull();
});

test("return never substitutes another agent when the captured tab disappears or authority changes", () => {
  const target = { ...selection, tabId: "draft-a" };
  expect(
    desktopAgentReturnTargetAvailable("host-a", target, layout("agent-a", [tabs[0]]), true),
  ).toBe(false);
  expect(desktopAgentReturnTargetAvailable("host-a", target, undefined, true)).toBe(false);
  expect(desktopAgentReturnTargetAvailable("host-a", target, layout("draft-a"), false)).toBe(false);
  expect(desktopAgentReturnTargetAvailable("host-b", target, layout("draft-a"), true)).toBe(false);
});
