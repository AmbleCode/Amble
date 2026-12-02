import { createElement, type ElementType } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { DownloadToast } from "./download-toast";
import { useDownloadStore, type Download } from "@/stores/download-store";
import {
  presentBrowserWebview,
  releaseResidentBrowserWebview,
  removeResidentBrowserWebview,
} from "@/desktop/browser/resident-webviews";

vi.mock("expo-file-system", () => ({ File: vi.fn(), Paths: {} }));
vi.mock("expo-file-system/legacy", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({
      theme: darkTheme,
      rt: { breakpoint: window.innerWidth < 768 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => {} },
    withUnistyles: (Component: ElementType) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof darkTheme) => object }) {
        return createElement(Component, { ...props, ...uniProps?.(darkTheme) });
      },
    StyleSheet: {
      create: (styles: object | ((theme: typeof darkTheme) => object)) =>
        typeof styles === "function" ? styles(darkTheme) : styles,
    },
  };
});
vi.mock("lucide-react-native", async () => {
  const original = await vi.importActual("lucide-react-native");
  const icons = await Promise.all(
    Object.entries({
      Check: "check",
      X: "x",
      XCircle: "circle-x",
      ArrowDownToLine: "arrow-down-to-line",
    }).map(async ([name, path]) => {
      const icon = await vi.importActual<{ default: ElementType }>(
        `lucide-react-native/icons/${path}`,
      );
      return [name, icon.default];
    }),
  );
  return { ...original, ...Object.fromEntries(icons) };
});
vi.mock("react-native-svg", () => ({
  Svg: (props: Record<string, unknown>) => createElement("svg", props),
  Path: (props: Record<string, unknown>) => createElement("path", props),
  Circle: (props: Record<string, unknown>) => createElement("circle", props),
  Line: (props: Record<string, unknown>) => createElement("line", props),
  Polyline: (props: Record<string, unknown>) => createElement("polyline", props),
}));
const container = document.createElement("div");
document.body.appendChild(container);
const root = createRoot(container);
// Each attempt keeps its own captures beside the input-bound check receipt.
const captures = `../../../../../output/download-toast-layer-20261023/browser-${Date.now()}`;
afterEach(() => {
  flushSync(() => root.render(null));
  container.removeAttribute("style");
  removeResidentBrowserWebview("download-overlap");
  useDownloadStore.setState({ downloads: new Map(), activeDownloadId: null });
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
afterAll(() => {
  root.unmount();
  container.remove();
});
const download: Download = {
  id: "save",
  serverId: "remote",
  scopeId: "workspace",
  fileName: "Amble-Instagram-2026-10-04-long-generated-archive.zip",
  path: "archive.zip",
  status: "downloading",
  cancellable: true,
  startedAt: Date.now(),
  progress: { percent: 0.5, bytesWritten: 1024, totalBytes: 2048, speed: 1024, eta: 1 },
};

function showDownload(value: Download) {
  flushSync(() => {
    useDownloadStore.setState({
      downloads: new Map([[value.id, value]]),
      activeDownloadId: value.id,
    });
    root.render(<DownloadToast />);
  });
}

for (const width of [320, 390, 1440])
  test(`download progress, cancel, error and browser handoff at ${width}px`, async () => {
    await page.viewport(width, 800);
    await i18n.changeLanguage("en");
    document.body.style.background = "#161616";
    const cancel = vi.spyOn(useDownloadStore.getState(), "cancelDownload");
    showDownload(download);
    await expect.element(page.getByText(/50%/)).toBeVisible();
    await expect
      .element(page.getByRole("progressbar", { name: download.fileName }))
      .toHaveAttribute("aria-valuenow", "50");
    const toast = page.getByTestId("download-toast").element().getBoundingClientRect();
    const cancelButton = page
      .getByRole("button", { name: "Cancel", exact: true })
      .element()
      .getBoundingClientRect();
    expect(toast.width).toBeLessThanOrEqual(360);
    expect(toast.right).toBeLessThanOrEqual(width - 16);
    expect(toast.left).toBeGreaterThanOrEqual(16);
    expect(toast.height).toBeLessThan(100);
    expect(cancelButton.width).toBeGreaterThanOrEqual(32);
    expect(cancelButton.right).toBeLessThan(toast.right);
    expect(document.documentElement.scrollWidth).toBe(width);
    await page.screenshot({ path: `${captures}/download-progress-${width}.png` });
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    expect(cancel).toHaveBeenCalledWith("save");
    flushSync(() =>
      useDownloadStore.setState({
        downloads: new Map([
          [
            download.id,
            {
              ...download,
              status: "error",
              message:
                "File access ended. Check the sending computer and try again. (DOWNLOAD_DENIED)",
            },
          ],
        ]),
      }),
    );
    await expect.element(page.getByText(/File access ended/)).toBeVisible();
    await expect.element(page.getByRole("progressbar")).not.toBeInTheDocument();
    expect(page.getByText(/File access ended/).element().scrollWidth).toBeLessThanOrEqual(
      toast.width,
    );
    await page.screenshot({ path: `${captures}/download-error-${width}.png` });
    flushSync(() =>
      useDownloadStore.setState({
        downloads: new Map([[download.id, { ...download, status: "handed-off" }]]),
      }),
    );
    await expect.element(page.getByText("Download sent to your browser")).toBeVisible();
    await expect
      .element(page.getByText("Download complete", { exact: true }))
      .not.toBeInTheDocument();
    await page.screenshot({
      path: `${captures}/download-handoff-${width}.png`,
    });
  });

function completed(id = "completed", localFileId: string | undefined = "local-save"): Download {
  return {
    id,
    serverId: "remote",
    scopeId: "workspace",
    fileName: "Amble-2026-10-16-long-generated-spreadsheet-for-review.xlsx",
    path: "C:/sending-computer/private/report.xlsx",
    status: "complete",
    localFileId,
    startedAt: 1,
  };
}
function show(...downloads: Download[]) {
  flushSync(() => {
    useDownloadStore.setState({
      downloads: new Map(downloads.map((entry) => [entry.id, entry])),
      activeDownloadId: downloads[0]?.id ?? null,
    });
    root.render(<DownloadToast />);
  });
}

for (const width of [390, 1200]) {
  test(`download actions paint above browser content at ${width}px`, async () => {
    await page.viewport(width, 800);
    await i18n.changeLanguage("en");
    // App content is a stacking context; resident browser surfaces are body siblings.
    Object.assign(container.style, { position: "fixed", inset: "0", zIndex: "0" });
    const webview = document.createElement("webview");
    const browserButton = document.createElement("button");
    browserButton.textContent = "Browser page action";
    const browserAction = vi.fn();
    browserButton.addEventListener("click", browserAction);
    Object.assign(browserButton.style, { position: "absolute", top: "24px", left: "24px" });
    webview.appendChild(browserButton);
    webview.style.backgroundColor = "#f5f5f5";
    releaseResidentBrowserWebview("download-overlap", webview);
    presentBrowserWebview("download-overlap", webview, container, container, {
      mode: "responsive",
    });

    const port = vi.fn(async () => {});
    vi.stubGlobal("ambleDesktop", { fileDownloadActions: port });
    const focused = document.activeElement;
    show(completed());
    expect(document.activeElement).toBe(focused);
    const toast = page.getByTestId("download-toast").element();
    const bounds = toast.getBoundingClientRect();
    expect(toast.contains(document.elementFromPoint(bounds.x + 8, bounds.y + 8))).toBe(true);
    await page.getByRole("button", { name: "Open", exact: true }).click();
    expect(port).toHaveBeenLastCalledWith({ action: "open", id: "local-save" });
    await page.getByRole("button", { name: "Show in folder", exact: true }).click();
    expect(port).toHaveBeenLastCalledWith({ action: "reveal", id: "local-save" });
    await page.getByRole("button", { name: "Browser page action", exact: true }).click();
    expect(browserAction).toHaveBeenCalledTimes(1);
    // A download update must not steal focus from the page.
    const pageFocus = document.activeElement;
    show({ ...completed(), fileName: "another-completed-download.xlsx" });
    expect(document.activeElement).toBe(pageFocus);
    await page.screenshot({ path: `${captures}/download-over-browser-${width}.png` });
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect.element(page.getByTestId("download-toast")).not.toBeInTheDocument();
    expect(webview.isConnected).toBe(true);
    expect(webview.parentElement?.getAttribute("aria-hidden")).toBe("false");
    await page.getByRole("button", { name: "Browser page action", exact: true }).click();
    expect(browserAction).toHaveBeenCalledTimes(2);
  });
}

for (const width of [390, 1200]) {
  test(`saved file actions, failure recovery and dismissal at ${width}px`, async () => {
    await page.viewport(width, 800);
    await i18n.changeLanguage("en");
    const port = vi.fn(async (_input: unknown) => {});
    vi.stubGlobal("ambleDesktop", { fileDownloadActions: port });
    show(completed());
    await expect.element(page.getByText("Download complete", { exact: true })).toBeVisible();
    const open = page.getByRole("button", { name: "Open", exact: true });
    const reveal = page.getByRole("button", { name: "Show in folder", exact: true });
    await expect.element(open).toBeVisible();
    await expect.element(reveal).toBeVisible();
    expect(port).not.toHaveBeenCalled();
    await page.screenshot({
      path: `${captures}/download-complete-${width}.png`,
    });
    port.mockRejectedValueOnce(new Error("C:/local/private/secret-file.xlsx"));
    await open.click();
    expect(port).toHaveBeenCalledWith({ action: "open", id: "local-save" });
    await expect.element(page.getByRole("alert")).toHaveTextContent(/DOWNLOAD_OPEN_FAILED/);
    expect(document.body.textContent).not.toContain("secret-file");
    await page.screenshot({
      path: `${captures}/download-open-error-${width}.png`,
    });
    await reveal.click();
    expect(port).toHaveBeenLastCalledWith({ action: "reveal", id: "local-save" });
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
    await expect.element(page.getByText("Download complete", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    expect(useDownloadStore.getState().downloads.size).toBe(0);
  });
}

test("saved completion survives the former timer; older preloads and browser handoffs expose no file actions", async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("ambleDesktop", {});
  vi.useFakeTimers();
  show(completed());
  flushSync(() => vi.advanceTimersByTime(10_000));
  expect(useDownloadStore.getState().downloads.has("completed")).toBe(true);
  vi.useRealTimers();
  await expect.element(page.getByText("Download complete", { exact: true })).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Open", exact: true }))
    .not.toBeInTheDocument();
  vi.stubGlobal("ambleDesktop", { fileDownloadActions: vi.fn() });
  show({ ...completed(), localFileId: undefined });
  await expect
    .element(page.getByRole("button", { name: "Open", exact: true }))
    .not.toBeInTheDocument();
  vi.useFakeTimers();
  show({ ...completed(), status: "handed-off" });
  flushSync(() => vi.advanceTimersByTime(3100));
  expect(useDownloadStore.getState().downloads.size).toBe(0);
});

test("busy file actions prevent duplicates and cannot change the next download", async () => {
  await i18n.changeLanguage("en");
  let reject!: (error: Error) => void;
  const port = vi.fn(() => new Promise<void>((_done, fail) => (reject = fail)));
  vi.stubGlobal("ambleDesktop", { fileDownloadActions: port });
  show(completed(), { ...completed("second", "local-second"), fileName: "another-report.xlsx" });
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect.element(page.getByRole("button", { name: "Open", exact: true })).toBeDisabled();
  await expect
    .element(page.getByRole("button", { name: "Show in folder", exact: true }))
    .toBeDisabled();
  expect(port).toHaveBeenCalledTimes(1);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect.element(page.getByText("another-report.xlsx", { exact: true })).toBeVisible();
  reject(new Error("private failure"));
  await expect.element(page.getByRole("button", { name: "Open", exact: true })).not.toBeDisabled();
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  expect(useDownloadStore.getState().activeDownloadId).toBe("second");
});

test("starting transfers only offer cancellation when supported", async () => {
  await i18n.changeLanguage("en");
  showDownload({ ...download, progress: undefined, cancellable: false });
  await expect.element(page.getByText("Starting...")).toBeVisible();
  await expect.element(page.getByRole("button")).not.toBeInTheDocument();
  await expect
    .element(page.getByRole("progressbar", { name: download.fileName }))
    .not.toBeInTheDocument();
});

for (const status of ["cancelled", "handed-off"] as const)
  test(`${status} retains automatic dismissal`, async () => {
    vi.useFakeTimers();
    showDownload({ ...download, status });
    expect(useDownloadStore.getState().activeDownloadId).toBe("save");
    flushSync(() => vi.advanceTimersByTime(2999));
    expect(useDownloadStore.getState().activeDownloadId).toBe("save");
    flushSync(() => vi.advanceTimersByTime(1));
    expect(useDownloadStore.getState().activeDownloadId).toBeNull();
  });

test("errors remain available until explicitly closed", async () => {
  await i18n.changeLanguage("en");
  vi.useFakeTimers();
  showDownload({ ...download, status: "error", message: "Download failed (DOWNLOAD_DENIED)" });
  flushSync(() => vi.advanceTimersByTime(10000));
  expect(useDownloadStore.getState().activeDownloadId).toBe("save");
  vi.useRealTimers();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  expect(useDownloadStore.getState().activeDownloadId).toBeNull();
});
