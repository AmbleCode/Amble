/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { APP_DIAGNOSIS_PROMPT, useAppDiagnosis } from "./diagnosis";

const mocks = vi.hoisted(() => ({
  sendAgentMessage: vi.fn(),
  focusTab: vi.fn(),
  openTab: vi.fn(),
  ensureSidePane: vi.fn(() => "side"),
  saveDraftInput: vi.fn(),
  replaceDraftText: vi.fn(),
  flushDraftText: vi.fn(),
  getDraftInput: vi.fn(),
  show: vi.fn(),
  error: vi.fn(),
  compact: false,
  tabs: [] as { tabId: string; target: { kind: string; agentId?: string } }[],
}));
vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeClient: () => mocks }));
vi.mock("@/contexts/toast-context", () => {
  const toastMock = { useToast: () => mocks };
  return { ...toastMock, useOptionalToast: toastMock.useToast };
});
vi.mock("@/constants/layout", () => ({ useIsCompactFormFactor: () => mocks.compact }));
vi.mock("@/workspace-tabs/model", () => ({
  buildWorkspaceTabPersistenceKey: ({
    serverId,
    workspaceId,
  }: {
    serverId: string;
    workspaceId: string;
  }) => `${serverId}:${workspaceId}`,
}));
vi.mock("@/stores/workspace-layout-store", () => ({
  collectAllTabs: () => mocks.tabs,
  useWorkspaceLayoutStore: {
    getState: () => ({
      ...mocks,
      layoutByWorkspace: { "host:one": { root: {} }, "host:two": { root: {} } },
    }),
  },
}));
vi.mock("@/stores/draft-store", () => ({ useDraftStore: { getState: () => mocks } }));
vi.mock("@/stores/draft-keys", () => ({
  generateDraftId: () => "repair-draft",
  buildDraftStoreKey: () => "new-draft-key",
}));
beforeEach(() => {
  vi.clearAllMocks();
  mocks.tabs = [];
  mocks.compact = false;
  mocks.sendAgentMessage.mockResolvedValue(undefined);
});
afterEach(cleanup);

test("the repair button fills the single agent's message box without sending", async () => {
  mocks.tabs = [{ tabId: "agent-tab", target: { kind: "agent", agentId: "agent" } }];
  const { result } = renderHook(() => useAppDiagnosis({ serverId: "host", workspaceId: "one" }));
  await act(async () => result.current.askAgent());
  expect(mocks.sendAgentMessage).not.toHaveBeenCalled();
  expect(mocks.replaceDraftText).toHaveBeenCalledWith({
    draftKey: "new-draft-key",
    text: APP_DIAGNOSIS_PROMPT,
  });
  expect(mocks.focusTab).toHaveBeenCalledWith("host:one", "agent-tab");
  expect(mocks.saveDraftInput).not.toHaveBeenCalled();
});

test("the repair button leaves unsent text alone and opens a new draft", () => {
  mocks.tabs = [{ tabId: "agent-tab", target: { kind: "agent", agentId: "agent" } }];
  mocks.getDraftInput.mockReturnValueOnce({ text: "half written", attachments: [] });
  const { result } = renderHook(() => useAppDiagnosis({ serverId: "host", workspaceId: "one" }));
  act(() => result.current.askAgent());
  expect(mocks.replaceDraftText).not.toHaveBeenCalled();
  expect(mocks.sendAgentMessage).not.toHaveBeenCalled();
  expect(mocks.saveDraftInput).toHaveBeenCalled();
});

test("an explicit script fix still goes to the single agent", async () => {
  mocks.tabs = [{ tabId: "agent-tab", target: { kind: "agent", agentId: "agent" } }];
  const { result } = renderHook(() => useAppDiagnosis({ serverId: "host", workspaceId: "one" }));
  await act(async () => result.current.send(APP_DIAGNOSIS_PROMPT));
  expect(mocks.sendAgentMessage).toHaveBeenCalledWith("agent", APP_DIAGNOSIS_PROMPT, {
    confirmRemoteAgent: true,
  });
  expect(mocks.focusTab).toHaveBeenCalledWith("host:one", "agent-tab");
  expect(mocks.saveDraftInput).not.toHaveBeenCalled();
});

test("mobile repair prepares a fresh draft through the existing tab owner", () => {
  mocks.compact = true;
  const { result } = renderHook(() => useAppDiagnosis({ serverId: "host", workspaceId: "one" }));
  act(() => result.current.askAgent());
  expect(mocks.sendAgentMessage).not.toHaveBeenCalled();
  expect(mocks.ensureSidePane).not.toHaveBeenCalled();
  expect(mocks.saveDraftInput).toHaveBeenCalledWith({
    draftKey: "new-draft-key",
    draft: { text: APP_DIAGNOSIS_PROMPT, attachments: [] },
  });
  expect(mocks.openTab).toHaveBeenCalledWith({
    workspaceKey: "host:one",
    target: { kind: "draft", draftId: "repair-draft" },
    intent: "new",
  });
});

test("a completed repair request cannot steal focus after switching projects", async () => {
  mocks.tabs = [{ tabId: "agent-tab", target: { kind: "agent", agentId: "agent" } }];
  let finish!: () => void;
  mocks.sendAgentMessage.mockReturnValue(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  const { result, rerender } = renderHook(
    ({ workspaceId }) => useAppDiagnosis({ serverId: "host", workspaceId }),
    { initialProps: { workspaceId: "one" } },
  );
  act(() => void result.current.send(APP_DIAGNOSIS_PROMPT));
  rerender({ workspaceId: "two" });
  await act(async () => finish());
  expect(mocks.focusTab).not.toHaveBeenCalled();
  expect(result.current.pending).toBe(false);
});
