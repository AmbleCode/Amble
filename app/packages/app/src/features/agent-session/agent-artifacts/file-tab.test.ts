import { expect, test } from "vitest";
import { createWorkspaceFileTabTarget } from "@/workspace/file-open";
import { WorkspaceLayoutPersistedStateSchema } from "@/stores/workspace-layout-storage";
import {
  collectAllTabs,
  createDefaultLayout,
  FOCUSED_PANE_PLACEMENT,
  openTabInLayoutFocused,
  restoreWorkspaceLayout,
} from "@/stores/workspace-layout-actions";
import { artifactOpenRequest, artifactOpensInTab, screenshotOpenRequest } from "./file-tab-request";

test("a spreadsheet artifact is a durable file tab, reopened once, with its original authority", () => {
  const request = artifactOpenRequest({
    kind: "generated",
    tier: "deliverable",
    id: "budget",
    path: "out/budget.xlsx",
    cwd: "/repo",
    label: "budget.xlsx",
    mimeType: "application/octet-stream",
  })!;
  const target = createWorkspaceFileTabTarget(request.location);
  const opened = openTabInLayoutFocused({
    layout: createDefaultLayout(),
    target,
    now: 0,
    placement: FOCUSED_PANE_PLACEMENT,
    explorerSidebarPaneId: null,
  })!;
  const persisted = WorkspaceLayoutPersistedStateSchema.parse(
    JSON.parse(JSON.stringify({ layoutByWorkspace: { workspace: opened.layout } })),
  );
  const restored = restoreWorkspaceLayout(persisted.layoutByWorkspace.workspace, null);
  const reopened = openTabInLayoutFocused({
    layout: restored,
    target,
    now: 1,
    placement: FOCUSED_PANE_PLACEMENT,
    explorerSidebarPaneId: null,
  })!;
  expect(reopened.tabId).toBe(opened.tabId);
  expect(collectAllTabs(reopened.layout.root)).toHaveLength(1);
  expect(collectAllTabs(reopened.layout.root)[0].target).toEqual(target);
});

test("uploads persist only their reference, and malformed authority cannot become a filesystem tab", () => {
  const request = artifactOpenRequest({
    kind: "file",
    id: "upload",
    path: "/uploads/budget.xlsx",
    label: "budget.xlsx",
    mimeType: "application/octet-stream",
  })!;
  expect(request.location.artifact?.authority).toBe("upload");
  const target = createWorkspaceFileTabTarget(request.location);
  const opened = openTabInLayoutFocused({
    layout: createDefaultLayout(),
    target,
    now: 0,
    placement: FOCUSED_PANE_PLACEMENT,
    explorerSidebarPaneId: null,
  })!;
  expect(
    WorkspaceLayoutPersistedStateSchema.safeParse({
      layoutByWorkspace: { workspace: opened.layout },
    }).success,
  ).toBe(true);
  const damaged = JSON.parse(JSON.stringify({ layoutByWorkspace: { workspace: opened.layout } }));
  damaged.layoutByWorkspace.workspace.root.pane.tabs[0].target.artifact.authority = "other";
  expect(WorkspaceLayoutPersistedStateSchema.safeParse(damaged).success).toBe(false);
});

test.each([
  "notes.pdf",
  "budget.xlsx",
  "report.PDF",
  "archive.zip",
  "report.docx",
  "book.epub",
  "slides.pptx",
  "draft.pages",
])("%s opens directly in a tab", (label) => {
  expect(
    artifactOpensInTab({
      kind: "file",
      id: label,
      path: `/uploads/${label}`,
      label,
      mimeType: "application/octet-stream",
    }),
  ).toBe(true);
});

test.each(["photo.png", "README.md", "clip.wav", "index.ts"])(
  "%s keeps its preview first and can open in a tab",
  (label) => {
    const artifact = {
      kind: "file" as const,
      id: label,
      path: `/uploads/${label}`,
      label,
      mimeType: "application/octet-stream",
    };
    expect(artifactOpensInTab(artifact)).toBe(false);
    expect(artifactOpenRequest(artifact).location.artifact?.authority).toBe("upload");
  },
);

test("screenshots persist a conversation identity without image bytes or a fabricated host path", () => {
  const request = screenshotOpenRequest("agent", {
    id: "shot",
    label: "Screenshot",
    dataUri: "data:image/png;base64,secret",
  });
  const target = createWorkspaceFileTabTarget(request.location);
  const opened = openTabInLayoutFocused({
    layout: createDefaultLayout(),
    target,
    now: 0,
    placement: FOCUSED_PANE_PLACEMENT,
    explorerSidebarPaneId: null,
  })!;
  const persisted = JSON.stringify({ layoutByWorkspace: { workspace: opened.layout } });
  expect(persisted).not.toContain("secret");
  expect(
    WorkspaceLayoutPersistedStateSchema.parse(JSON.parse(persisted)).layoutByWorkspace.workspace,
  ).toEqual(opened.layout);
  const otherAgent = createWorkspaceFileTabTarget(
    screenshotOpenRequest("other-agent", { id: "shot", label: "Screenshot" }).location,
  );
  const second = openTabInLayoutFocused({
    layout: opened.layout,
    target: otherAgent,
    now: 1,
    placement: FOCUSED_PANE_PLACEMENT,
    explorerSidebarPaneId: null,
  })!;
  expect(second.tabId).not.toBe(opened.tabId);
  expect(collectAllTabs(second.layout.root)).toHaveLength(2);
});
