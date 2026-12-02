import { beforeEach, expect, it, vi } from "vitest";
import { attachViewportScreenshot, attachAgentNote } from "./screenshot";
const fixture = vi.hoisted(() => ({
  persist: vi.fn(),
  save: vi.fn(),
  open: vi.fn(),
  ensureSidePane: vi.fn(() => "side"),
  hydrate: vi.fn(),
  remove: vi.fn(),
  draft: {
    text: "My unsent description",
    attachments: [{ kind: "image", metadata: { id: "existing" } }],
  },
  tabs: [{ target: { kind: "agent", agentId: "agent" } }] as Array<{
    target: { kind: string; agentId?: string; draftId?: string };
  }>,
}));
vi.mock("@/attachments/service", () => ({
  persistAttachmentFromDataUrl: fixture.persist,
  deleteAttachments: fixture.remove,
}));
vi.mock("@/stores/draft-store", () => ({
  useDraftStore: {
    getState: () => ({
      getDraftInput: () => fixture.draft,
      saveDraftInput: fixture.save,
      hydrateDraftInput: fixture.hydrate,
    }),
  },
}));
vi.mock("@/stores/draft-keys", () => ({
  generateDraftId: () => "new",
  buildDraftStoreKey: ({ agentId, draftId }: { agentId: string; draftId?: string }) =>
    draftId || agentId,
}));
vi.mock("@/workspace-tabs/model", () => ({ buildWorkspaceTabPersistenceKey: () => "workspace" }));
vi.mock("@/stores/workspace-layout-store", () => ({
  collectAllPanes: () => [],
  collectAllTabs: () => fixture.tabs,
  useWorkspaceLayoutStore: {
    getState: () => ({
      layoutByWorkspace: { workspace: { root: {} } },
      sidePaneIdByWorkspace: {},
      ensureSidePane: fixture.ensureSidePane,
      openTab: fixture.open,
    }),
  },
}));
beforeEach(() => {
  vi.clearAllMocks();
  fixture.persist.mockResolvedValue({ id: "screenshot", mimeType: "image/png" });
  fixture.tabs = [{ target: { kind: "agent", agentId: "agent" } }];
  fixture.draft = {
    text: "My unsent description",
    attachments: [{ kind: "image", metadata: { id: "existing" } }],
  };
});
const input = {
  serverId: "host",
  workspaceId: "workspace",
  compact: false,
  isActive: () => true,
  capture: async () => "data:image/png;base64,aW1hZ2U=",
};
it("adds a removable image to the existing draft while preserving text and attachments", async () => {
  await attachViewportScreenshot(input);
  expect(fixture.save).toHaveBeenCalledWith({
    draftKey: "agent",
    draft: {
      text: "My unsent description",
      attachments: [
        fixture.draft.attachments[0],
        { kind: "image", metadata: { id: "screenshot", mimeType: "image/png" } },
      ],
    },
  });
  expect(fixture.open).toHaveBeenCalledWith(
    expect.objectContaining({ target: { kind: "agent", agentId: "agent" }, intent: "reveal" }),
  );
});
it("uses a new unsent draft instead of choosing among multiple agents", async () => {
  fixture.tabs.push({ target: { kind: "agent", agentId: "other" } });
  await attachViewportScreenshot(input);
  expect(fixture.save).toHaveBeenCalledWith(expect.objectContaining({ draftKey: "new" }));
});
it("reveals an existing agent in its own pane without creating or forcing a side pane", async () => {
  await attachViewportScreenshot(input);
  expect(fixture.ensureSidePane).not.toHaveBeenCalled();
  expect(fixture.open).toHaveBeenCalledWith({
    workspaceKey: "workspace",
    target: { kind: "agent", agentId: "agent" },
    intent: "reveal",
  });
});
it("keeps an existing unsent draft in its own pane", async () => {
  fixture.tabs = [{ target: { kind: "draft", draftId: "saved-draft" } }];
  await attachViewportScreenshot(input);
  expect(fixture.ensureSidePane).not.toHaveBeenCalled();
  expect(fixture.open).toHaveBeenCalledWith({
    workspaceKey: "workspace",
    target: { kind: "draft", draftId: "saved-draft" },
    intent: "reveal",
  });
  expect(fixture.save).toHaveBeenCalledWith(expect.objectContaining({ draftKey: "saved-draft" }));
});
it("reveals a new recipient without adding a desktop split when no composer exists", async () => {
  fixture.tabs = [];
  await attachViewportScreenshot(input);
  expect(fixture.ensureSidePane).not.toHaveBeenCalled();
  expect(fixture.open).toHaveBeenCalledWith({
    workspaceKey: "workspace",
    target: { kind: "draft", draftId: "new" },
    intent: "reveal",
  });
});
it("opens a compact recipient without adding a desktop split", async () => {
  fixture.tabs = [];
  await attachViewportScreenshot({ ...input, compact: true });
  expect(fixture.ensureSidePane).not.toHaveBeenCalled();
  expect(fixture.open).toHaveBeenCalledWith({
    workspaceKey: "workspace",
    target: { kind: "draft", draftId: "new" },
    intent: "reveal",
  });
});
it("does not attach or focus after the workspace changes during capture", async () => {
  let active = true;
  await attachViewportScreenshot({
    ...input,
    isActive: () => active,
    capture: async () => {
      active = false;
      return "data:image/png;base64,aW1hZ2U=";
    },
  });
  expect(fixture.save).not.toHaveBeenCalled();
  expect(fixture.persist).not.toHaveBeenCalled();
  expect(fixture.open).not.toHaveBeenCalled();
});
it("leaves the draft alone on capture failure", async () => {
  await expect(attachViewportScreenshot({ ...input, capture: async () => null })).rejects.toThrow(
    "PREVIEW_SCREENSHOT_FAILED",
  );
  expect(fixture.save).not.toHaveBeenCalled();
});
it("adds approved design text and project assets without replacing other draft content", async () => {
  const file = {
    kind: "workspace_file" as const,
    path: "design/logo.png",
    selection: { kind: "whole_file" as const },
  };
  await attachAgentNote({ ...input, text: "Approved design notes", files: [file, file] });
  expect(fixture.save).toHaveBeenCalledWith({
    draftKey: "agent",
    draft: {
      text: "My unsent description\n\nApproved design notes",
      attachments: [fixture.draft.attachments[0], file],
    },
  });
  expect(fixture.persist).not.toHaveBeenCalled();
});
it("discards design insertion when the scoped draft hydration becomes stale", async () => {
  let active = true;
  fixture.hydrate.mockImplementationOnce(async () => {
    active = false;
  });
  await attachAgentNote({ ...input, text: "Approved design notes", isActive: () => active });
  expect(fixture.save).not.toHaveBeenCalled();
  expect(fixture.open).not.toHaveBeenCalled();
});
it("rejects adding project references to a conversation outside its workspace", async () => {
  await expect(
    attachAgentNote({ ...input, text: "Approved design notes", isTargetAllowed: () => false }),
  ).rejects.toThrow("DRAFT_TARGET_SCOPE_MISMATCH");
  expect(fixture.hydrate).not.toHaveBeenCalled();
  expect(fixture.save).not.toHaveBeenCalled();
  expect(fixture.open).not.toHaveBeenCalled();
});

it("removes a newly persisted screenshot if its workspace was left during persistence", async () => {
  let active = true;
  fixture.persist.mockImplementationOnce(async () => {
    active = false;
    return { id: "cancelled" };
  });
  await attachViewportScreenshot({ ...input, isActive: () => active });
  expect(fixture.remove).toHaveBeenCalledWith([{ id: "cancelled" }]);
  expect(fixture.save).not.toHaveBeenCalled();
});
