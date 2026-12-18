import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWorkspaceAttachmentsStore } from "@/attachments/workspace-attachments-store";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { collectAllPanes, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { isTopLevelActivityAgent } from "@/utils/top-level-agent-activity";
import { deriveWorkspaceAgentVisibility } from "@/workspace-tabs/agent-visibility";
import { normalizeWorkspaceTabTarget, workspaceTabTargetsEqual } from "@/workspace-tabs/identity";
import { useSideChatDraftStore } from "./draft-store";
import {
  buildSideChatLabels,
  buildSideChatQuoteAttachment,
  isSideChatAgent,
  isSidebarHiddenAgent,
  readSideChatAnchorText,
  readSideChatSourceAgentId,
  SIDE_CHAT_ANCHOR_TEXT_LABEL,
  SIDE_CHAT_SOURCE_AGENT_LABEL,
  sideChatOpenKey,
} from "./model";

function makeAgent(id: string, overrides: Partial<Agent> = {}): Agent {
  const now = new Date("2026-12-16T10:00:00.000Z");
  return {
    id,
    serverId: "srv",
    provider: "codex",
    status: "idle",
    cwd: "/repo",
    workspaceId: "ws-1",
    parentAgentId: null,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
    lastActivityAt: now,
    turn: { phase: "idle" },
    pendingPermissions: [],
    requiresAttention: false,
    attentionReason: null,
    labels: {},
    ...overrides,
  } as Agent;
}

describe("side-chat model", () => {
  it("builds and reads side-chat labels and quote attachments", () => {
    const labels = buildSideChatLabels({
      sourceAgentId: "agent-main",
      anchorText: "  First line\r\nSecond line  ",
    });
    expect(labels).toEqual({
      [SIDE_CHAT_SOURCE_AGENT_LABEL]: "agent-main",
      [SIDE_CHAT_ANCHOR_TEXT_LABEL]: "First line\nSecond line",
    });
    expect(readSideChatSourceAgentId(labels)).toBe("agent-main");
    expect(readSideChatAnchorText(labels)).toBe("First line\nSecond line");
    expect(isSideChatAgent({ labels })).toBe(true);
    expect(isSidebarHiddenAgent({ labels, background: false })).toBe(true);
    expect(isSidebarHiddenAgent({ labels: {}, background: true })).toBe(true);
    expect(isSidebarHiddenAgent({ labels: {}, background: false })).toBe(false);

    expect(buildSideChatQuoteAttachment("  First line  ")).toEqual({
      type: "text",
      mimeType: "text/plain",
      title: "Side chat quote",
      text: "Asking about this message from the main chat:\n\nFirst line",
    });
    expect(buildSideChatQuoteAttachment("   ")).toBeNull();
  });

  it("caps long anchor text in labels while preserving full quote attachment up to quote limit", () => {
    const longText = "x".repeat(2500);
    const labels = buildSideChatLabels({ sourceAgentId: "agent-main", anchorText: longText });
    expect(labels[SIDE_CHAT_ANCHOR_TEXT_LABEL]?.length).toBe(2001);
    const attachment = buildSideChatQuoteAttachment(longText);
    expect(attachment?.text).toContain(longText);
  });

  it("deduplicates open keys by source agent, boundary, and anchor text", () => {
    const cursorKey = sideChatOpenKey({
      sourceAgentId: "a1",
      boundary: { boundaryCursor: { epoch: "e1", seq: 4 }, boundaryMessageId: "m1" },
      anchorText: "hello",
    });
    expect(cursorKey).toBe("a1|e1:4|hello");
    expect(sideChatOpenKey({ sourceAgentId: "a1", anchorText: "" })).toBe("a1|tip|");
  });
});

describe("side-chat draft store and workspace tab setup", () => {
  afterEach(() => {
    useSideChatDraftStore.setState({ draftsById: {} });
  });

  it("stores and clears draft metadata", () => {
    useSideChatDraftStore.getState().setSideChatDraft("draft-1", {
      sourceAgentId: "agent-1",
      anchorText: "  selected snippet  ",
    });
    expect(useSideChatDraftStore.getState().getSideChatDraft("draft-1")).toEqual({
      sourceAgentId: "agent-1",
      anchorText: "selected snippet",
    });
    useSideChatDraftStore.getState().clearSideChatDraft("draft-1");
    expect(useSideChatDraftStore.getState().getSideChatDraft("draft-1")).toBeNull();
  });

  it("preserves setup.sideChat across tab target normalization and equality", () => {
    const target = {
      kind: "draft" as const,
      draftId: "draft-side",
      setup: {
        provider: "codex",
        cwd: "/repo",
        modeId: null,
        model: null,
        thinkingOptionId: null,
        providerOptions: {},
        sideChat: { sourceAgentId: "agent-main" },
      },
    };
    const normalized = normalizeWorkspaceTabTarget(target);
    expect(normalized).toEqual(target);
    expect(workspaceTabTargetsEqual(normalized!, target)).toBe(true);
    expect(
      workspaceTabTargetsEqual(target, {
        ...target,
        setup: { ...target.setup, sideChat: { sourceAgentId: "agent-other" } },
      }),
    ).toBe(false);
  });
});

describe("side-chat sidebar visibility", () => {
  it("hides side-chat and background agents from activity and auto-open while keeping explicit tabs active", () => {
    const main = makeAgent("main");
    const sideBackground = makeAgent("side-bg", {
      background: true,
      labels: { [SIDE_CHAT_SOURCE_AGENT_LABEL]: "main" },
    });
    const sideLabelOnly = makeAgent("side-label", {
      background: false,
      labels: { [SIDE_CHAT_SOURCE_AGENT_LABEL]: "main" },
    });
    const agents = new Map([main, sideBackground, sideLabelOnly].map((a) => [a.id, a]));

    expect(isTopLevelActivityAgent(main, agents)).toBe(true);
    expect(isTopLevelActivityAgent(sideBackground, agents)).toBe(false);
    expect(isTopLevelActivityAgent(sideLabelOnly, agents)).toBe(false);

    const visibility = deriveWorkspaceAgentVisibility({
      sessionAgents: agents,
      workspaceId: "ws-1",
    });
    expect(visibility.autoOpenAgentIds.has("main")).toBe(true);
    expect(visibility.autoOpenAgentIds.has("side-bg")).toBe(false);
    expect(visibility.autoOpenAgentIds.has("side-label")).toBe(false);
    expect(visibility.activeAgentIds.has("side-bg")).toBe(true);
    expect(visibility.activeAgentIds.has("side-label")).toBe(true);
  });
});

describe("side-chat layout integration", () => {
  beforeEach(() => {
    useWorkspaceLayoutStore.setState({ layoutMode: "split-panes", layoutByWorkspace: {} });
    useWorkspaceAttachmentsStore.setState({ attachmentsByScope: {} });
    useSideChatDraftStore.setState({ draftsById: {} });
    useSessionStore.setState({ sessions: {} });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("opens a side-chat draft in a side pane when invoked via openWorkspaceTargetAtLocation", async () => {
    const { openWorkspaceTargetAtLocation } = await import("@/workspace-tabs/open-beside");
    useWorkspaceLayoutStore.getState().openTab({
      workspaceKey: "srv:ws-1",
      target: { kind: "agent", agentId: "agent-main" },
      intent: "reveal",
    });
    const tabId = openWorkspaceTargetAtLocation({
      workspaceKey: "srv:ws-1",
      target: {
        kind: "draft",
        draftId: "draft-side-1",
        setup: {
          provider: "codex",
          cwd: "/repo",
          modeId: null,
          model: null,
          thinkingOptionId: null,
          providerOptions: {},
          sideChat: { sourceAgentId: "agent-main" },
        },
      },
      location: "side",
    });
    expect(tabId).toBe("draft-side-1");
    const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace["srv:ws-1"];
    expect(layout).toBeDefined();
    expect(collectAllPanes(layout!.root)).toHaveLength(2);
  });
});
