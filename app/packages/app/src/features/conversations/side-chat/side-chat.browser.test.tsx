import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { PortalProvider } from "@gorhom/portal";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ToastProvider } from "@/contexts/toast-context";
import { ForkHiddenProvider } from "@/hooks/fork-chat-destination";
import { i18n } from "@/i18n/i18next";
import { createPaneFocusContextValue, PaneFocusProvider } from "@/panels/pane-context";
import { useSessionStore } from "@/stores/session-store";
import { collectAllPanes, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import type { StreamItem } from "@/types/stream";
import { AgentStreamView } from "@/agent-stream/view";
import { SIDE_CHAT_SOURCE_AGENT_LABEL } from "./model";

void i18n;
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock("expo-router", () => ({
  router: { push: () => {}, navigate: () => {}, replace: () => {} },
  useRouter: () => ({ push: () => {}, navigate: () => {}, replace: () => {} }),
  usePathname: () => "/",
  useLocalSearchParams: () => ({}),
  useGlobalSearchParams: () => ({}),
}));

const paneFocus = createPaneFocusContextValue({ isWorkspaceFocused: true, isPaneFocused: true });

const userPrompt: StreamItem = {
  kind: "user_message",
  id: "user-1",
  messageId: "user-msg-1",
  text: "Explain how caching works here",
  timestamp: new Date(2026, 10, 6, 23, 10),
  timelineCursor: { epoch: "ep-1", seq: 1, anchorSeq: 1 },
};

const assistantReply: StreamItem = {
  kind: "assistant_message",
  id: "reply-1",
  messageId: "assistant-msg-1",
  text: "The cache stores parsed items by key.",
  timestamp: new Date(2026, 10, 6, 23, 11),
  timelineCursor: { epoch: "ep-1", seq: 2, anchorSeq: 2 },
};

async function mountStream(options: { forkHidden?: boolean; sideChatSourceAgentId?: string } = {}) {
  await page.viewport(900, 700);
  const buildAgentForkContext = vi.fn(async () => ({
    attachment: {
      type: "text" as const,
      mimeType: "text/plain" as const,
      contextKind: "chat_history" as const,
      title: "Chat history",
      text: "<chat-history-summary>history</chat-history-summary>",
    },
    itemCount: 2,
    boundaryCursor: { epoch: "ep-1", seq: 2 },
    boundaryMessageId: "assistant-msg-1",
  }));
  const sendAgentMessage = vi.fn(async () => ({ deliveryStatus: "sent" as const }));

  useWorkspaceLayoutStore.setState({ layoutMode: "split-panes", layoutByWorkspace: {} });
  useWorkspaceLayoutStore.getState().openTab({
    workspaceKey: "host:ws-1",
    target: { kind: "agent", agentId: "agent-1" },
    intent: "reveal",
  });

  const agents = new Map();
  if (options.sideChatSourceAgentId) {
    agents.set("agent-1", {
      id: "agent-1",
      serverId: "host",
      provider: "codex",
      status: "idle",
      cwd: "/work",
      workspaceId: "ws-1",
      parentAgentId: null,
      archivedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastActivityAt: new Date(),
      turn: { phase: "idle" },
      pendingPermissions: [],
      requiresAttention: false,
      attentionReason: null,
      labels: { [SIDE_CHAT_SOURCE_AGENT_LABEL]: options.sideChatSourceAgentId },
    });
  }

  useSessionStore.setState({
    sessions: {
      host: {
        client: {
          buildAgentForkContext,
          sendAgentMessage,
        } as never,
        serverInfo: {
          features: {
            agentForkContext: true,
            agentForkContextCursor: true,
            nonAgentMessageQueue: true,
          },
        } as never,
        agents,
        agentDetails: new Map(),
        agentStreamTail: new Map(),
        agentStreamHead: new Map(),
        agentTasks: new Map(),
        messageSubmissions: new Map(),
        agentTimelineCursor: new Map(),
        agentTimelineUnsettledTurn: new Map(),
        agentTimelineHasOlder: new Map(),
        agentTimelineHasNewer: new Map(),
        agentTimelineLatestRewind: new Map(),
        agentTimelineOlderFetchInFlight: new Map(),
        agentHistorySyncGeneration: new Map(),
        agentAuthoritativeHistoryApplied: new Map(),
        agentCachedTimelineRestored: new Map(),
        initializingAgents: new Map(),
        workspaceAgentActivity: new Map(),
        agentOverlays: new Map(),
        agentOverlayBases: new Map(),
        workspaces: new Map(),
        projects: new Map(),
        restoringWorkspaces: new Map(),
        pendingPermissions: new Map(),
        fileExplorer: new Map(),
      } as never,
    },
  });

  const host = document.createElement("div");
  host.style.cssText = "width:880px;height:620px;display:flex;flex-direction:column";
  document.body.append(host);
  const root = createRegistriesRoot(host);
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <PortalProvider>
          <ToastProvider>
            <PaneFocusProvider value={paneFocus}>
              <ForkHiddenProvider value={options.forkHidden ?? false}>
                <AgentStreamView
                  agentId="agent-1"
                  serverId="host"
                  context={{
                    serverId: "host",
                    id: "agent-1",
                    provider: "codex",
                    status: "idle",
                    cwd: "/work",
                    workspaceId: "ws-1",
                  }}
                  streamItems={[userPrompt, assistantReply]}
                  pendingPermissions={new Map()}
                  turnPresentation={{
                    isActive: false,
                    isCancelling: false,
                    startedAt: null,
                    turnId: null,
                  }}
                />
              </ForkHiddenProvider>
            </PaneFocusProvider>
          </ToastProvider>
        </PortalProvider>
      </QueryClientProvider>,
    );
  });

  await expect.element(page.getByTestId("assistant-message")).toBeVisible();
  return {
    host,
    buildAgentForkContext,
    sendAgentMessage,
    cleanup: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
}

let cleanupCurrent: (() => void) | null = null;
afterEach(() => {
  cleanupCurrent?.();
  cleanupCurrent = null;
  useSessionStore.setState({ sessions: {} });
  useWorkspaceLayoutStore.setState({ layoutByWorkspace: {} });
});

describe("Side chat on any message", () => {
  it("offers Ask in side chat on both user and assistant messages and opens a side-pane fork", async () => {
    const mounted = await mountStream();
    cleanupCurrent = mounted.cleanup;

    const sideChatButtons = page.getByRole("button", { name: "Ask in side chat" }).elements();
    expect(sideChatButtons).toHaveLength(2);

    await userEvent.click(page.getByTestId("user-message-side-chat"));
    await vi.waitFor(() => {
      expect(mounted.buildAgentForkContext).toHaveBeenCalledWith("agent-1", {
        boundaryCursor: { epoch: "ep-1", seq: 1 },
        boundaryMessageId: "user-msg-1",
      });
    });

    const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace["host:ws-1"];
    expect(layout).toBeDefined();
    expect(collectAllPanes(layout!.root)).toHaveLength(2);
  });

  it("hides Ask in side chat in one-conversation Bot chats", async () => {
    const mounted = await mountStream({ forkHidden: true });
    cleanupCurrent = mounted.cleanup;

    expect(page.getByRole("button", { name: "Ask in side chat" }).elements()).toHaveLength(0);
  });

  it("shows Send to main chat inside a side chat and queues the reply onto the main chat", async () => {
    const mounted = await mountStream({ sideChatSourceAgentId: "agent-main" });
    cleanupCurrent = mounted.cleanup;

    const sendBtn = page.getByTestId("assistant-turn-send-to-main");
    await expect.element(sendBtn).toBeVisible();
    await userEvent.click(sendBtn);

    await vi.waitFor(() => {
      expect(mounted.sendAgentMessage).toHaveBeenCalledWith(
        "agent-main",
        "The cache stores parsed items by key.",
        { activeTurnBehavior: "queue" },
      );
    });
  });

  it("shows Ask in side chat for selected text inside a message", async () => {
    const mounted = await mountStream();
    cleanupCurrent = mounted.cleanup;

    const assistantEl = mounted.host.querySelector('[data-testid="assistant-message"]')!;
    const walker = document.createTreeWalker(assistantEl, NodeFilter.SHOW_TEXT);
    const textNode = walker.nextNode()!;
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 9);
    act(() => {
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      document.dispatchEvent(new Event("selectionchange"));
    });

    const selectionAction = page.getByTestId("side-chat-selection-action");
    await expect.element(selectionAction).toBeVisible();
    await userEvent.click(selectionAction);

    await vi.waitFor(() => {
      expect(mounted.buildAgentForkContext).toHaveBeenCalledWith("agent-1", {
        boundaryCursor: { epoch: "ep-1", seq: 2 },
        boundaryMessageId: "assistant-msg-1",
      });
    });
  });
});
