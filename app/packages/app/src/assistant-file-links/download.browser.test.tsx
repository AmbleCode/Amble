import { createElement, type ElementType } from "react";
import { flushSync } from "react-dom";
import { createRegistriesRoot } from "@/core-actions/testing";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { useDownloadStore } from "@/stores/download-store";
import { resolveFilePreviewReadTarget } from "@/file-explorer/preview-target";
import type { DesktopOpenTarget } from "@/workspace/desktop-open-targets";
import type { ToastApi } from "@/components/toast-host";
import { AssistantMarkdownLink } from "./link";
import { AssistantFileLinkResolverProvider } from "./provider";

const downloads = vi.hoisted(() => ({ download: vi.fn(), scope: vi.fn() }));
const desktop = vi.hoisted(() => ({
  local: false,
  targets: [] as DesktopOpenTarget[],
  open: vi.fn(),
}));
vi.mock("@/hooks/use-file-download", () => ({
  useFileDownload: (scope: unknown) => {
    downloads.scope(scope);
    return downloads.download;
  },
}));
vi.mock("@/hooks/use-is-local-daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-is-local-daemon")>()),
  useIsLocalDaemon: () => desktop.local,
}));
vi.mock("@/desktop/host", async () => ({
  ...(await vi.importActual("@/desktop/host")),
  getDesktopHost: () => ({
    editor: { listTargets: async () => desktop.targets, openTarget: desktop.open },
  }),
}));
vi.mock("@/workspace/desktop-open-targets", async () => ({
  ...(await vi.importActual("@/workspace/desktop-open-targets")),
  useDesktopOpenTargets: () => ({ targets: desktop.targets, isAvailable: desktop.local }),
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("expo-file-system", () => ({ File: vi.fn(), Paths: {} }));
vi.mock("expo-file-system/legacy", () => ({}));
vi.mock("expo-sharing", () => ({}));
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
vi.mock("react-native-svg", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-native-svg")>()),
  default: (props: Record<string, unknown>) => createElement("svg", props),
  Svg: (props: Record<string, unknown>) => createElement("svg", props),
  Path: (props: Record<string, unknown>) => createElement("path", props),
  Rect: (props: Record<string, unknown>) => createElement("rect", props),
  Line: (props: Record<string, unknown>) => createElement("line", props),
  Polyline: (props: Record<string, unknown>) => createElement("polyline", props),
}));

const container = document.createElement("div");
document.body.append(container);
const root = createRegistriesRoot(container);
const queryClient = new QueryClient();
const source = {
  href: "C:/Projects/Demo/output/holiday-video-with-a-long-name.mp4",
  text: "holiday-video-with-a-long-name.mp4",
};
const style = { color: "#8ab4f8" };
const external = {
  href: "/C:/Users/user/Downloads/Amble-v0.1.7-test-3a9edf3f/Amble-Foundation-Setup-0.1.7-x64.exe",
  text: "Windows test installer",
};

function createToast(show: ToastApi["show"]): ToastApi {
  return { show, copied: vi.fn(), error: vi.fn() };
}

afterEach(async () => {
  flushSync(() => root.render(null));
  downloads.download.mockReset();
  desktop.local = false;
  desktop.targets = [];
  desktop.open.mockReset();
  useDownloadStore.setState({ downloads: new Map(), activeDownloadId: null });
  vi.restoreAllMocks();
  // A closed menu stays in the page while it animates out; the next case must not see it.
  await expect
    .poll(() => document.querySelectorAll('[data-testid^="assistant-file-link-"]').length, {
      timeout: 5_000,
    })
    .toBe(0);
});
afterAll(() => {
  root.unmount();
  container.remove();
  queryClient.clear();
});

for (const width of [390, 1200]) {
  test(`external Windows chat links open and download at ${width}px`, async () => {
    const { darkTheme } = await import("@/styles/theme");
    document.body.style.background = darkTheme.colors.surface1;
    await i18n.changeLanguage("en");
    await page.viewport(width, 800);
    const workspaceRoot = "C:/Users/user/Documents/GitHub/AmbleCode";
    const absolutePath = external.href.slice(1);
    const openFile = vi.fn();
    const showError = vi.fn();
    const toast = createToast(showError);
    desktop.local = true;
    desktop.targets = [
      {
        id: "system-default",
        label: "Default application",
        kind: "editor",
        icon: { kind: "symbol", name: "application" },
      },
    ];
    flushSync(() =>
      root.render(
        <QueryClientProvider client={queryClient}>
          <AssistantFileLinkResolverProvider
            serverId="pc"
            workspaceRoot={workspaceRoot}
            onOpenWorkspaceFile={openFile}
            toast={toast}
          >
            <AssistantMarkdownLink source={external} style={style}>
              {external.text}
            </AssistantMarkdownLink>
          </AssistantFileLinkResolverProvider>
        </QueryClientProvider>,
      ),
    );
    await page.getByRole("link", { name: external.text }).first().click();
    expect(openFile).toHaveBeenCalledOnce();
    expect(
      resolveFilePreviewReadTarget({ path: openFile.mock.calls[0][0].path, workspaceRoot }),
    ).toEqual({ cwd: "C:/", path: absolutePath });

    const openMenu = () =>
      container
        .querySelector("a")!
        .dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 100, clientY: 30 }));
    openMenu();
    const defaultApplication = page.getByTestId("assistant-file-link-open-with-default");
    await expect.element(defaultApplication).toBeVisible();
    await page.getByTestId("assistant-file-link-download").click();
    expect(downloads.scope).toHaveBeenLastCalledWith({ serverId: "pc", workspaceRoot: "C:/" });
    expect(downloads.download).toHaveBeenCalledWith({
      path: absolutePath,
      fileName: "Amble-Foundation-Setup-0.1.7-x64.exe",
    });
    // The menu just used is still closing; open the next one once it has gone.
    await expect.poll(() => defaultApplication.elements().length).toBe(0);
    openMenu();
    await defaultApplication.click();
    expect(desktop.open).toHaveBeenCalledExactlyOnceWith({
      editorId: "system-default",
      workspacePath: workspaceRoot,
      filePath: absolutePath,
    });
    expect(showError).not.toHaveBeenCalled();

    desktop.open.mockRejectedValueOnce(
      new Error(
        "Error invoking remote method 'paseo:editor:openTarget': Error: Path does not exist: " +
          external.href,
      ),
    );
    // The menu just used is still closing; open the next one once it has gone.
    await expect.poll(() => defaultApplication.elements().length).toBe(0);
    openMenu();
    await defaultApplication.click();
    await expect
      .poll(() => showError.mock.calls)
      .toEqual([
        ["Couldn't open the file in its default app (DESKTOP_OPEN_FAILED)", { variant: "error" }],
      ]);
  });

  test(`chat file download is reachable at ${width}px with existing actions retained`, async () => {
    const { darkTheme } = await import("@/styles/theme");
    document.body.style.background = darkTheme.colors.surface1;
    await i18n.changeLanguage("en");
    await page.viewport(width, 800);
    flushSync(() =>
      root.render(
        <QueryClientProvider client={queryClient}>
          <AssistantFileLinkResolverProvider serverId="pc" workspaceRoot="C:/Projects/Demo">
            <AssistantMarkdownLink source={source} style={style}>
              {source.text}
            </AssistantMarkdownLink>
          </AssistantFileLinkResolverProvider>
        </QueryClientProvider>,
      ),
    );
    container.querySelector("a")!.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        clientX: 100,
        clientY: 30,
      }),
    );
    const download = page.getByTestId("assistant-file-link-download");
    await expect.element(download).toBeVisible();
    await expect.element(page.getByTestId("assistant-file-link-open-file")).toBeVisible();
    await expect.element(page.getByTestId("assistant-file-link-copy-path")).toBeVisible();
    expect(downloads.download).not.toHaveBeenCalled();
    // Allow the entering animation to be scheduled before observing its settled state.
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    await expect
      .poll(() => {
        let opacity = 1;
        for (let node: Element | null = download.element(); node; node = node.parentElement) {
          opacity *= Number(getComputedStyle(node).opacity);
        }
        return opacity;
      })
      .toBe(1);
    await expect
      .poll(
        () =>
          document.getAnimations().filter((animation) => animation.playState === "running").length,
      )
      .toBe(0);
    await page.screenshot({ path: `../../../.vitest-screenshots/chat-file-download-${width}.png` });
    await download.click();
    expect(downloads.download).toHaveBeenCalledWith({
      fileName: "holiday-video-with-a-long-name.mp4",
      path: "output/holiday-video-with-a-long-name.mp4",
    });
    expect(downloads.scope).toHaveBeenLastCalledWith({
      serverId: "pc",
      workspaceRoot: "C:/Projects/Demo",
    });
  });
}

test("a relay download tap opens a warning popup without adding text beside the action", async () => {
  await i18n.changeLanguage("en");
  await page.viewport(390, 800);
  const warning = vi.spyOn(window, "alert").mockImplementation(() => {});
  const requestToken = vi.fn();
  downloads.download.mockImplementation(() =>
    useDownloadStore.getState().startDownload({
      serverId: "pc",
      scopeId: "C:/Projects/Demo",
      path: "output/holiday-video-with-a-long-name.mp4",
      fileName: source.text,
      daemonProfile: undefined,
      getConnectionRoute: () => ({ type: "relay", endpoint: "relay.example" }),
      requestFileDownloadToken: requestToken,
    }),
  );
  flushSync(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <AssistantFileLinkResolverProvider serverId="pc" workspaceRoot="C:/Projects/Demo">
          <AssistantMarkdownLink source={source} style={style}>
            {source.text}
          </AssistantMarkdownLink>
        </AssistantFileLinkResolverProvider>
      </QueryClientProvider>,
    ),
  );
  container.querySelector("a")!.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      clientX: 100,
      clientY: 30,
    }),
  );
  await expect.element(page.getByTestId("assistant-file-link-download")).toBeVisible();
  expect(document.body.textContent).not.toContain(
    "Update the sending computer for relay downloads",
  );
  expect(warning).not.toHaveBeenCalled();
  await page.getByTestId("assistant-file-link-download").click();
  expect(warning).toHaveBeenCalledExactlyOnceWith(
    "Update the sending computer for relay downloads\n\nUpdate Amble on the sending computer to download over this connection. Older hosts support direct downloads only. (DOWNLOAD_HOST_UPDATE_REQUIRED)",
  );
  expect(requestToken).not.toHaveBeenCalled();
  expect(useDownloadStore.getState().downloads.size).toBe(0);
});
