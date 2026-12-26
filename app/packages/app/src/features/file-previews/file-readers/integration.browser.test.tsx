import { createElement, type ElementType } from "react";
import { cleanup } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, commands, userEvent } from "vitest/browser";
import { strToU8, zipSync } from "fflate";
import { utils, write } from "xlsx";
import { FilePane } from "@/file-pane/pane";
import { RetainedPanel } from "@/components/retained-panel";
import { AgentArtifactUploadContent } from "@/features/agent-session/agent-artifacts/upload-viewer";
import { clearUploadPreviewCacheForTests } from "@/features/agent-session/agent-artifacts/preview-cache";
import { SentFileAttachment } from "@/features/agent-session/agent-artifacts";
import {
  PaneProvider,
  PaneFocusProvider,
  createPaneFocusContextValue,
  type PaneContextValue,
} from "@/panels/pane-context";
import { i18n } from "@/i18n/i18next";
import type { Theme } from "@/styles/theme";
import { workspaceRef } from "@/workspace/ref";
import exampleManifest from "../../../../../../../examples/file-readers/manifest.json";
import gzipFixture from "./fixtures/gzip-fixture.json";

const fixture = vi.hoisted(() => ({
  filePanelAssociations: {},
  dark: false,
  enlarged: false,
  read: vi.fn(),
  token: vi.fn(),
  uploadToken: vi.fn(),
  download: vi.fn(),
  connected: true,
}));
const client = vi.hoisted(() => ({
  readFile: fixture.read,
  // The source view reads through the revision-aware call; the same bytes answer it.
  readFileConditional: async (cwd: string, path: string) => ({
    status: "modified" as const,
    ...(await fixture.read(cwd, path)),
  }),
  requestDownloadToken: fixture.token,
  requestUploadDownloadToken: fixture.uploadToken,
  getConnectionRoute: () => ({ type: "relay", endpoint: "relay.example:443" }),
  subscribeFile: async (target: { cwd: string; path: string }) => {
    const isRtf = target.path.endsWith(".rtf");
    return {
      initial: {
        ...target,
        status: "ready",
        kind: isRtf ? "text" : "binary",
        mimeType: isRtf ? "text/rtf" : "application/octet-stream",
        size: 0,
        modifiedAt: "2026-10-08T00:00:00Z",
      },
      unsubscribe: async () => undefined,
    };
  },
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/stores/session-store")>()),
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        test: {
          client,
          workspaces: new Map([["workspace", { workspaceDirectory: "/project" }]]),
          serverInfo: { features: { uploadDownload: true, workspaceFileEditing: true } },
        },
      },
    }),
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeSnapshot: () => null,
  useHosts: () => [],
  useHostRuntimeIsConnected: () => fixture.connected,
  useHostRuntimeClient: () => client,
  useHostRuntimeConnectionStatus: () => (fixture.connected ? "online" : "offline"),
  getHostRuntimeStore: () => ({ getSnapshot: () => null }),
}));
vi.mock("@/hooks/use-app-visible", () => ({
  useAppVisible: () => true,
  useAppActivelyVisible: () => true,
}));
vi.mock("@/hooks/use-is-local-daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-is-local-daemon")>()),
  useIsLocalDaemon: () => false,
}));
vi.mock("@/workspace/desktop-open-targets", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/workspace/desktop-open-targets")>()),
  useDesktopOpenTargets: () => ({ targets: [], isAvailable: false }),
  openDesktopTarget: vi.fn(),
}));
vi.mock("@/hooks/use-file-download", () => ({ useFileDownload: () => fixture.download }));
vi.mock("@/stores/download-store", () => ({
  useDownloadStore: (select: (state: unknown) => unknown) =>
    select({ startDownload: fixture.download }),
  buildDownloadUrl: vi.fn(),
  resolveDaemonDownloadTarget: vi.fn(),
}));
vi.mock("@/hooks/use-settings", () => ({
  useAppSettings: () => ({
    settings: { vimKeybindings: false, filePanelAssociations: fixture.filePanelAssociations },
  }),
}));
vi.mock("@/attachments/use-attachment-preview-url", () => ({
  useAttachmentPreviewUrl: () => null,
}));
vi.mock("@/plugins/registry", () => ({
  pluginRegistry: { getSnapshot: () => [], subscribe: () => () => undefined },
  useInstalledPlugins: () => [],
}));
vi.mock("@/features/file-previews/local-video-preview", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/file-previews/local-video-preview")>()),
  isVideoFilePath: () => false,
  isImageFilePath: () => false,
  LocalVideoViewer: () => null,
  useLocalVideoSource: () => ({ status: "blocked" }),
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("@/features/agent-session/agent-artifacts/upload-audio-player", () => ({
  UploadAudioPlayer: () => null,
}));
vi.mock("@/features/agent-session/agent-artifacts/upload-video", () => ({
  UploadVideo: () => null,
}));
vi.mock("expo-file-system", () => ({ File: vi.fn(), Directory: vi.fn(), Paths: {} }));
vi.mock("expo-file-system/legacy", () => ({}));
vi.mock("expo-sharing", () => ({ isAvailableAsync: vi.fn(), shareAsync: vi.fn() }));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  const theme = (): Theme => {
    const current = fixture.dark ? darkTheme : lightTheme;
    return fixture.enlarged
      ? { ...current, fontSize: { ...current.fontSize, base: 24, sm: 20, content: 24, lg: 28 } }
      : current;
  };
  return {
    useUnistyles: () => ({ theme: theme(), rt: { breakpoint: "lg" } }),
    UnistylesRuntime: { themeName: "light", getTheme: theme },
    withUnistyles: (Component: ElementType, mappings?: (value: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: Theme) => object }) {
        return createElement(Component, {
          ...mappings?.(theme()),
          ...props,
          ...uniProps?.(theme()),
        });
      },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (input: object | ((value: Theme) => object)) => {
        if (typeof input !== "function") return input;
        const result = {};
        for (const key of Object.keys(input(theme())))
          Object.defineProperty(result, key, {
            enumerable: true,
            get: () => (input(theme()) as Record<string, unknown>)[key],
          });
        return result;
      },
    },
  };
});

const zip = (files: Record<string, string>) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([name, value]) => [name, strToU8(value)])));
const docx = () =>
  zip({
    "word/document.xml":
      '<w:document xmlns:w="word"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Project proposal</w:t></w:r></w:p><w:p><w:r><w:t>A readable document delivered through the existing authorized connection.</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Milestone</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Ready for review</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>',
  });
function slides() {
  const slide = (text: string) =>
    `<p:sld xmlns:p="p" xmlns:a="a"><p:sp><p:nvSpPr><p:ph type="title"/></p:nvSpPr><p:txBody><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp></p:sld>`;
  return zip({
    "ppt/presentation.xml":
      '<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst><p:sldId r:id="one"/><p:sldId r:id="two"/></p:sldIdLst></p:presentation>',
    "ppt/_rels/presentation.xml.rels":
      '<Relationships><Relationship Id="one" Target="slides/slide1.xml"/><Relationship Id="two" Target="slides/slide2.xml"/></Relationships>',
    "ppt/slides/slide1.xml": slide("Opening slide"),
    "ppt/slides/slide2.xml": slide("Next steps"),
  });
}
const ebook = () =>
  zip({
    mimetype: "application/epub+zip",
    "META-INF/container.xml":
      '<container><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    "book.opf":
      '<package version="3.0"><metadata><dc:title xmlns:dc="urn:dc">A field guide</dc:title></metadata><manifest><item id="one" href="chapter.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="one"/></spine></package>',
    "chapter.xhtml":
      '<html><body><h1>A quiet beginning</h1><p>This chapter is readable inside Amble.</p><script>window.untrustedDocumentRan=true</script><img src="https://untrusted.test/pixel"/></body></html>',
  });
const noop = () => {};
const paneContext: PaneContextValue = {
  workspace: workspaceRef("test", "workspace"),
  host: "main",
  tabId: "file",
  target: { kind: "file", path: "report.docx" },
  openTab: noop,
  openPreferredTarget: noop,
  closeCurrentTab: noop,
  retargetCurrentTab: noop,
  setCurrentTabState: noop,
  openFileInWorkspace: noop,
  openImportSheet: noop,
};
const paneFocus = createPaneFocusContextValue({ isWorkspaceFocused: true, isPaneFocused: true });
const frameStyle = {
  height: "100vh",
  display: "flex",
  flexDirection: "column",
  width: "100%",
} as const;
const locations = new Map<string, { path: string }>();
const artifacts = new Map<
  string,
  { kind: "file"; id: string; label: string; mimeType: string; path: string }
>();
const letterAttachment = {
  type: "uploaded_file" as const,
  id: "letter",
  path: "/uploads/letter.docx",
  fileName: "letter.docx",
  mimeType: "application/octet-stream",
  size: 100,
};
function pane(path: string, active = true) {
  if (!locations.has(path)) locations.set(path, { path });
  return (
    <div style={frameStyle}>
      <PaneProvider value={paneContext}>
        <PaneFocusProvider value={paneFocus}>
          <RetainedPanel active={active}>
            <FilePane
              serverId="test"
              workspaceRoot="/project"
              location={locations.get(path)!}
              navigationRevision={0}
            />
          </RetainedPanel>
        </PaneFocusProvider>
      </PaneProvider>
    </div>
  );
}
function artifact(fileName: string, mimeType = "application/octet-stream") {
  const id = `${fileName}:${mimeType}`;
  if (!artifacts.has(id))
    artifacts.set(id, {
      kind: "file",
      id: fileName,
      label: fileName,
      mimeType,
      path: `/uploads/${fileName}`,
    });
  return (
    <div style={frameStyle}>
      <AgentArtifactUploadContent
        serverId="test"
        artifact={artifacts.get(id)!}
        showMetadata={false}
      />
    </div>
  );
}
function supply(bytes: Uint8Array) {
  fixture.read.mockResolvedValue({
    bytes,
    size: bytes.length,
    kind: "binary",
    mime: "application/octet-stream",
    path: "report.docx",
    revision: "saved-1",
  });
}
beforeEach(async () => {
  vi.clearAllMocks();
  fixture.connected = true;
  clearUploadPreviewCacheForTests();
  fixture.token.mockResolvedValue({ token: "authorized", error: null });
  fixture.uploadToken.mockResolvedValue({ token: "authorized-upload", error: null });
  await i18n.changeLanguage("en");
  document.body.style.margin = "0";
});
afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
  fixture.dark = false;
  fixture.enlarged = false;
  clearUploadPreviewCacheForTests();
});

test.each([
  [1200, false],
  [390, true],
] as const)(
  "uploaded Word reads over relay at %spx and preserves Download",
  async (width, dark) => {
    await page.viewport(width, 844);
    fixture.dark = dark;
    fixture.enlarged = dark;
    supply(docx());
    render(artifact("A project proposal with a long document name.docx"));
    await page.getByRole("button", { name: "Reading", exact: true }).click();
    await expect
      .element(page.getByRole("heading", { name: "Project proposal", exact: true }))
      .toBeVisible();
    await expect.element(page.getByText("Milestone", { exact: true })).toBeVisible();
    expect(fixture.uploadToken).toHaveBeenCalledOnce();
    expect(fixture.token).not.toHaveBeenCalled();
    expect(fixture.read).toHaveBeenCalledWith(
      "/",
      "/uploads/A project proposal with a long document name.docx",
      undefined,
      16 * 1024 * 1024,
    );
    await page.getByRole("button", { name: /^Download / }).click();
    expect(fixture.download).toHaveBeenCalledOnce();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../../../output/file-viewers-root-20261008/fixture-word-upload-${width}-${dark ? "dark" : "light"}.png`,
    });
  },
);

test("Files slides retain selection while hidden and remove content after denied refresh", async () => {
  await page.viewport(1200, 800);
  supply(slides());
  const view = render(pane("presentation.pptx"));
  await page.getByRole("button", { name: "Reading", exact: true }).click();
  await expect
    .element(page.getByRole("heading", { name: "Opening slide", exact: true }))
    .toBeVisible();
  await page.getByRole("button", { name: "Next slide" }).click();
  await expect
    .element(page.getByRole("heading", { name: "Next steps", exact: true }))
    .toBeVisible();
  view.rerender(pane("presentation.pptx", false));
  expect(fixture.read).toHaveBeenCalledOnce();
  view.rerender(pane("presentation.pptx"));
  await expect.poll(() => fixture.read.mock.calls.length).toBe(2);
  await expect
    .element(page.getByRole("heading", { name: "Next steps", exact: true }))
    .toBeVisible();
  await page.screenshot({
    path: "../../../../../../../output/file-viewers-root-20261008/fixture-slides-files-light.png",
  });
  view.rerender(pane("presentation.pptx", false));
  fixture.read.mockRejectedValue(new Error("Access denied"));
  view.rerender(pane("presentation.pptx"));
  await expect.element(page.getByText("Access denied", { exact: true })).toBeVisible();
  expect(document.body.textContent).not.toContain("Next steps");
});

test("RTF uses one visible mode control and keeps the source way back after a failed read", async () => {
  await page.viewport(390, 844);
  const bytes = strToU8("{\\rtf1\\ansi A readable memo\\par Second paragraph}");
  fixture.read.mockResolvedValue({
    bytes,
    size: bytes.length,
    kind: "text",
    mime: "text/rtf",
    path: "memo.rtf",
    revision: "rtf-1",
  });
  render(pane("memo.rtf"));
  await page.getByRole("button", { name: "Reading", exact: true }).click();
  await expect.element(page.getByText("A readable memo", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Source", exact: true }).click();
  await expect.element(page.getByTestId("file-panel-bar")).toBeVisible();
  const visibleModes = () =>
    [...document.querySelectorAll('[data-testid="file-reader-mode"]')].filter(
      (el) => el.getBoundingClientRect().height > 0,
    ).length;
  expect(visibleModes()).toBe(1);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await page.getByRole("button", { name: "Reading", exact: true }).click();
  await expect.element(page.getByText("A readable memo", { exact: true })).toBeVisible();
  // Source is the editor and keeps what it holds; the reader reads again when Preview returns.
  await page.getByRole("button", { name: "Source", exact: true }).click();
  await expect.element(page.getByTestId("file-panel-bar")).toBeVisible();
  fixture.read.mockRejectedValue(new Error("Access denied"));
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect.element(page.getByText("Access denied", { exact: true })).toBeVisible();
  expect(visibleModes()).toBe(1);
  await page.getByRole("button", { name: "Source", exact: true }).click();
  await expect.element(page.getByTestId("file-panel-bar")).toBeVisible();
});

test("Files document Download moves into More and stays reachable across hide and show", async () => {
  await page.viewport(390, 844);
  supply(docx());
  const view = render(pane("report.docx"));
  await page.getByRole("button", { name: "Reading", exact: true }).click();
  await expect.element(page.getByText("Milestone", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "More actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Download", exact: true }).click();
  expect(fixture.download).toHaveBeenCalledOnce();
  view.rerender(pane("report.docx", false));
  view.rerender(pane("report.docx"));
  await expect.element(page.getByText("Milestone", { exact: true })).toBeVisible();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
});

test("reader text size survives hide and find opens with keyboard focus", async () => {
  await page.viewport(390, 844);
  supply(docx());
  const view = render(pane("report.docx"));
  await page.getByRole("button", { name: "Reading", exact: true }).click();
  const paragraph = page.getByText(
    "A readable document delivered through the existing authorized connection.",
    { exact: true },
  );
  await expect.element(paragraph).toBeVisible();
  const fontSize = () => parseFloat(getComputedStyle(paragraph.element()).fontSize);
  const before = fontSize();
  await page.getByRole("button", { name: "Text size", exact: true }).click();
  await page.getByRole("menuitem", { name: "Larger text", exact: true }).click();
  expect(fontSize()).toBeGreaterThan(before);
  const larger = fontSize();
  view.rerender(pane("report.docx", false));
  view.rerender(pane("report.docx"));
  await expect.element(paragraph).toBeVisible();
  expect(fontSize()).toBe(larger);
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await expect
    .poll(() => document.activeElement?.getAttribute("aria-label"))
    .toBe("Find in document");
  const input = page.getByRole("textbox", { name: "Find in document", exact: true });
  await input.fill("read");
  await expect.element(page.getByText("1 of 2", { exact: true }).first()).toBeVisible();
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByText("2 of 2", { exact: true }).first()).toBeVisible();
  await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
  await expect.element(page.getByText("1 of 2", { exact: true }).first()).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(input).not.toBeInTheDocument();
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await expect.element(input).toHaveValue("read");
});

test("EPUB uses inert readable content and ZIP uses the same tab reader", async () => {
  await page.viewport(390, 844);
  fixture.dark = true;
  supply(ebook());
  const view = render(artifact("guide.epub"));
  await page.getByRole("radio", { name: "Reading", exact: true }).click();
  await expect.element(page.getByText("A quiet beginning", { exact: true })).toBeVisible();
  expect(
    (window as unknown as { untrustedDocumentRan?: boolean }).untrustedDocumentRan,
  ).toBeUndefined();
  expect(document.querySelector('img[src^="https://untrusted.test"]')).toBeNull();
  await page.screenshot({
    path: "../../../../../../../output/file-viewers-root-20261008/fixture-ebook-upload-390-dark.png",
  });
  view.unmount();
  supply(zip({ "guides/readme.txt": "Archived notes are readable without extracting files." }));
  render(artifact("deliverables.zip"));
  await page.getByRole("treeitem", { name: "Preview guides/readme.txt" }).click();
  await expect
    .element(
      page.getByText("Archived notes are readable without extracting files.", { exact: true }),
    )
    .toBeVisible();
  await page.getByRole("button", { name: "Back to files" }).click();
  await expect
    .element(page.getByRole("treeitem", { name: "Preview guides/readme.txt" }))
    .toBeVisible();
  await page.screenshot({
    path: "../../../../../../../output/file-viewers-root-20261008/fixture-archive-upload-390-dark.png",
  });
});

test("sent Office upload opens its exact upload tab without reading before selection", async () => {
  const open = vi.fn();
  render(
    <SentFileAttachment serverId="test" attachment={letterAttachment} onOpenWorkspaceFile={open} />,
  );
  expect(fixture.read).not.toHaveBeenCalled();
  expect(fixture.uploadToken).not.toHaveBeenCalled();
  await page.getByRole("button", { name: "Open letter.docx" }).click();
  expect(open).toHaveBeenCalledWith({
    disposition: "main",
    location: {
      path: "/uploads/letter.docx",
      artifact: {
        authority: "upload",
        fileName: "letter.docx",
        mimeType: "application/octet-stream",
      },
    },
  });
});

test("Files and upload documents clear on runtime disconnect while their client remains", async () => {
  await page.viewport(1200, 800);
  supply(docx());
  const view = render(pane("report.docx"));
  await page.getByRole("button", { name: "Reading", exact: true }).click();
  await expect
    .element(page.getByRole("heading", { name: "Project proposal", exact: true }))
    .toBeVisible();
  fixture.connected = false;
  view.rerender(pane("report.docx"));
  await expect.poll(() => document.body.textContent?.includes("Project proposal")).toBe(false);
  fixture.connected = true;
  view.rerender(pane("report.docx"));
  await page.getByRole("button", { name: "Reading", exact: true }).click();
  await expect
    .element(page.getByRole("heading", { name: "Project proposal", exact: true }))
    .toBeVisible();
  expect(fixture.read).toHaveBeenCalledTimes(2);
  view.unmount();
  render(artifact("report.docx"));
  await page.getByRole("button", { name: "Reading", exact: true }).click();
  await expect
    .element(page.getByRole("heading", { name: "Project proposal", exact: true }))
    .toBeVisible();
  cleanup();
  fixture.connected = false;
  render(artifact("report.docx"));
  await expect
    .element(page.getByText("Connect to the host to preview this file.", { exact: true }))
    .toBeVisible();
  expect(document.body.textContent).not.toContain("Project proposal");
});

test.each(["numbers", "xlsb"])(
  "extensionless %s uploads retain their name when downloaded",
  async (format) => {
    await page.viewport(390, 844);
    fixture.dark = true;
    let bytes: Uint8Array;
    if (format === "numbers") {
      const url = new URL("../apple-preview/fixtures/simple.numbers", import.meta.url).href;
      bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    } else {
      const book = utils.book_new();
      utils.book_append_sheet(
        book,
        utils.aoa_to_sheet([
          ["a", "b", "c"],
          [1, 2, 3],
          ["X", "Y", "Z"],
        ]),
        "Plan",
      );
      bytes = new Uint8Array(write(book, { type: "array", bookType: "xlsb" }));
    }
    supply(bytes);
    const mime =
      format === "numbers"
        ? "application/vnd.apple.numbers"
        : "application/vnd.ms-excel.sheet.binary.macroenabled.12";
    const view = render(artifact("Budget", mime));
    await expect.element(page.getByRole("button", { name: "C3: Z", exact: true })).toBeVisible();
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
      function (this: HTMLAnchorElement) {
        saved.push(this.download);
      },
    );
    await page.getByRole("button", { name: "Download Budget", exact: true }).click();
    await expect.poll(() => saved).toEqual(["Budget"]);
    fixture.connected = false;
    view.rerender(artifact("Budget", mime));
    await expect.poll(() => document.body.textContent?.includes("C3: Z")).toBe(false);
  },
);

const exampleCases = exampleManifest.samples.flatMap((sample) => [
  { sample, width: 1200, dark: false },
  { sample, width: 390, dark: true },
]);
test.each(exampleCases)(
  "example $sample.fileName at $width px",
  async ({ sample, width, dark }) => {
    await page.viewport(width, 844);
    fixture.dark = dark;
    const url = new URL(
      `../../../../../../../examples/file-readers/${sample.fileName}`,
      import.meta.url,
    ).href;
    let bytes: Uint8Array;
    if (sample.fileName === gzipFixture.fileName) {
      expect(gzipFixture.sha256).toBe(sample.sha256);
      bytes = Uint8Array.from(atob(gzipFixture.base64), (character) => character.charCodeAt(0));
    } else {
      const response = await fetch(url);
      expect(response.ok).toBe(true);
      bytes = new Uint8Array(await response.arrayBuffer());
    }
    expect(bytes.length).toBe(sample.bytes);
    supply(bytes);
    render(pane(`examples/file-readers/${sample.fileName}`));
    if (
      /\.(docx|pptx|odt|odp|doc|ppt|rtf)$/.test(sample.fileName) ||
      sample.fileName === "notes.pages"
    )
      await page.getByRole("button", { name: "Reading", exact: true }).click();
    if (sample.fileName === "notes-saved-preview.pages") {
      await expect
        .poll(() => commands.pdfFrameState())
        .toMatchObject({ canvasHasInk: true, page: "1", overflow: false });
      const pdf = await commands.pdfFrameState();
      expect(pdf.text).toContain(sample.expectedText[0]);
    } else if (sample.reader === "archive") {
      await page.getByRole("treeitem", { name: "Preview guide.txt", exact: true }).click();
      await expect.poll(() => document.body.textContent).toContain(sample.expectedText[0]);
    } else {
      if (sample.fileName === "presentation.key") {
        await page.getByRole("button", { name: "Find", exact: true }).click();
        await page
          .getByRole("textbox", { name: "Find in document", exact: true })
          .fill("hello keynote");
      }
      await expect.poll(() => document.body.textContent).toContain(sample.expectedText[0]);
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../../../output/file-readers-tests/browser-${sample.fileName}-${width}-${dark ? "dark" : "light"}.png`,
    });
  },
  30000,
);
