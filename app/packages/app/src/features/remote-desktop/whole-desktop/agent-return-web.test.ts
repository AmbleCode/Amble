import { afterEach, beforeEach, expect, test } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { useSessionStore, type WorkspaceDescriptor } from "@/stores/session-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import type { WorkspaceLayout } from "@/stores/workspace-layout-actions";
import type { WorkspaceTab, WorkspaceTabTarget } from "@/workspace-tabs/model";
import { resolveDesktopAgentReturnTarget } from "./agent-return-web";

const HOST = "host";
const WORKSPACE = "workspace";
const SCOPE = { serverId: HOST, workspaceId: WORKSPACE };
const WORKSPACE_KEY = `${HOST}:${WORKSPACE}`;

function tab(tabId: string, target: WorkspaceTabTarget): WorkspaceTab {
  return { tabId, target, createdAt: 1 };
}
const agent = (tabId: string, agentId: string) => tab(tabId, { kind: "agent", agentId });
const draft = (tabId: string) => tab(tabId, { kind: "draft", draftId: tabId });
const desktop = (tabId: string) => tab(tabId, { kind: "remote_desktop" });

/** The store keeps tab records on its panes; the public type does not show them. */
function layout(input: {
  tabs: WorkspaceTab[];
  focusedTabId: string;
  focusedPaneId?: string;
  hiddenPaneIds?: readonly string[];
}): WorkspaceLayout {
  const focusedPaneId = input.focusedPaneId ?? "main";
  return {
    root: {
      kind: "pane",
      pane: {
        id: focusedPaneId,
        tabs: input.tabs,
        tabIds: input.tabs.map((entry) => entry.tabId),
        focusedTabId: input.focusedTabId,
      },
    },
    focusedPaneId,
  } as unknown as WorkspaceLayout;
}

function twoPaneLayout(input: {
  leftTabs: WorkspaceTab[];
  leftFocusedTabId: string;
  rightTabs: WorkspaceTab[];
  rightFocusedTabId: string;
  focusedPaneId: string;
  leftHidden?: boolean;
}): WorkspaceLayout {
  return {
    root: {
      kind: "group",
      group: {
        id: "root",
        direction: "horizontal",
        sizes: [0.5, 0.5],
        children: [
          {
            kind: "pane",
            pane: {
              id: "left",
              tabs: input.leftTabs,
              tabIds: input.leftTabs.map((entry) => entry.tabId),
              focusedTabId: input.leftFocusedTabId,
              ...(input.leftHidden === true ? { hidden: true } : {}),
            },
          },
          {
            kind: "pane",
            pane: {
              id: "right",
              tabs: input.rightTabs,
              tabIds: input.rightTabs.map((entry) => entry.tabId),
              focusedTabId: input.rightFocusedTabId,
            },
          },
        ],
      },
    },
    focusedPaneId: input.focusedPaneId,
  } as unknown as WorkspaceLayout;
}

function setLayout(value: WorkspaceLayout) {
  useWorkspaceLayoutStore.setState({ layoutByWorkspace: { [WORKSPACE_KEY]: value } });
}

function authorize(input: { permissions?: string[]; workspaceIds?: readonly string[] } = {}) {
  const store = useSessionStore.getState();
  store.initializeSession(HOST, null as unknown as DaemonClient);
  store.updateSessionServerInfo(HOST, {
    serverId: HOST,
    hostname: "computer",
    version: "0.1.7",
    permissions: (input.permissions ?? ["workspace.write"]) as never,
  });
  store.setWorkspaces(
    HOST,
    new Map(
      (input.workspaceIds ?? [WORKSPACE]).map((id) => [
        id,
        { id, name: id } as unknown as WorkspaceDescriptor,
      ]),
    ),
  );
}

function focusedAgentId(agentId: string | null) {
  useSessionStore.getState().setFocusedAgentId(HOST, agentId);
}

beforeEach(() => {
  authorize();
  focusedAgentId(null);
});
afterEach(() => {
  useSessionStore.getState().clearSession(HOST);
  useWorkspaceLayoutStore.setState({ layoutByWorkspace: {} });
});

test("the Agent focused in a visible pane is the captured destination", () => {
  setLayout(
    twoPaneLayout({
      leftTabs: [agent("tab-agent", "agent-1")],
      leftFocusedTabId: "tab-agent",
      rightTabs: [desktop("tab-desktop"), agent("tab-other", "agent-2")],
      rightFocusedTabId: "tab-desktop",
      focusedPaneId: "right",
    }),
  );
  expect(resolveDesktopAgentReturnTarget(HOST, SCOPE, null)?.tabId).toBe("tab-agent");
});

test("a hidden pane's focused Agent is not an exact destination", () => {
  setLayout(
    twoPaneLayout({
      leftTabs: [agent("tab-agent", "agent-1")],
      leftFocusedTabId: "tab-agent",
      rightTabs: [desktop("tab-desktop")],
      rightFocusedTabId: "tab-desktop",
      focusedPaneId: "right",
      leftHidden: true,
    }),
  );
  // Nothing exact and no single unambiguous conversation: the viewer offers its own
  // controls rather than guessing between candidates.
  expect(resolveDesktopAgentReturnTarget(HOST, SCOPE, null)).toBeNull();
});

test("this host's focused Agent is used when no pane holds the focus", () => {
  setLayout(
    layout({
      tabs: [agent("tab-one", "agent-1"), desktop("tab-desktop"), agent("tab-two", "agent-2")],
      focusedTabId: "tab-desktop",
    }),
  );
  focusedAgentId("agent-2");
  expect(resolveDesktopAgentReturnTarget(HOST, SCOPE, "agent-2")?.tabId).toBe("tab-two");
  // A focused Agent from another conversation in this workspace is not a candidate.
  expect(resolveDesktopAgentReturnTarget(HOST, SCOPE, "agent-missing")).toBeNull();
});

test("a workspace with exactly one Agent or draft resolves to it", () => {
  setLayout(
    layout({ tabs: [draft("tab-draft"), desktop("tab-desktop")], focusedTabId: "tab-desktop" }),
  );
  expect(resolveDesktopAgentReturnTarget(HOST, SCOPE, null)?.tabId).toBe("tab-draft");
  setLayout(layout({ tabs: [agent("tab-one", "agent-1")], focusedTabId: "tab-one" }));
  expect(resolveDesktopAgentReturnTarget(HOST, SCOPE, null)?.tabId).toBe("tab-one");
});

test("several candidates with no known identity resolve to nothing", () => {
  setLayout(
    layout({
      tabs: [agent("tab-one", "agent-1"), desktop("tab-desktop"), agent("tab-two", "agent-2")],
      focusedTabId: "tab-desktop",
    }),
  );
  expect(resolveDesktopAgentReturnTarget(HOST, SCOPE, null)).toBeNull();
  // A desktop-only workspace has no Agent destination at all.
  setLayout(layout({ tabs: [desktop("tab-desktop")], focusedTabId: "tab-desktop" }));
  expect(resolveDesktopAgentReturnTarget(HOST, SCOPE, null)).toBeNull();
});

test("another computer's workspace and an unauthorized host resolve to nothing", () => {
  setLayout(
    layout({
      tabs: [agent("tab-one", "agent-1")],
      focusedTabId: "tab-one",
    }),
  );
  expect(resolveDesktopAgentReturnTarget("other-host", SCOPE, null)).toBeNull();
  expect(
    resolveDesktopAgentReturnTarget(HOST, { serverId: HOST, workspaceId: "elsewhere" }, null),
  ).toBeNull();
  authorize({ permissions: ["workspace.read"], workspaceIds: [WORKSPACE] });
  expect(resolveDesktopAgentReturnTarget(HOST, SCOPE, null)).toBeNull();
  authorize({ permissions: ["workspace.write"], workspaceIds: ["other-workspace"] });
  expect(resolveDesktopAgentReturnTarget(HOST, SCOPE, null)).toBeNull();
});
