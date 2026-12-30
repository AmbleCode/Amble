import { createElement, useState, useMemo, useCallback, type ElementType } from "react";
import { flushSync } from "react-dom";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, commands } from "vitest/browser";
import { toByteArray } from "base64-js";
import { samplePdf } from "@/file-pane/pdf-preview/fixtures";
import { i18n } from "@/i18n/i18next";
import { darkTheme as artifactTheme } from "@/styles/theme";
import { AgentArtifactsList } from "./view";
import { collectLinkedArtifacts } from "./sources";
import { projectAgentArtifacts } from "./projection";
import { clearUploadPreviewCacheForTests } from "./preview-cache";
import { AgentArtifactsPill } from "./composer-pill";
import { SentFileAttachment } from "./sent-file-attachment";
import type { UploadedFileAttachment } from "@getpaseo/protocol/messages";
import { createUserMessage, type StreamItem } from "@/types/stream";
import { utils, write } from "xlsx";
import { filePanelRegistration } from "@/panels/file-panel";
import {
  PaneProvider,
  PaneFocusProvider,
  createPaneFocusContextValue,
  type PaneContextValue,
} from "@/panels/pane-context";
import { RetainedPanel, RetainedPanelActivity } from "@/components/retained-panel";
import { WindowLayoutProvider } from "@/window-layout";
import { RetainedChatContent } from "@/panels/retained-chat-content.web";
import {
  createWorkspaceFileTabTarget,
  type WorkspaceFileOpenRequest,
  type WorkspaceFileTabTarget,
} from "@/workspace/file-open";
import {
  normalizeWorkspaceTabTarget,
  buildDeterministicWorkspaceTabId,
} from "@/workspace-tabs/identity";
import { workspaceRef } from "@/workspace/ref";

const fixture = vi.hoisted(() => ({
  token: vi.fn(),
  uploadToken: vi.fn(),
  readFile: vi.fn(),
  download: vi.fn(),
  connected: true,
  spreadsheetEditing: false,
  writeFile: vi.fn(),
  hosts: [],
  route: { type: "relay", endpoint: "relay.example:443" },
  stream: [] as StreamItem[],
  resolveTarget: vi.fn(),
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  getHostRuntimeStore: () => ({
    getClient: () => null,
    subscribeAll: () => () => {},
    getSnapshot: () => null,
  }),
  useHostRuntimeClient: () => null,
  useHostRuntimeSnapshot: () => ({
    client: {
      get isConnected() {
        return fixture.connected;
      },
      getConnectionState: () => ({ status: fixture.connected ? "connected" : "disconnected" }),
      getConnectionRoute: () => fixture.route,
      subscribeConnectionStatus: () => () => {},
    },
  }),
  useHosts: () => fixture.hosts,
  useHostRuntimeIsConnected: () => fixture.connected,
  useHostRuntimeConnectionStatus: () => (fixture.connected ? "online" : "offline"),
}));
vi.mock("@/stores/session-store", async (importOriginal) => {
  const client = {
    getConnectionRoute: () => fixture.route,
    requestDownloadToken: fixture.token,
    requestUploadDownloadToken: fixture.uploadToken,
    readFile: fixture.readFile,
    writeFile: fixture.writeFile,
  };
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    useSessionStore: Object.assign((selector: (state: unknown) => unknown) => selector(state()), {
      getState: state,
      subscribe: () => () => undefined,
    }),
  };
  function state() {
    return {
      sessions: {
        server: {
          serverInfo: {
            features: {
              uploadDownload: true,
              workspaceSpreadsheetEditing: fixture.spreadsheetEditing,
            },
          },
          client: fixture.connected ? client : null,
          agents: new Map([["agent", { cwd: "/repo" }]]),
          agentDetails: new Map([["agent", { cwd: "/repo" }]]),
          agentStreamTail: new Map([["agent", fixture.stream]]),
          agentStreamHead: new Map(),
        },
      },
    };
  }
});
vi.mock("@/stores/download-store", () => ({
  buildDownloadUrl: vi.fn(),
  resolveDaemonDownloadTarget: fixture.resolveTarget,
  useDownloadStore: (selector: (state: unknown) => unknown) =>
    selector({ startDownload: fixture.download }),
}));
vi.mock("@/attachments/use-attachment-preview-url", () => ({
  // The lightbox reads the preview's status even when it has no source.
  useAttachmentPreviewUrl: () => ({ status: "idle" }),
}));
vi.mock("react-native-safe-area-context", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock("@/stores/session-store-hooks", () => ({ useWorkspaceDirectory: () => "/repo" }));
// Artifact references must stay with their token owner, never the ordinary file reader.
vi.mock("@/file-pane/pane", () => ({
  FilePane: () => {
    throw new Error("Artifact bypassed its authority");
  },
}));
vi.mock("@/hooks/use-app-visible", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useAppActivelyVisible: () => true,
}));
vi.mock("@/components/attachment-pill", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/attachment-pill")>()),
  AttachmentThumbnail: () => null,
}));
vi.mock("@/hooks/use-is-local-daemon", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useIsLocalDaemon: () => false,
}));
vi.mock("@/hooks/use-daemon-config", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDaemonConfig: () => ({ config: null }),
}));
vi.mock("@/workspace/desktop-open-targets", () => ({
  useDesktopOpenTargets: () => ({ targets: [], isAvailable: false }),
  openDesktopTarget: vi.fn(),
}));
vi.mock("@/components/markdown/renderer", () => ({ MarkdownRenderer: () => null }));
vi.mock("./upload-audio-player", () => ({ UploadAudioPlayer: () => null }));
vi.mock("./upload-video", () => ({ UploadVideo: () => null }));
vi.mock("@/features/file-previews/local-video-preview", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/file-previews/local-video-preview")>()),
  LocalVideoViewer: () => null,
  useLocalVideoSource: () => ({ status: "idle" }),
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    withUnistyles: (Component: ElementType) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof darkTheme) => object }) {
        return createElement(Component, { ...props, ...uniProps?.(darkTheme) });
      },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: object | ((theme: typeof darkTheme) => object)) =>
        typeof styles === "function" ? styles(darkTheme) : styles,
    },
  };
});

const fileName = "abeca0f42898d9a9c03a8b5298502ba8b1f9ff637a170fe4bc31cd32785e987f.png";
const sentPdfAttachment: UploadedFileAttachment = {
  type: "uploaded_file",
  id: "sent-pdf",
  path: "/uploads/sent-pdf.pdf",
  fileName: "Sent report with a long readable filename.PDF",
  mimeType: "application/octet-stream",
  size: toByteArray(samplePdf).length,
};
const buckets = projectAgentArtifacts(
  collectLinkedArtifacts(
    [
      {
        kind: "assistant_message",
        id: "reply",
        timestamp: new Date(0),
        text: `![Result](output/${fileName})`,
      },
    ],
    "/repo",
  ),
);
let root: Root;
let container: HTMLDivElement;

beforeEach(async () => {
  clearUploadPreviewCacheForTests();
  vi.clearAllMocks();
  fixture.connected = true;
  fixture.route = { type: "relay", endpoint: "relay.example:443" };
  fixture.stream = [];
  fixture.resolveTarget.mockReturnValue({ baseUrl: "http://127.0.0.1:9", authHeader: null });
  fixture.token.mockResolvedValue({
    token: "authorized-token",
    fileName,
    mimeType: "image/png",
    error: null,
  });
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#1d4ed8";
  context.fillRect(0, 0, 640, 360);
  context.fillStyle = "white";
  context.font = "40px sans-serif";
  context.fillText("Artifact preview", 160, 190);
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((value) => resolve(value!)));
  fixture.readFile.mockResolvedValue({
    bytes: new Uint8Array(await blob.arrayBuffer()),
    mime: "image/png",
  });
  await i18n.changeLanguage("en");
  document.body.style.margin = "0";
  document.body.style.background = artifactTheme.colors.surface1;
  container = document.createElement("div");
  document.body.append(container);
  root = createRegistriesRoot(container);
});

afterEach(() => {
  fixture.spreadsheetEditing = false;
  vi.restoreAllMocks();
  flushSync(() => root.unmount());
  container.remove();
  clearUploadPreviewCacheForTests();
});

test("created XLSX artifacts reach the same editable workspace pane and revision-checked writer", async () => {
  await page.viewport(1200, 800);
  fixture.spreadsheetEditing = true;
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.aoa_to_sheet([["Budget", 100]]), "Budget");
  const bytes = new Uint8Array(write(book, { type: "array", bookType: "xlsx" }));
  fixture.readFile.mockResolvedValue({
    bytes,
    size: bytes.length,
    mime: "application/octet-stream",
    revision: "artifact-v1",
    modifiedAt: "now",
    kind: "binary",
    path: "output/budget.xlsx",
  });
  fixture.writeFile.mockResolvedValue({
    status: "written",
    size: bytes.length,
    revision: "artifact-v2",
    modifiedAt: "later",
  });
  fixture.stream = [
    {
      kind: "assistant_message",
      id: "budget-reply",
      timestamp: new Date(0),
      text: "[Budget](output/budget.xlsx)",
    },
  ];
  flushSync(() => root.render(<ArtifactTabs />));
  await page.getByRole("button", { name: "Open artifacts", exact: true }).click();
  await page
    .getByRole("button", { name: "Open Created by agent budget.xlsx", exact: true })
    .click();
  await page.getByRole("button", { name: "B1: 100", exact: true }).click();
  await page.getByRole("textbox", { name: "Cell B1 value or formula", exact: true }).fill("250");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect.element(page.getByText("Editable", { exact: true })).toBeVisible();
  expect(fixture.writeFile).toHaveBeenCalledWith(
    expect.objectContaining({
      cwd: "/repo",
      path: "output/budget.xlsx",
      expectedRevision: "artifact-v1",
      contentEncoding: "xlsx-base64",
    }),
  );
});

function renderList() {
  flushSync(() => root.render(<AgentArtifactsList serverId="server" buckets={buckets} />));
}

const noop = () => {};
const paneFocus = createPaneFocusContextValue({ isWorkspaceFocused: true, isPaneFocused: true });
const FilePanel = filePanelRegistration.component;
const tabPaneStyle = {
  height: "100vh",
  display: "flex",
  flexDirection: "column",
  background: artifactTheme.colors.surface0,
} as const;
const visibleConversationStyle = { display: "flex" } as const;
const hiddenConversationStyle = { display: "none" } as const;
const tabNavigation = {
  target: null as WorkspaceFileTabTarget | null,
  select: (_active: boolean) => {},
  close: () => {},
};
// Navigation is injected by the workspace. Exercise its real file target,
// persistence normalizer, file registration, retained lifecycle and artifact owner.
function ArtifactTabs({
  sentAttachment,
  freezeConversation = true,
}: {
  sentAttachment?: UploadedFileAttachment;
  freezeConversation?: boolean;
} = {}) {
  const [target, setTarget] = useState<WorkspaceFileTabTarget | null>(null);
  const [active, setActive] = useState(false);
  tabNavigation.target = target;
  tabNavigation.select = setActive;
  tabNavigation.close = () => {
    setTarget(null);
    setActive(false);
  };
  const openFile = useCallback((request: WorkspaceFileOpenRequest) => {
    expect(request.disposition).toBe("main");
    const restored = normalizeWorkspaceTabTarget(
      JSON.parse(JSON.stringify(createWorkspaceFileTabTarget(request.location))),
    );
    if (restored?.kind !== "file") throw new Error("File target did not restore");
    setTarget(restored);
    setActive(true);
  }, []);
  const context = useMemo<PaneContextValue>(
    () => ({
      workspace: workspaceRef("server", "workspace"),
      host: "main",
      tabId: target ? buildDeterministicWorkspaceTabId(target) : "agent",
      target: target ?? { kind: "agent", agentId: "agent" },
      openTab: noop,
      openPreferredTarget: noop,
      closeCurrentTab: noop,
      retargetCurrentTab: noop,
      setCurrentTabState: noop,
      openFileInWorkspace: noop,
      openImportSheet: noop,
    }),
    [target],
  );
  const conversation = (
    <div style={active ? hiddenConversationStyle : visibleConversationStyle}>
      {sentAttachment ? (
        <SentFileAttachment
          serverId="server"
          attachment={sentAttachment}
          onOpenWorkspaceFile={openFile}
        />
      ) : (
        <AgentArtifactsPill serverId="server" agentId="agent" onOpenWorkspaceFile={openFile} />
      )}
    </div>
  );
  return (
    <WindowLayoutProvider>
      <div style={tabPaneStyle}>
        {freezeConversation ? (
          <RetainedPanelActivity active={!active}>
            <RetainedChatContent>{conversation}</RetainedChatContent>
          </RetainedPanelActivity>
        ) : (
          conversation
        )}
        {target ? (
          <PaneProvider value={context}>
            <PaneFocusProvider value={paneFocus}>
              <RetainedPanel active={active}>
                <FilePanel />
              </RetainedPanel>
            </PaneFocusProvider>
          </PaneProvider>
        ) : null}
      </div>
    </WindowLayoutProvider>
  );
}

for (const width of [1200, 390]) {
  test(`a created budget opens from Artifacts and downloads to this device over relay at ${width}px`, async () => {
    await page.viewport(width, 800);
    const book = utils.book_new();
    utils.book_append_sheet(
      book,
      utils.aoa_to_sheet([
        ["Category", "Budget"],
        ["Rent", 1200],
        ["Food", 450],
      ]),
      "Budget",
    );
    const bytes = new Uint8Array(write(book, { type: "array", bookType: "xlsx" }));
    fixture.token.mockResolvedValue({
      token: "authorized",
      fileName: "budget.xlsx",
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      error: null,
    });
    fixture.readFile.mockResolvedValue({
      bytes,
      size: bytes.length,
      mime: "application/octet-stream",
    });
    fixture.stream = [
      {
        kind: "assistant_message",
        id: "budget-reply",
        timestamp: new Date(0),
        text: "[Budget](output/budget.xlsx)",
      },
    ];
    flushSync(() => root.render(<ArtifactTabs />));
    await page.getByRole("button", { name: "Open artifacts", exact: true }).click();
    await page
      .getByRole("button", { name: "Open Created by agent budget.xlsx", exact: true })
      .click();
    await expect.element(page.getByRole("button", { name: "B2: 1200", exact: true })).toBeVisible();
    expect(fixture.token).toHaveBeenCalledWith("/repo", "output/budget.xlsx");
    expect(fixture.readFile).toHaveBeenCalledWith(
      "/repo",
      "output/budget.xlsx",
      undefined,
      8 * 1024 * 1024,
    );
    expect(fixture.resolveTarget).not.toHaveBeenCalled();
    let downloaded!: Promise<ArrayBuffer>;
    let filename = "";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
      function (this: HTMLAnchorElement) {
        filename = this.download;
        downloaded = fetch(this.href).then((response) => response.arrayBuffer());
      },
    );
    await page.getByRole("button", { name: "Download budget.xlsx", exact: true }).click();
    expect(filename).toBe("budget.xlsx");
    expect(Array.from(new Uint8Array(await downloaded))).toEqual(Array.from(bytes));
    expect(fixture.download).not.toHaveBeenCalled();
    expect(fixture.token).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-testid="agent-artifact-upload-download"]')).toBeNull();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    expect(tabNavigation.target?.artifact?.fileName).toBe("budget.xlsx");
    expect(document.querySelector('[role="tablist"][aria-label="Workspace tabs"]')).toBeNull();
    expect(document.querySelector('[data-testid="agent-artifact-upload-sheet"]')).toBeNull();
    expect(document.querySelector('[data-testid="agent-artifacts"]')).toBeNull();
    const grid = document
      .querySelector('[data-testid="agent-artifact-upload-viewer"]')!
      .getBoundingClientRect();
    expect(grid.width).toBeGreaterThan(width - 4);
    expect(grid.height).toBeGreaterThan(720);
    await page.screenshot({
      path: `../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/upload-viewer/artifact-picker-dismissal-20261009/spreadsheet-preview/artifact-tab-${width}.png`,
    });
    flushSync(() => tabNavigation.close());
    await page.getByRole("button", { name: "Open artifacts", exact: true }).click();
    await expect
      .element(page.getByRole("button", { name: "Open Created by agent budget.xlsx", exact: true }))
      .toBeVisible();
  });
}

test("an uploaded XLSX uses a full tab with upload authorization and clears its cells after refusal", async () => {
  await page.viewport(1200, 800);
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.aoa_to_sheet([["Shared budget", 75]]), "Budget");
  utils.book_append_sheet(book, utils.aoa_to_sheet([["Savings", 25]]), "Savings");
  const bytes = new Uint8Array(write(book, { type: "array", bookType: "xlsx" }));
  fixture.uploadToken.mockResolvedValue({ token: "upload-authorized", error: null });
  fixture.readFile.mockResolvedValue({ bytes, size: bytes.length });
  fixture.stream = [
    createUserMessage({
      id: "uploaded-sheet",
      text: "",
      timestamp: new Date(0),
      attachments: [
        {
          type: "uploaded_file",
          id: "budget-upload",
          path: "/uploads/budget.xlsx",
          fileName: "shared-budget.xlsx",
          mimeType: "application/octet-stream",
          size: bytes.length,
        },
      ],
    }),
  ];
  flushSync(() => root.render(<ArtifactTabs />));
  await page.getByRole("button", { name: "Open artifacts", exact: true }).click();
  await page.getByRole("button", { name: "Open Files shared-budget.xlsx", exact: true }).click();
  await expect.element(page.getByRole("button", { name: "B1: 75", exact: true })).toBeVisible();
  expect(fixture.uploadToken).toHaveBeenCalledWith("/uploads/budget.xlsx");
  expect(fixture.token).not.toHaveBeenCalled();
  expect(document.querySelector('[data-testid="agent-artifact-upload-sheet"]')).toBeNull();
  await page.getByRole("tab", { name: "Savings", exact: true }).click();
  await expect.element(page.getByRole("button", { name: "B1: 25", exact: true })).toBeVisible();
  flushSync(() => tabNavigation.select(false));
  flushSync(() => tabNavigation.select(true));
  await expect.element(page.getByRole("button", { name: "B1: 25", exact: true })).toBeVisible();
  await expect.poll(() => fixture.readFile.mock.calls.length).toBe(2);
  flushSync(() => tabNavigation.select(false));
  fixture.uploadToken.mockResolvedValue({ error: "Upload not found", token: null });
  flushSync(() => tabNavigation.select(true));
  await expect
    .element(page.getByText("This artifact is no longer available.", { exact: true }))
    .toBeVisible();
  expect(document.querySelector('[data-testid="spreadsheet-preview"]')).toBeNull();
  expect(fixture.readFile).toHaveBeenCalledTimes(2);
  expect(fixture.uploadToken).toHaveBeenCalledTimes(3);
  expect(fixture.token).not.toHaveBeenCalled();
});

test("a sent PDF opens in the existing compact sheet without tab navigation", async () => {
  await page.viewport(390, 800);
  const bytes = toByteArray(samplePdf);
  fixture.uploadToken.mockResolvedValue({ token: "authorized-upload", error: null });
  fixture.readFile.mockResolvedValue({ bytes, size: bytes.length, mime: "application/pdf" });
  flushSync(() =>
    root.render(<SentFileAttachment serverId="server" attachment={sentPdfAttachment} />),
  );
  await page
    .getByRole("button", { name: `Open ${sentPdfAttachment.fileName}`, exact: true })
    .click();
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({ page: "1", canvasHasInk: true, overflow: false });
  expect(fixture.token).not.toHaveBeenCalled();
  const pdf = page.frameLocator(page.getByTestId("file-pdf-preview"));
  await pdf.getByRole("button", { name: "Options", exact: true }).click();
  await pdf.getByRole("menuitem", { name: "Download", exact: true }).click();
  expect(fixture.download).toHaveBeenCalledWith(
    expect.objectContaining({ serverId: "server", path: sentPdfAttachment.path }),
  );
  await page.screenshot({
    path: "../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/upload-viewer/artifact-picker-dismissal-20261009/sent-pdf/sent-pdf-sheet-390.png",
  });
  await page.getByRole("button", { name: "Close", exact: true }).click();
  // The sheet animates out before it unmounts the reader.
  await expect.poll(() => document.querySelector("iframe")).toBeNull();
});

for (const width of [1200, 390]) {
  test(`sent PDF attachments open directly in a reader tab at ${width}px`, async () => {
    await page.viewport(width, 800);
    const bytes = toByteArray(samplePdf);
    const attachment = sentPdfAttachment;
    fixture.uploadToken.mockResolvedValue({ token: "authorized-upload", error: null });
    fixture.readFile.mockResolvedValue({ bytes, size: bytes.length, mime: "application/pdf" });
    flushSync(() => root.render(<ArtifactTabs sentAttachment={attachment} />));
    expect(fixture.uploadToken).not.toHaveBeenCalled();
    expect(fixture.readFile).not.toHaveBeenCalled();
    await page.getByRole("button", { name: `Open ${attachment.fileName}`, exact: true }).click();
    await expect
      .poll(() => commands.pdfFrameState())
      .toMatchObject({
        page: "1",
        canvasHasInk: true,
        text: expect.stringContaining("First PDF page"),
        overflow: false,
      });
    expect(tabNavigation.target?.artifact?.authority).toBe("upload");
    expect(fixture.uploadToken).toHaveBeenCalledWith(attachment.path);
    expect(fixture.token).not.toHaveBeenCalled();
    expect(fixture.readFile).toHaveBeenCalledWith(
      "/",
      attachment.path,
      undefined,
      50 * 1024 * 1024,
    );
    const frame = page.frameLocator(page.getByTestId("file-pdf-preview"));
    await frame.getByRole("button", { name: "Next page" }).click();
    await expect
      .poll(() => commands.pdfFrameState())
      .toMatchObject({ page: "2", canvasHasInk: true });
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/upload-viewer/artifact-picker-dismissal-20261009/sent-pdf/sent-pdf-${width}.png`,
    });
    flushSync(() => tabNavigation.select(false));
    fixture.uploadToken.mockResolvedValue({ token: null, error: "Access revoked" });
    flushSync(() => tabNavigation.select(true));
    await expect.element(page.getByText("Access revoked", { exact: true })).toBeVisible();
    expect(document.querySelector("iframe")).toBeNull();
    expect(fixture.readFile).toHaveBeenCalledTimes(1);
  });

  test(`PDF artifacts open directly in a full reader tab at ${width}px`, async () => {
    await page.viewport(width, 800);
    const bytes = toByteArray(samplePdf);
    const uploaded = width === 390;
    fixture.uploadToken.mockResolvedValue({ token: "pdf-upload", error: null });
    fixture.readFile.mockImplementation(async () => ({
      bytes: new Uint8Array(bytes),
      size: bytes.length,
      mime: "application/pdf",
    }));
    fixture.stream = uploaded
      ? [
          createUserMessage({
            id: "pdf-upload",
            text: "",
            timestamp: new Date(0),
            attachments: [
              {
                type: "uploaded_file",
                id: "pdf",
                path: "/uploads/report.pdf",
                fileName: "report.pdf",
                mimeType: "application/octet-stream",
                size: bytes.length,
              },
            ],
          }),
        ]
      : [
          {
            kind: "assistant_message",
            id: "pdf",
            timestamp: new Date(0),
            text: "[Report](output/report.PDF)",
          },
        ];
    flushSync(() => root.render(<ArtifactTabs />));
    await page.getByRole("button", { name: "Open artifacts", exact: true }).click();
    await page
      .getByRole("button", {
        name: uploaded ? "Open Files report.pdf" : "Open Created by agent report.PDF",
        exact: true,
      })
      .click();
    await expect
      .poll(() => commands.pdfFrameState())
      .toMatchObject({
        page: "1",
        canvasHasInk: true,
        text: expect.stringContaining("First PDF page"),
        overflow: false,
      });
    expect(document.querySelector('[data-testid="agent-artifact-upload-sheet"]')).toBeNull();
    const frame = page.frameLocator(page.getByTestId("file-pdf-preview"));
    // The artifacts sheet is still sliding away on a phone and would take a tap meant for the reader.
    await expect
      .poll(() => {
        const box = page.getByTestId("file-pdf-preview").element().getBoundingClientRect();
        return document.elementFromPoint(box.x + box.width / 2, box.y + 15)?.tagName;
      })
      .toBe("IFRAME");
    await frame.getByRole("button", { name: "Next page" }).click();
    // Zoom once the reader has arrived; zooming mid-scroll keeps whichever page is on screen.
    await expect.poll(() => commands.pdfFrameState()).toMatchObject({ page: "2" });
    await frame.getByRole("button", { name: "Zoom in" }).click();
    await expect
      .poll(() => commands.pdfFrameState())
      .toMatchObject({ page: "2", fitSelected: "false" });
    const zoom = (await commands.pdfFrameState()).zoom;
    const iframe = page.getByTestId("file-pdf-preview").element();
    flushSync(() => tabNavigation.select(false));
    flushSync(() => tabNavigation.select(true));
    await expect.poll(() => fixture.readFile.mock.calls.length).toBe(2);
    await expect.poll(() => commands.pdfFrameState()).toMatchObject({ page: "2", zoom });
    expect(page.getByTestId("file-pdf-preview").element()).toBe(iframe);
    expect(iframe.getBoundingClientRect().height).toBeGreaterThan(700);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    expect(fixture.readFile).toHaveBeenLastCalledWith(
      uploaded ? "/" : "/repo",
      uploaded ? "/uploads/report.pdf" : "output/report.PDF",
      undefined,
      50 * 1024 * 1024,
    );
    if (uploaded) expect(fixture.token).not.toHaveBeenCalled();
    else expect(fixture.uploadToken).not.toHaveBeenCalled();
    await page.screenshot({
      path: `../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/upload-viewer/artifact-picker-dismissal-20261009/artifact-tabs/pdf-${width}.png`,
    });
    flushSync(() => tabNavigation.select(false));
    (uploaded ? fixture.uploadToken : fixture.token).mockResolvedValue({
      error: "Access revoked",
      token: null,
    });
    flushSync(() => tabNavigation.select(true));
    await expect.element(page.getByText("Access revoked", { exact: true })).toBeVisible();
    expect(document.querySelector("iframe")).toBeNull();
    expect(fixture.readFile).toHaveBeenCalledTimes(2);
  });

  test(`images open in the artifact viewer before opening in a tab at ${width}px`, async () => {
    await page.viewport(width, 800);
    fixture.stream = [
      {
        kind: "assistant_message",
        id: "image",
        timestamp: new Date(0),
        text: `![Result](output/${fileName})`,
      },
    ];
    flushSync(() => root.render(<ArtifactTabs />));
    await page.getByRole("button", { name: "Open artifacts", exact: true }).click();
    await page
      .getByRole("button", { name: `Open Created by agent ${fileName}`, exact: true })
      .click();
    await expect.element(page.getByTestId("agent-artifact-upload-sheet")).toBeVisible();
    expect(tabNavigation.target).toBeNull();
    await page.getByRole("button", { name: "Open in tab", exact: true }).click();
    await expect.element(page.getByTestId("agent-artifacts-sheet")).not.toBeInTheDocument();
    await expect
      .poll(() => {
        const image = document.querySelector<HTMLImageElement>(
          '[data-testid="agent-artifact-upload-image-image"] img',
        );
        return image?.complete && image.naturalWidth === 640;
      })
      .toBe(true);
    expect(tabNavigation.target?.artifact?.authority).toBe("workspace");
    expect(document.querySelector('[data-testid="agent-artifact-upload-sheet"]')).toBeNull();
    expect(
      page.getByTestId("agent-artifact-upload-image").element().getBoundingClientRect().height,
    ).toBeGreaterThan(700);
    await expect.element(page.getByTestId("agent-artifact-upload-download")).toBeVisible();
    await page.screenshot({
      path: `../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/upload-viewer/artifact-picker-dismissal-20261009/artifact-tabs/image-${width}.png`,
    });
  });
}

for (const width of [1200, 390]) {
  test(`opening an image tab removes the picker before the retained chat freezes at ${width}px`, async () => {
    await page.viewport(width, 800);
    fixture.stream = [
      {
        kind: "assistant_message",
        id: "freeze-image",
        timestamp: new Date(0),
        text: `![Result](output/${fileName})`,
      },
    ];
    flushSync(() => root.render(<ArtifactTabs freezeConversation />));
    await page.getByRole("button", { name: "Open artifacts", exact: true }).click();
    await page
      .getByRole("button", { name: `Open Created by agent ${fileName}`, exact: true })
      .click();
    await page.getByRole("button", { name: "Open in tab", exact: true }).click();
    await expect.element(page.getByTestId("agent-artifacts-sheet")).not.toBeInTheDocument();
    await expect.element(page.getByTestId("agent-artifact-upload-sheet")).not.toBeInTheDocument();
    await expect.element(page.getByTestId("agent-artifact-upload-download")).toBeVisible();
    // A real pointer action must reach the tab through the former picker backdrop.
    await page.getByRole("button", { name: `Download ${fileName}`, exact: true }).click();
    expect(fixture.download).toHaveBeenCalledTimes(1);
    await page.screenshot({
      path: `../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/upload-viewer/artifact-picker-dismissal-20261009/image-tab-${width}.png`,
    });
    flushSync(() => tabNavigation.select(false));
    await page.getByRole("button", { name: "Open artifacts", exact: true }).click();
    await expect.element(page.getByTestId("agent-artifacts-sheet")).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect.element(page.getByTestId("agent-artifacts-sheet")).not.toBeInTheDocument();
  });
}

test("a screenshot opens in the lightbox, then a tab resolved from its saved conversation identity", async () => {
  await page.viewport(390, 800);
  const read = await fixture.readFile();
  const data = btoa(String.fromCharCode(...read.bytes));
  fixture.stream = [
    createUserMessage({
      id: "screenshot-message",
      text: "",
      timestamp: new Date(0),
      inlineImages: [{ id: "shot", mimeType: "image/png", data }],
    }),
  ];
  fixture.readFile.mockClear();
  flushSync(() => root.render(<ArtifactTabs />));
  await page.getByRole("button", { name: "Open artifacts", exact: true }).click();
  await page.getByRole("button", { name: "Open Screenshots Screenshot", exact: true }).click();
  await expect.element(page.getByTestId("attachment-lightbox")).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Open in tab", exact: true }))
    .toBeVisible();
  await page.getByRole("button", { name: "Open in tab", exact: true }).click();
  await expect.element(page.getByTestId("agent-artifacts-sheet")).not.toBeInTheDocument();
  await expect
    .poll(() => {
      const image = document.querySelector<HTMLImageElement>(
        '[data-testid="agent-artifact-screenshot-tab-image"] img',
      );
      return image?.complete && image.naturalWidth === 640;
    })
    .toBe(true);
  expect(JSON.stringify(tabNavigation.target)).not.toContain(data);
  expect(tabNavigation.target?.artifact?.authority).toBe("screenshot");
  expect(fixture.token).not.toHaveBeenCalled();
  expect(fixture.readFile).not.toHaveBeenCalled();
  expect(document.querySelector('[data-testid="attachment-lightbox"]')).toBeNull();
  await page.screenshot({
    path: "../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/upload-viewer/artifact-picker-dismissal-20261009/artifact-tabs/screenshot-390.png",
  });
});

for (const width of [1200, 390]) {
  test(`paired LAN artifacts show thumbnails and open from the Artifacts panel at ${width}px`, async () => {
    await page.viewport(width, 800);
    // A paired owner listener supports the encrypted session, not HTTP file downloads.
    fixture.route = { type: "directTcp", endpoint: "192.168.1.5:6768" };
    fixture.stream = [
      {
        kind: "assistant_message",
        id: "remote-images",
        timestamp: new Date(0),
        text: [
          "compact-selected-long-name.png",
          "desktop-Control-preview.png",
          "opens-a-real-binary-PDF.png",
          fileName,
        ]
          .map((name) => `![Result](output/${name})`)
          .join("\n"),
      },
    ];
    flushSync(() => root.render(<AgentArtifactsPill serverId="server" agentId="agent" />));
    await page.getByRole("button", { name: "Open artifacts", exact: true }).click();
    await expect.element(page.getByText("Artifacts", { exact: true }).last()).toBeVisible();
    await expect
      .poll(() => {
        const images = Array.from(
          document.querySelectorAll<HTMLImageElement>(
            '[data-testid="agent-artifacts-generated"] img',
          ),
        );
        return (
          images.length === 4 &&
          images.every((image) => image.complete && image.naturalWidth === 640)
        );
      })
      .toBe(true);
    expect(fixture.resolveTarget).not.toHaveBeenCalled();
    expect(fixture.token).toHaveBeenCalledTimes(4);
    expect(fixture.readFile).toHaveBeenCalledTimes(4);
    await page.screenshot({
      path: `../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/upload-viewer/artifact-picker-dismissal-20261009/remote-artifacts/panel-${width}.png`,
    });
    await page.getByRole("button", { name: `Open Created by agent ${fileName}` }).click();
    await expect
      .poll(() => {
        const image = document.querySelector<HTMLImageElement>(
          '[data-testid="agent-artifact-upload-image-image"] img',
        );
        return image?.complete && image.naturalWidth === 640;
      })
      .toBe(true);
    expect(fixture.readFile).toHaveBeenCalledTimes(4);
    await page.screenshot({
      path: `../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/upload-viewer/artifact-picker-dismissal-20261009/remote-artifacts/viewer-${width}.png`,
    });
  });
}

for (const width of [1200, 390]) {
  test(`a Windows chat image appears in artifacts and opens at ${width}px`, async () => {
    await page.viewport(width, 800);
    const imagePath = `C:\\repo\\output\\${fileName}`;
    const collected = projectAgentArtifacts(
      collectLinkedArtifacts(
        [
          {
            kind: "assistant_message",
            id: "windows-image-reply",
            timestamp: new Date(0),
            text: `Here's the copyable PNG:\n\n![Agent performance](${imagePath})`,
          },
        ],
        "C:\\repo",
      ),
    );
    flushSync(() => root.render(<AgentArtifactsList serverId="server" buckets={collected} />));
    const tile = page.getByRole("button", { name: `Open Created by agent ${fileName}` });
    await expect.element(tile).toBeVisible();
    await expect
      .poll(() => {
        const image = tile.element().querySelector("img");
        return image?.complete && image.naturalWidth === 640;
      })
      .toBe(true);
    await page.screenshot({
      path: `../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/upload-viewer/artifact-picker-dismissal-20261009/chat-image-artifacts/list-${width}.png`,
    });
    await tile.click();
    await expect
      .poll(() => {
        const image = document.querySelector<HTMLImageElement>(
          '[data-testid="agent-artifact-upload-image-image"] img',
        );
        return image?.complete && image.naturalWidth === 640;
      })
      .toBe(true);
    expect(fixture.token).toHaveBeenCalledWith("C:\\repo", `output/${fileName}`);
    expect(fixture.readFile).toHaveBeenCalledWith(
      "C:\\repo",
      `output/${fileName}`,
      undefined,
      20 * 1024 * 1024,
    );
    expect(fixture.token).toHaveBeenCalledTimes(1);
    await page.getByTestId("agent-artifact-upload-download").click();
    expect(fixture.download).toHaveBeenCalledWith(
      expect.objectContaining({
        serverId: "server",
        scopeId: "C:\\repo",
        path: `output/${fileName}`,
        fileName,
      }),
    );
    await page.screenshot({
      path: `../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/upload-viewer/artifact-picker-dismissal-20261009/chat-image-artifacts/viewer-${width}.png`,
    });
  });
}

for (const width of [1200, 390]) {
  test(`opening an image artifact displays its decoded bytes at ${width}px`, async () => {
    await page.viewport(width, 800);
    renderList();
    await page.getByRole("button", { name: `Open Created by agent ${fileName}` }).click();
    await expect
      .poll(() => {
        const image = document.querySelector<HTMLImageElement>(
          '[data-testid="agent-artifact-upload-image-image"] img',
        );
        return (
          image?.complete &&
          image.naturalWidth === 640 &&
          image.getBoundingClientRect().height > 100
        );
      })
      .toBe(true);
    expect(fixture.readFile).toHaveBeenCalledWith(
      "/repo",
      `output/${fileName}`,
      undefined,
      20 * 1024 * 1024,
    );
    expect(fixture.token).toHaveBeenCalledTimes(1);
    await expect.element(page.getByTestId("agent-artifact-upload-download")).toBeVisible();
    await page.getByTestId("agent-artifact-upload-image-canvas").hover();
    const imageArea = page.getByTestId("agent-artifact-upload-image").element();
    const download = page.getByTestId("agent-artifact-upload-download").element();
    expect(imageArea.getBoundingClientRect().height).toBeGreaterThan(300);
    // Download lives in the sheet header, so it stays reachable without scrolling the preview.
    expect(download.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      imageArea.getBoundingClientRect().top,
    );
    await page.getByRole("button", { name: i18n.t("message.diagram.zoomIn"), exact: true }).click();
    const canvas = document.querySelector('[data-testid="agent-artifact-upload-image-canvas"]')!;
    expect((canvas.firstElementChild as HTMLElement).style.transform).toContain("scale(1.25)");
    await page
      .getByRole("button", { name: i18n.t("message.diagram.resetZoom"), exact: true })
      .click();
    expect((canvas.firstElementChild as HTMLElement).style.transform).toContain("scale(1)");
    await page.getByTestId("agent-artifact-upload-download").click();
    expect(fixture.download).toHaveBeenCalledWith(
      expect.objectContaining({
        serverId: "server",
        scopeId: "/repo",
        fileName,
        path: `output/${fileName}`,
      }),
    );
    await page.screenshot({
      path: `../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/upload-viewer/artifact-picker-dismissal-20261009/artifact-preview/image-${width}.png`,
    });
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect.element(page.getByTestId("agent-artifact-upload-viewer")).not.toBeInTheDocument();
  });
}

test("an undecodable image shows recovery and keeps Download available", async () => {
  await page.viewport(390, 800);
  fixture.readFile.mockResolvedValue({ bytes: new Uint8Array([1, 2, 3]), mime: "image/png" });
  renderList();
  await page.getByRole("button", { name: `Open Created by agent ${fileName}` }).click();
  await expect
    .element(page.getByText("Could not display this image. Download it to open it."))
    .toBeVisible();
  await expect.element(page.getByTestId("agent-artifact-upload-download")).toBeVisible();
  await page.screenshot({
    path: "../../../../../../../output/android-desktop-preview-20261011/preview-relay-qualification46/browser-fixture-captures/upload-viewer/artifact-picker-dismissal-20261009/artifact-preview/image-error-390.png",
  });
});

test("a host refusal is visible and never reads the file bytes", async () => {
  fixture.token.mockResolvedValue({ token: null, error: "Permission denied" });
  renderList();
  await page.getByRole("button", { name: `Open Created by agent ${fileName}` }).click();
  await expect.element(page.getByText("Permission denied", { exact: true })).toBeVisible();
  expect(fixture.readFile).not.toHaveBeenCalled();
});

test("an offline host explains the missing preview", async () => {
  fixture.connected = false;
  renderList();
  await page.getByRole("button", { name: `Open Created by agent ${fileName}` }).click();
  await expect.element(page.getByText("Connect to the host to preview this file.")).toBeVisible();
  await expect.element(page.getByTestId("agent-artifact-upload-download")).toBeDisabled();
  expect(fixture.token).not.toHaveBeenCalled();
  expect(fixture.readFile).not.toHaveBeenCalled();
});
