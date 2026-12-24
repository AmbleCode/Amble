import { act, createElement, useMemo, useState, type ElementType, type ReactNode } from "react";
import { cleanup, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent, commands } from "vitest/browser";
import { toByteArray } from "base64-js";
import { i18n } from "@/i18n/i18next";
import { FilePdfPreview } from "./preview";
import { FilePane } from "../pane";
import { RetainedPanel } from "@/components/retained-panel";
import { PaneProvider, type PaneContextValue } from "@/panels/pane-context";
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import { samplePdf, protectedPdf, pagedPdf } from "./fixtures";
import type { FileReadResult } from "@getpaseo/client/internal/daemon-client";
import type { Theme } from "@/styles/theme";
import { workspaceRef } from "@/workspace/ref";

const fixture = vi.hoisted(() => ({
  readFile: vi.fn(),
  subscribeFile: vi.fn(),
  editing: false,
  dark: false,
  enlarged: false,
  download: vi.fn(),
}));
vi.mock("@/stores/session-store", async () => {
  // The built-in PDF panel reads its workspace root from the plugin client state, and the draft
  // store sweeps every session's queues and streams; a session carries all of them, stably.
  const workspaces = new Map([
    [
      "workspace",
      {
        id: "workspace",
        projectId: "project",
        projectDisplayName: "project",
        projectRootPath: "/project",
        workspaceDirectory: "/project",
        projectKind: "git",
        workspaceKind: "checkout",
        name: "workspace",
        status: "done",
      },
    ],
  ]);
  const emptyCollections = {
    agents: new Map(),
    projects: new Map(),
    workspaceAgentActivity: new Map(),
    agentStreamTail: new Map(),
    agentStreamHead: new Map(),
  };
  const sessionState = () => ({
    sessions: {
      test: {
        ...emptyCollections,
        workspaces,
        client: fixture,
        serverInfo: { features: { workspaceFileEditing: fixture.editing } },
      },
    },
  });
  return {
    ...(await vi.importActual("@/stores/session-store")),
    // Some owners read the store imperatively as well as through the hook.
    useSessionStore: Object.assign((select: (s: unknown) => unknown) => select(sessionState()), {
      getState: sessionState,
      subscribe: () => () => undefined,
    }),
  };
});
vi.mock("@/hooks/use-app-visible", () => ({
  useAppVisible: () => true,
  useAppActivelyVisible: () => true,
}));
vi.mock("@/plugins/registry", () => ({
  pluginRegistry: { getSnapshot: () => [], subscribe: () => () => undefined },
  useInstalledPlugins: () => [],
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("expo-file-system", () => ({ File: vi.fn(), Directory: vi.fn(), Paths: {} }));
vi.mock("expo-file-system/legacy", () => ({}));
vi.mock("expo-sharing", () => ({ isAvailableAsync: vi.fn(), shareAsync: vi.fn() }));
vi.mock("@/hooks/use-file-download", () => ({ useFileDownload: () => fixture.download }));
// Native media/host providers are unrelated to the PDF route. Keep the actual
// FilePane routing, scoped live reader, metadata bar and isolated PDF renderer.
vi.mock("@/features/file-previews/local-video-preview", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/file-previews/local-video-preview")>()),
  isVideoFilePath: () => false,
  isImageFilePath: () => false,
  LocalVideoViewer: () => null,
  useLocalVideoSource: () => ({ status: "blocked" }),
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../test-stubs/host-runtime")),
  useHosts: () => [],
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeConnectionStatus: () => "online",
  // The opaque-frame activity bridge imports the idle feature's host owner.
  // This reader fixture has no admitted transport; reads retain their session mock.
  useHostRuntimeSnapshot: () => null,
  // The file handle reads through the host-runtime client; the fixture is that client.
  useHostRuntimeClient: () => fixture,
  getHostRuntimeStore: () => ({ getSnapshot: () => null }),
}));
vi.mock("@/attachments/use-attachment-preview-url", () => ({
  useAttachmentPreviewUrl: () => null,
}));
vi.mock("expo-crypto", () => ({
  randomUUID: () => crypto.randomUUID(),
  getRandomBytes: (size: number) => crypto.getRandomValues(new Uint8Array(size)),
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digestStringAsync: vi.fn(),
  digest: vi.fn(),
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: { breakpoint: "lg" } }),
    UnistylesRuntime: { themeName: "light", getTheme: () => lightTheme },
    withUnistyles: (Component: ElementType) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        const theme = fixture.dark ? darkTheme : lightTheme;
        const displayTheme = fixture.enlarged
          ? { ...theme, fontSize: { ...theme.fontSize, base: 24 } }
          : theme;
        return createElement(Component, { ...props, ...uniProps?.(displayTheme) });
      },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: object | ((theme: typeof lightTheme) => object)) =>
        typeof styles === "function" ? styles(lightTheme) : styles,
    },
  };
});

function readResult(data = samplePdf, path = "report.pdf"): FileReadResult {
  const bytes = toByteArray(data);
  return {
    bytes,
    kind: "binary",
    mime: "application/octet-stream",
    path,
    size: bytes.byteLength,
    modifiedAt: "2026-10-03T00:00:00Z",
    revision: "pdf-1",
  };
}
const paneStyle = { height: "100vh", display: "flex", flexDirection: "column" } as const;
const queryClient = new QueryClient();
const locations = new Map<string, { path: string }>();
// The file pane reads its persisted tab state (page and zoom) from the pane context.
function PaneHarness({ children }: { children: ReactNode }) {
  const [state, setState] = useState<JsonValue | undefined>(undefined);
  const value = useMemo<PaneContextValue>(
    () => ({
      workspace: workspaceRef("test", "workspace"),
      host: "main",
      tabId: "file",
      target: { kind: "file", path: "report.pdf" },
      state,
      openTab: vi.fn(),
      openPreferredTarget: vi.fn(),
      closeCurrentTab: vi.fn(),
      retargetCurrentTab: vi.fn(),
      setCurrentTabState: setState,
      openFileInWorkspace: vi.fn(),
      openImportSheet: vi.fn(),
    }),
    [state],
  );
  return <PaneProvider value={value}>{children}</PaneProvider>;
}
function pane(path = "report.pdf", active = true) {
  if (!locations.has(path)) locations.set(path, { path });
  return (
    <QueryClientProvider client={queryClient}>
      <PaneHarness>
        <div style={paneStyle}>
          <RetainedPanel active={active}>
            <FilePane
              serverId="test"
              workspaceRoot="/project"
              location={locations.get(path)!}
              navigationRevision={0}
            />
          </RetainedPanel>
        </div>
      </PaneHarness>
    </QueryClientProvider>
  );
}
const frame = () => page.frameLocator(page.getByTestId("file-pdf-preview"));
async function openPdf(data = samplePdf) {
  await i18n.changeLanguage("en");
  fixture.readFile.mockResolvedValue(readResult(data));
  return render(pane());
}
beforeEach(() => {
  fixture.subscribeFile.mockImplementation(async (input: { cwd: string; path: string }) => ({
    initial: {
      status: "ready",
      cwd: input.cwd,
      path: input.path,
      size: 0,
      modifiedAt: "2026-10-18T10:00:00Z",
    },
    unsubscribe: async () => undefined,
  }));
});
afterEach(() => {
  cleanup();
  fixture.readFile.mockReset();
  fixture.subscribeFile.mockReset();
  fixture.editing = false;
  fixture.dark = false;
  fixture.enlarged = false;
  fixture.download.mockReset();
});

test("opens a real binary PDF through the authorized read path, navigates and zooms", async () => {
  await page.viewport(1100, 800);
  await openPdf();
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({
      page: "1",
      canvasHasInk: true,
      text: expect.stringContaining("First PDF page"),
    });
  expect(fixture.readFile).toHaveBeenCalledWith(
    "/project",
    "report.pdf",
    undefined,
    50 * 1024 * 1024,
  );
  const iframe = page.getByTestId("file-pdf-preview").element() as HTMLIFrameElement;
  expect(iframe.getAttribute("sandbox")).toBe("allow-scripts");
  expect(iframe.contentDocument).toBeNull();
  expect((await commands.pdfFrameState()).previousDisabled).toBe(true);
  await frame().getByRole("button", { name: "Next page" }).click();
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({
      page: "2",
      canvasHasInk: true,
      text: expect.stringContaining("Second PDF page"),
    });
  expect((await commands.pdfFrameState()).nextDisabled).toBe(true);
  const beforeZoom = (await commands.pdfFrameState()).width;
  await frame().getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(async () => (await commands.pdfFrameState()).width).toBeGreaterThan(beforeZoom);
  await frame().getByRole("button", { name: "Fit width" }).click();
  await frame().getByRole("spinbutton", { name: "Page", exact: true }).fill("1");
  await userEvent.keyboard("{Tab}");
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({
      page: "1",
      canvasHasInk: true,
      text: expect.stringContaining("First PDF page"),
    });
  await frame().getByText("First PDF page", { exact: true }).click();
  await page.screenshot({ path: "../../../../../../output/pdf-scrolling-20261007/desktop.png" });
});

test("scrolls between pages, evicts distant canvases and switches modes in Options without rereading", async () => {
  await page.viewport(1100, 800);
  await openPdf(pagedPdf(36));
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({ page: "1", mode: "continuous", canvasHasInk: true });
  const iframe = page.getByTestId("file-pdf-preview").element();
  await commands.pdfFrameState(18);
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({
      page: "18",
      text: expect.stringContaining("PDF page 18"),
      canvasHasInk: true,
    });
  await expect
    .poll(async () => (await commands.pdfFrameState()).renderedPages.includes(1))
    .toBe(false);
  expect((await commands.pdfFrameState()).canvasCount).toBeLessThanOrEqual(4);
  await frame().getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({ page: "18", fitSelected: "false", canvasHasInk: true });
  const zoom = (await commands.pdfFrameState()).zoom;
  await frame().getByRole("button", { name: "Options", exact: true }).click();
  expect((await commands.pdfFrameState()).continuousSelected).toBe("true");
  await frame().getByRole("menuitemradio", { name: "Single page", exact: true }).click();
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({ page: "18", mode: "single", zoom, canvasCount: 1 });
  await frame().getByRole("button", { name: "Next page", exact: true }).click();
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({ page: "19", mode: "single", canvasHasInk: true });
  await frame().getByRole("button", { name: "Options", exact: true }).click();
  await page.screenshot({
    path: "../../../../../../output/pdf-scrolling-20261007/options-desktop.png",
  });
  await frame().getByRole("menuitemradio", { name: "Continuous scrolling", exact: true }).click();
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({ page: "19", mode: "continuous", zoom, canvasHasInk: true });
  expect(page.getByTestId("file-pdf-preview").element()).toBe(iframe);
  // One read classifies the file (a host without file observation has no other stat) and one
  // renders it; switching modes reads nothing more.
  expect(fixture.readFile).toHaveBeenCalledTimes(2);
  await commands.pdfFrameState(1);
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({ page: "1", canvasHasInk: true });
});

test("Options delegates Download to the authorized owner and rejects unrelated frame messages", async () => {
  await openPdf();
  await expect.poll(() => commands.pdfFrameState()).toMatchObject({ page: "1" });
  window.postMessage({ type: "lyre.pdf.download" }, "*");
  const iframe = page.getByTestId("file-pdf-preview").element() as HTMLIFrameElement;
  window.dispatchEvent(
    new MessageEvent("message", {
      source: iframe.contentWindow,
      data: { type: "lyre.pdf.download", documentId: "obsolete-document" },
    }),
  );
  expect(fixture.download).not.toHaveBeenCalled();
  await frame().getByRole("button", { name: "Options", exact: true }).click();
  await frame().getByRole("menuitem", { name: "Download", exact: true }).click();
  await expect.poll(() => fixture.download.mock.calls.length).toBe(1);
  expect(fixture.download).toHaveBeenCalledWith({ fileName: "report.pdf", path: "report.pdf" });
});

test("Print prepares every page in a script-free document and disposes it after printing", async () => {
  await openPdf();
  await expect.poll(() => commands.pdfFrameState()).toMatchObject({ page: "1" });
  await frame().getByRole("button", { name: "Options", exact: true }).click();
  await frame().getByRole("menuitemradio", { name: "Single page", exact: true }).click();
  await frame().getByRole("button", { name: "Next page", exact: true }).click();
  await expect.poll(() => commands.pdfFrameState()).toMatchObject({ page: "2" });
  const printed = vi.fn();
  const observer = new MutationObserver(() => {
    const print = document.querySelector<HTMLIFrameElement>('[data-testid="file-pdf-print"]');
    if (print?.contentWindow) print.contentWindow.print = printed;
  });
  observer.observe(document.body, { childList: true });
  try {
    await frame().getByRole("button", { name: "Options", exact: true }).click();
    await frame().getByRole("menuitem", { name: "Print", exact: true }).click();
    await expect.poll(() => printed.mock.calls.length).toBe(1);
    const print = document.querySelector<HTMLIFrameElement>('[data-testid="file-pdf-print"]')!;
    expect(print.getAttribute("sandbox")).toBe("allow-same-origin allow-modals");
    expect(print.contentDocument?.querySelectorAll("img").length).toBe(2);
    expect(print.contentDocument?.querySelectorAll("script, a, form").length).toBe(0);
    expect(print.contentDocument?.querySelector("meta")?.content).toContain("script-src 'none'");
    print.contentWindow!.dispatchEvent(new Event("afterprint"));
    await expect.poll(() => document.querySelector('[data-testid="file-pdf-print"]')).toBeNull();
    expect(
      (page.getByTestId("file-pdf-preview").element() as HTMLIFrameElement).contentDocument,
    ).toBeNull();
  } finally {
    observer.disconnect();
  }
});

test("interaction inside the opaque PDF frame reports activity without exposing its contents", async () => {
  await openPdf();
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({ page: "1", canvasHasInk: true });
  const iframe = page.getByTestId("file-pdf-preview").element() as HTMLIFrameElement;
  const activity = vi.fn();
  const listen = (event: MessageEvent) => {
    if (event.source === iframe.contentWindow && event.data?.type === "lyre.preview.activity")
      activity(event.data);
  };
  window.addEventListener("message", listen);
  try {
    await frame().getByRole("button", { name: "Next page" }).click();
    await expect.poll(() => activity.mock.calls.length).toBeGreaterThan(0);
    expect(activity.mock.calls[0][0]).toMatchObject({ type: "lyre.preview.activity" });
    expect(iframe.getAttribute("sandbox")).toBe("allow-scripts");
  } finally {
    window.removeEventListener("message", listen);
  }
});

test("opens a password protected PDF, rejects a wrong password, and fits compact panes", async () => {
  await page.viewport(390, 760);
  await openPdf(protectedPdf);
  await frame().getByLabelText("PDF password").fill("wrong");
  await frame().getByRole("button", { name: "Open PDF" }).click();
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({ message: "Incorrect password. Try again." });
  // `protectedPdf` in fixtures.ts is encrypted with this password.
  await frame().getByLabelText("PDF password").fill("lyre-test");
  await frame().getByRole("button", { name: "Open PDF" }).click();
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({
      page: "1",
      canvasHasInk: true,
      text: expect.stringContaining("First PDF page"),
    });
  await frame().getByRole("button", { name: "Next page" }).click();
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({
      page: "2",
      canvasHasInk: true,
      text: expect.stringContaining("Second PDF page"),
    });
  expect(await commands.pdfFrameState()).toMatchObject({ overflow: false, network: [], links: 0 });
  await frame().getByRole("button", { name: "Options", exact: true }).click();
  await page.screenshot({ path: "../../../../../../output/pdf-scrolling-20261007/compact.png" });
});

test("keeps a host denial visible and retries through the existing reader", async () => {
  await i18n.changeLanguage("en");
  fixture.readFile.mockRejectedValueOnce(new Error("Permission denied"));
  render(pane());
  await expect.element(page.getByText("Permission denied")).toBeVisible();
  expect(document.querySelector("iframe")).toBeNull();
  fixture.readFile.mockResolvedValue(readResult());
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({
      page: "1",
      canvasHasInk: true,
      text: expect.stringContaining("First PDF page"),
    });
});

test("reports malformed PDFs and older hosts without binary contents truthfully", async () => {
  await i18n.changeLanguage("en");
  fixture.readFile.mockResolvedValue({ ...readResult(), bytes: new Uint8Array(), size: 100 });
  const view = render(pane());
  await expect.element(page.getByText(/This computer did not send the PDF contents/)).toBeVisible();
  fixture.readFile.mockResolvedValue({
    ...readResult(),
    path: "broken.pdf",
    bytes: new Uint8Array(),
    size: 0,
  });
  view.rerender(pane("broken.pdf"));
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({ message: expect.stringContaining("PDF_LOAD_FAILED") });
});

test("ignores a late read after switching documents", async () => {
  await i18n.changeLanguage("en");
  let finish!: (value: FileReadResult) => void;
  fixture.readFile.mockImplementationOnce(
    () =>
      new Promise<FileReadResult>((resolve) => {
        finish = resolve;
      }),
  );
  const view = render(pane());
  fixture.readFile.mockRejectedValueOnce(new Error("Second document denied"));
  view.rerender(pane("private.pdf"));
  await expect.element(page.getByText("Second document denied")).toBeVisible();
  await act(async () => finish(readResult()));
  expect(document.querySelector("iframe")).toBeNull();
});

test("retains the PDF page and zoom across tab switches and removes it after a denied refresh", async () => {
  const view = await openPdf();
  await expect.poll(() => commands.pdfFrameState()).toMatchObject({ page: "1" });
  await frame().getByRole("button", { name: "Next page" }).click();
  await frame().getByRole("button", { name: "Zoom in" }).click();
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({ page: "2", fitSelected: "false" });
  const zoom = (await commands.pdfFrameState()).zoom;
  const iframe = page.getByTestId("file-pdf-preview").element();
  view.rerender(pane("report.pdf", false));
  view.rerender(pane());
  // Showing the tab again re-stats the file once and re-reads it once.
  await expect.poll(() => fixture.readFile.mock.calls.length).toBe(4);
  await expect.poll(() => commands.pdfFrameState()).toMatchObject({ page: "2", zoom });
  expect(page.getByTestId("file-pdf-preview").element()).toBe(iframe);
  view.rerender(pane("report.pdf", false));
  fixture.readFile.mockRejectedValueOnce(new Error("Access revoked"));
  view.rerender(pane());
  await expect.element(page.getByText("Access revoked")).toBeVisible();
  expect(document.querySelector("iframe")).toBeNull();
});

test("PDFs classified as text stay out of the editor even on an editing-capable host", async () => {
  await i18n.changeLanguage("en");
  const file = {
    ...readResult(samplePdf, "report.PDF"),
    kind: "text" as const,
    mime: "text/plain",
  };
  fixture.editing = true;
  fixture.readFile.mockResolvedValue(file);
  fixture.subscribeFile.mockResolvedValue({
    initial: {
      status: "ready",
      cwd: "/project",
      path: file.path,
      kind: "text",
      mimeType: "text/plain",
      size: file.size,
      modifiedAt: file.modifiedAt,
      revision: file.revision,
    },
    unsubscribe: vi.fn(),
  });
  render(pane("report.PDF"));
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({ page: "1", canvasHasInk: true });
  expect(document.querySelector(".cm-editor")).toBeNull();
});

test("keeps translated controls readable in a narrow dark pane with enlarged interface text", async () => {
  await page.viewport(320, 760);
  await i18n.changeLanguage("fr");
  fixture.dark = true;
  fixture.enlarged = true;
  fixture.readFile.mockResolvedValue(readResult());
  render(pane());
  await expect.poll(() => commands.pdfFrameState()).toMatchObject({ page: "1", overflow: false });
  await frame().getByRole("button", { name: "Page suivante" }).click();
  await expect.poll(() => commands.pdfFrameState()).toMatchObject({ page: "2", overflow: false });
  await page
    .getByTestId("file-pdf-preview")
    .screenshot({ path: "../../../../../../output/pdf-scrolling-20261007/dark-enlarged.png" });
  await frame().getByRole("button", { name: "Options", exact: true }).click();
  await page.getByTestId("file-pdf-preview").screenshot({
    path: "../../../../../../output/pdf-scrolling-20261007/dark-enlarged-options.png",
  });
  expect((await commands.pdfFrameState()).overflow).toBe(false);
  await userEvent.keyboard("{Escape}");
  await frame().getByRole("button", { name: "Options", exact: true }).click();
  await userEvent.keyboard("{ArrowDown}{Enter}");
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({ page: "2", mode: "single", overflow: false });
});

const thumbnailStyle = { width: 250, height: 180, display: "flex" };

test("thumbnail mode renders a bounded first page without controls, selectable text or focus", async () => {
  await i18n.changeLanguage("en");
  const bytes = toByteArray(samplePdf);
  render(
    <div style={thumbnailStyle}>
      <FilePdfPreview bytes={bytes} size={bytes.byteLength} thumbnail />
    </div>,
  );
  await expect
    .poll(() => commands.pdfFrameState())
    .toMatchObject({ page: "1", canvasHasInk: true, text: "", links: 0, network: [] });
  expect((await commands.pdfFrameState()).controlsVisible).toBe(false);
  const iframe = page.getByTestId("file-pdf-preview").element();
  expect(iframe.getAttribute("tabindex")).toBe("-1");
  expect(iframe.getAttribute("aria-hidden")).toBe("true");
  expect((await commands.pdfFrameState()).width).toBeLessThan(250);
});
