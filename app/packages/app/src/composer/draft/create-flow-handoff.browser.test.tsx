import { act, useCallback, useLayoutEffect, useMemo, type ReactNode } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { useStore } from "zustand";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { isCreateFlowAwaitingDraftHandoff, useCreateFlowStore } from "@/stores/create-flow-store";
import {
  collectAllTabs,
  createWorkspaceLayoutStore,
  findPaneById,
} from "@/stores/workspace-layout-store";
import { useDraftAgentCreateFlow } from "./create-flow";
import { useDraftPanelDescriptor } from "@/panels/draft-panel-descriptor";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => null,
    setItem: async () => undefined,
    removeItem: async () => undefined,
  },
}));

vi.mock("expo-router", () => ({
  router: { push: vi.fn(), replace: vi.fn() },
  useLocalSearchParams: () => ({}),
  useGlobalSearchParams: () => ({}),
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useNavigation: () => ({}),
  useRootNavigationState: () => null,
  useSegments: () => [],
  Link: () => null,
  Redirect: () => null,
}));

const workspaceKey = "server-1:workspace-1";
const draftId = "draft-new-chat";
const prompt = 'Keep CASE: "Hello, Amble!" — Is this the same tab?';
let container: HTMLDivElement;
let root: ReturnType<typeof createRegistriesRoot>;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  useCreateFlowStore.getState().clearAll();
  container = document.createElement("div");
  document.body.append(container);
  root = createRegistriesRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  useCreateFlowStore.getState().clearAll();
  vi.unstubAllGlobals();
});

test.each([1280, 390])(
  "creation keeps one chat tab through a delayed sent handoff at %spx",
  async (width) => {
    await page.viewport(width, 844);
    const layoutStore = createWorkspaceLayoutStore();
    const actions = layoutStore.getState();
    const otherAgentTabId = actions.openTab({
      workspaceKey,
      target: { kind: "agent", agentId: "other-agent" },
      intent: "reveal",
    });
    const beforeTabId = actions.openTab({
      workspaceKey,
      target: { kind: "file", path: "/repo/before.ts" },
      // A file revealed on a compact layout opens in a sheet; this one has to be a pane tab.
      intent: "background",
    });
    const draftTabId = actions.openTab({
      workspaceKey,
      target: { kind: "draft", draftId },
      intent: "reveal",
    })!;
    const afterTabId = actions.openTab({
      workspaceKey,
      target: { kind: "file", path: "/repo/after.ts" },
      intent: "background",
    });
    let releaseHandoff!: () => void;
    const handoff = new Promise<void>((resolve) => {
      releaseHandoff = resolve;
    });
    let submission: Promise<void> | undefined;
    const committedChatTabs: string[][] = [];
    const createRequest = vi.fn(async (_input: { text: string }) => ({
      agentId: "agent-1",
      result: { id: "agent-1" },
    }));

    function DraftTitle() {
      const descriptor = useDraftPanelDescriptor(
        { kind: "draft", draftId },
        { serverId: "server-1" },
      );
      return <span>{descriptor.label}</span>;
    }

    function WorkspaceCreation() {
      const layout = useStore(layoutStore, (state) => state.layoutByWorkspace[workspaceKey]);
      const tabs = useMemo(() => collectAllTabs(layout.root), [layout]);
      const pendingByDraftId = useCreateFlowStore((state) => state.pendingByDraftId);
      const pending = pendingByDraftId[draftId];
      const { handleCreateFromInput } = useDraftAgentCreateFlow({
        draftId,
        getPendingServerId: () => "server-1",
        buildDraftAgent: (attempt) => ({ attempt }),
        createRequest,
        onCreateSuccess: async ({ result }) => {
          // Let the host directory and the sent lifecycle render before the
          // draft panel replaces its slot, exposing the original race.
          await handoff;
          actions.replaceTab(workspaceKey, draftTabId, { kind: "agent", agentId: result.id });
        },
      });
      useLayoutEffect(() => {
        actions.reconcileTabs(workspaceKey, {
          agentsHydrated: true,
          terminalsHydrated: true,
          activeAgentIds: ["other-agent", ...(pending?.agentId ? [pending.agentId] : [])],
          autoOpenAgentIds: ["other-agent", ...(pending?.agentId ? [pending.agentId] : [])],
          standaloneTerminalIds: [],
          hasActivePendingDraftCreate: tabs.some(
            (tab) =>
              tab.target.kind === "draft" &&
              isCreateFlowAwaitingDraftHandoff({
                pending: pendingByDraftId[tab.target.draftId],
                serverId: "server-1",
                draftId: tab.target.draftId,
              }),
          ),
        });
      }, [pending?.agentId, pendingByDraftId, tabs]);
      useLayoutEffect(() => {
        committedChatTabs.push(
          tabs
            .filter((tab) => tab.target.kind === "draft" || tab.target.kind === "agent")
            .map((tab) => tab.tabId),
        );
      }, [tabs]);
      const createChat = useCallback(() => {
        submission = handleCreateFromInput({
          text: prompt,
          attachments: [],
          cwd: "/repo",
        });
      }, [handleCreateFromInput]);
      return (
        <>
          <button type="button" onClick={createChat}>
            Create chat
          </button>
          <div role="tablist" aria-label="Agent chats">
            {tabs
              .filter((tab) => tab.target.kind === "draft" || tab.target.kind === "agent")
              .map((tab) => {
                let title: ReactNode = prompt;
                if (tab.target.kind === "draft") {
                  title = <DraftTitle />;
                } else if (tab.target.kind === "agent" && tab.target.agentId === "other-agent") {
                  title = "Other running agent";
                }
                return (
                  <button
                    type="button"
                    key={tab.tabId}
                    role="tab"
                    data-tab-id={tab.tabId}
                    aria-selected={
                      findPaneById(layout.root, layout.focusedPaneId)?.focusedTabId === tab.tabId
                    }
                  >
                    {title}
                  </button>
                );
              })}
          </div>
        </>
      );
    }

    await act(async () => root.render(<WorkspaceCreation />));
    await expect.element(page.getByRole("tab", { name: "New Agent", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Create chat" }).click();
    await expect
      .poll(() => useCreateFlowStore.getState().pendingByDraftId[draftId]?.lifecycle)
      .toBe("sent");
    try {
      expect(container.querySelectorAll('[role="tab"]')).toHaveLength(2);
      expect(committedChatTabs.every((ids) => ids.length === 2)).toBe(true);
      await expect
        .element(page.getByRole("tab", { name: prompt, exact: true }))
        .toHaveAttribute("aria-selected", "true");
      await expect
        .element(page.getByRole("tab", { name: "New Agent", exact: true }))
        .not.toBeInTheDocument();
      await expect
        .element(page.getByRole("tab", { name: "Other running agent", exact: true }))
        .toBeVisible();
    } finally {
      await act(async () => {
        releaseHandoff();
        await submission;
      });
    }
    expect(createRequest).toHaveBeenCalledTimes(1);
    expect(createRequest.mock.calls[0]?.[0]).toMatchObject({ text: prompt });
    expect(committedChatTabs.every((ids) => ids.length === 2)).toBe(true);
    const layout = layoutStore.getState().layoutByWorkspace[workspaceKey];
    expect(findPaneById(layout.root, layout.focusedPaneId)?.tabIds).toEqual([
      otherAgentTabId,
      beforeTabId,
      draftTabId,
      afterTabId,
    ]);
    expect(findPaneById(layout.root, layout.focusedPaneId)?.focusedTabId).toBe(draftTabId);
    expect(collectAllTabs(layout.root).find((tab) => tab.tabId === draftTabId)?.target).toEqual({
      kind: "agent",
      agentId: "agent-1",
    });
  },
);
