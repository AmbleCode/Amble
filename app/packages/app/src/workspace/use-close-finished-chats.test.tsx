// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// This hook is one of the shared-chat-closing confirmation guard's callers (a bulk-close
// action: "Close finished chats"). The guard itself (createSharedChatCloseGuard) is unit
// tested in workspace-share/workspace-share.test.ts; these tests cover the wiring at this
// call site instead — that the hook actually asks the guard, and actually respects Cancel
// and a reported failure, rather than archiving regardless.
const confirmSharedChatClose = vi.hoisted(() => vi.fn(async () => true));
const archiveAgent = vi.hoisted(() => vi.fn(async () => undefined));
const toastError = vi.hoisted(() => vi.fn());
const toastShow = vi.hoisted(() => vi.fn());

vi.mock("@/features/conversations/workspace-share/close/index", () => ({
  confirmSharedChatClose,
}));
vi.mock("@/hooks/use-archive-agent", () => ({
  useArchiveAgent: () => ({ archiveAgent, isArchivingAgent: () => false }),
}));
vi.mock("@/contexts/toast-context", () => ({
  useToast: () => ({ error: toastError, show: toastShow }),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/stores/session-store", async () => {
  const { create } = await import("zustand");
  const useSessionStore = create(() => ({
    sessions: { host: { agents: new Map() } } as Record<string, unknown>,
  }));
  return { useSessionStore };
});
vi.mock("@/subagents/provider-state", async () => {
  const { create } = await import("zustand");
  const useProviderSubagentStore = create(() => ({ descriptors: {} }));
  return {
    useProviderSubagentStore,
    selectRunningProviderSubagentParentIds: () => new Set<string>(),
  };
});
vi.mock("./finished-agent-chats", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./finished-agent-chats")>();
  return {
    ...actual,
    selectFinishedWorkspaceChats: () => ({ agentIds: ["a1", "a2"], nextEligibilityAt: null }),
    selectFinishedWorkspaceChatIds: () => ["a1", "a2"],
  };
});

import { useCloseFinishedChats } from "./use-close-finished-chats";

const scope = { serverId: "host", workspaceId: "w1" };

beforeEach(() => {
  confirmSharedChatClose.mockClear();
  confirmSharedChatClose.mockResolvedValue(true);
  archiveAgent.mockClear();
  archiveAgent.mockResolvedValue(undefined);
  toastError.mockClear();
  toastShow.mockClear();
});

describe("useCloseFinishedChats", () => {
  it("asks the shared-chat guard before archiving the finished chats", async () => {
    const { result } = renderHook(() => useCloseFinishedChats(scope));
    await act(async () => {
      result.current.closeFinishedChats();
    });
    await waitFor(() => expect(archiveAgent).toHaveBeenCalled());
    expect(confirmSharedChatClose).toHaveBeenCalledWith({
      serverId: "host",
      agentIds: ["a1", "a2"],
      action: "archive",
    });
  });

  it("archives every finished chat once the guard confirms", async () => {
    const { result } = renderHook(() => useCloseFinishedChats(scope));
    await act(async () => {
      result.current.closeFinishedChats();
    });
    await waitFor(() => expect(archiveAgent).toHaveBeenCalledTimes(2));
    expect(archiveAgent).toHaveBeenCalledWith({ serverId: "host", agentId: "a1" });
    expect(archiveAgent).toHaveBeenCalledWith({ serverId: "host", agentId: "a2" });
    expect(toastShow).toHaveBeenCalled();
  });

  it("closes nothing and leaves every chat open when Cancel is chosen", async () => {
    confirmSharedChatClose.mockResolvedValue(false);
    const { result } = renderHook(() => useCloseFinishedChats(scope));
    await act(async () => {
      result.current.closeFinishedChats();
    });
    await waitFor(() => expect(confirmSharedChatClose).toHaveBeenCalled());
    // Let the guard's resolved promise drain before asserting the negative.
    await act(async () => {});
    expect(archiveAgent).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
    expect(toastShow).not.toHaveBeenCalled();
  });

  it("reports a failed close instead of pretending it succeeded", async () => {
    archiveAgent.mockRejectedValueOnce(new Error("offline"));
    const { result } = renderHook(() => useCloseFinishedChats(scope));
    await act(async () => {
      result.current.closeFinishedChats();
    });
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(toastShow).not.toHaveBeenCalled();
  });
});
