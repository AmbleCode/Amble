import { expect, test } from "vitest";
import type { WorkspaceTab } from "@/workspace-tabs/model";
import { selectDeveloperAgent, selectDeveloperWorkspace } from "./developer-selection";

const remembered = { serverId: "host-a", workspaceId: "project-a" };
const other = { serverId: "host-a", workspaceId: "project-b" };
test("App and Agent retain the remembered project even when it has no prepared preview", () => {
  expect(selectDeveloperWorkspace("host-a", remembered, [other, remembered])).toEqual(remembered);
});
test("a missing remembered project never silently selects another project", () => {
  expect(selectDeveloperWorkspace("host-a", remembered, [other])).toBeNull();
});
test("a host selection cannot reuse a workspace from another host", () => {
  const selected = { serverId: "host-b", workspaceId: "project-a" };
  expect(selectDeveloperWorkspace("host-b", remembered, [remembered, selected])).toEqual(selected);
  expect(selectDeveloperWorkspace("host-b", remembered, [remembered])).toBeNull();
  expect(selectDeveloperWorkspace(null, remembered, [remembered])).toBeNull();
});
const tabs: WorkspaceTab[] = [
  { tabId: "app", target: { kind: "browser", browserId: "preview" }, createdAt: 1 },
  { tabId: "agent", target: { kind: "agent", agentId: "existing-chat" }, createdAt: 2 },
  { tabId: "draft", target: { kind: "draft", draftId: "unsent-draft" }, createdAt: 3 },
];
test("Agent keeps the focused conversation or unsent draft", () => {
  expect(selectDeveloperAgent(tabs, "draft")).toEqual(tabs[2].target);
  expect(selectDeveloperAgent(tabs, "agent")).toEqual(tabs[1].target);
});
test("Agent leaves the app tab by revealing an existing chat and creates only a draft when empty", () => {
  expect(selectDeveloperAgent(tabs, "app")).toEqual(tabs[1].target);
  expect(selectDeveloperAgent([])).toEqual({ kind: "draft", draftId: "new" });
});
