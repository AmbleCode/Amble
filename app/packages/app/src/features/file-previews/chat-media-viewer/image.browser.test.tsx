import { flushSync } from "react-dom";
import { createRegistriesRoot } from "@/core-actions/testing";
import { createElement, type ElementType, type ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { FileReadResult } from "@getpaseo/client/internal/daemon-client";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
import { WindowLayoutProvider } from "@/window-layout";
import {
  useHasWindowChromeObstruction,
  WindowChromeRootRegion,
  WindowChromeSafeArea,
} from "@/utils/desktop-window";
import { ChatMediaViewerHost } from "./viewer";
import { useChatMediaViewerStore } from "./store";

const fixture = vi.hoisted(() => ({
  readFile: vi.fn<() => Promise<FileReadResult>>(),
  mode: "dark",
  // Images are read through the revision check, which a first read answers with the whole file.
  client: {
    async readFileConditional(cwd: string, path: string) {
      const file = await (fixture.readFile as (...args: string[]) => Promise<object>)(cwd, path);
      return { status: "modified", ...file };
    },
  },
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [],
  useHostRuntimeClient: () => null,
  getHostRuntimeStore: () => ({ getSnapshot: () => null }),
  useHostRuntimeIsConnected: () => true,
  isHostRuntimeConnected: () => true,
  useHostRuntimeConnectionStatus: () => "online",
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/stores/session-store")>()),
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({ sessions: { "windows-host": { client: fixture.client } } }),
}));
vi.mock("@/features/file-previews/local-video-preview", () => ({
  isAudioFilePath: () => false,
  isImageFilePath: () => false,
  isVideoFilePath: () => false,
  LocalVideoViewer: () => null,
  useLocalVideoSource: () => ({ status: "blocked" }),
}));
vi.mock("@/features/preview-lifecycle/preview-idle", () => ({
  IdlePreview: ({ children }: { children: ReactNode }) => children,
  HostIdlePreview: ({ children }: { children: ReactNode }) => children,
  HostPreviewIdleSettingsObserver: () => null,
  useClientPreviewInactivityRoute: () => null,
}));
// Spies, not a factory: a factory that loads the real module waits on itself through its import
// cycle with window-layout, and the file never starts.
vi.mock("@/utils/desktop-window", { spy: true });
vi.mocked(WindowChromeRootRegion).mockImplementation(({ children }) => children as never);
vi.mocked(WindowChromeSafeArea).mockImplementation(({ children }) => children as never);
vi.mocked(useHasWindowChromeObstruction).mockReturnValue(false);
vi.mock("react-native-safe-area-context", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }),
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  return {
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    withUnistyles: (Component: ElementType) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
        return createElement(Component, { ...props, ...uniProps?.(theme) });
      },
    useUnistyles: () => ({
      theme: fixture.mode === "dark" ? darkTheme : lightTheme,
      rt: { breakpoint: window.innerWidth < 768 ? "xs" : "lg" },
    }),
    StyleSheet: {
      create: (styles: Record<string, unknown> | ((theme: Theme) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof styles === "function"
                ? styles(fixture.mode === "dark" ? darkTheme : lightTheme)
                : styles)[key],
          },
        ),
    },
  };
});

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const stop of cleanup.splice(0).toReversed()) stop();
  useChatMediaViewerStore.getState().close();
  fixture.readFile.mockReset();
});

async function imageResult(path: string): Promise<FileReadResult> {
  const canvas = document.createElement("canvas");
  canvas.width = 390;
  canvas.height = 844;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#151718";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#fafafa";
  context.font = "24px sans-serif";
  context.fillText("Linked image preview", 28, 70);
  context.fillText("Top", 28, 130);
  context.fillText("Bottom", 28, 800);
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((value) => resolve(value!)));
  return {
    kind: "image",
    path,
    mime: "image/png",
    size: blob.size,
    modifiedAt: "2026-10-18T10:00:00Z",
    bytes: new Uint8Array(await blob.arrayBuffer()),
  };
}

async function openImage(name: string) {
  await i18n.changeLanguage("en");
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  cleanup.push(() => {
    flushSync(() => root.unmount());
    container.remove();
  });
  const path = `C:/project/output/${name}.png`;
  useChatMediaViewerStore.getState().open({
    serverId: "windows-host",
    workspaceRoot: "C:/project",
    path,
    kind: "image",
    label: `${name}.png`,
  });
  flushSync(() =>
    root.render(
      <WindowLayoutProvider>
        <ChatMediaViewerHost />
      </WindowLayoutProvider>,
    ),
  );
  await expect.element(page.getByTestId("chat-media-close")).toBeVisible();
  return document.querySelector('[aria-modal="true"]');
}

for (const [mode, width, height] of [
  ["dark", 390, 844],
  ["light", 1200, 800],
] as const) {
  test(`linked Windows PNG decodes and closes through one presentation at ${width}px`, async () => {
    fixture.mode = mode;
    await page.viewport(width, height);
    let finishRead!: (file: FileReadResult) => void;
    fixture.readFile.mockReturnValue(new Promise((resolve) => (finishRead = resolve)));
    const modal = await openImage(`picker-${mode}`);
    expect(modal).not.toBeNull();
    await expect.element(page.getByTestId("chat-media-loading")).toBeVisible();
    finishRead(await imageResult(`C:/project/output/picker-${mode}.png`));
    await expect.element(page.getByTestId("attachment-lightbox")).toBeVisible();
    expect(document.querySelector('[aria-modal="true"]')).toBe(modal);
    expect(fixture.readFile).toHaveBeenCalledWith("C:/project", `output/picker-${mode}.png`);
    // The lightbox can be visible a frame before its image element exists.
    await expect
      .poll(
        () =>
          document.querySelector<HTMLImageElement>('[data-testid="attachment-lightbox-image"] img')
            ?.naturalWidth,
      )
      .toBe(390);
    const close = page.getByTestId("attachment-lightbox-close");
    await page.getByTestId("attachment-lightbox-canvas").hover();
    await expect.element(close).toBeVisible();
    const box = close.element().getBoundingClientRect();
    expect(box.top).toBeGreaterThanOrEqual(59);
    expect(box.right).toBeLessThanOrEqual(width);
    expect(box.bottom).toBeLessThanOrEqual(height - 34);
    await page.screenshot({
      path: `../../../../output/iphone-chat-image-lockout-20261018/image-${mode}-${width}.png`,
    });
    await close.click();
    await expect.poll(() => useChatMediaViewerStore.getState().request).toBeNull();
    await expect.poll(() => document.querySelector('[aria-modal="true"]')).toBeNull();
  });
}

test("a failed file read can retry and close without replacing the presentation", async () => {
  fixture.mode = "dark";
  await page.viewport(390, 844);
  fixture.readFile.mockRejectedValue(new Error("File unavailable"));
  const modal = await openImage("retry");
  await expect.element(page.getByTestId("chat-media-message")).toBeVisible();
  expect(document.querySelector('[aria-modal="true"]')).toBe(modal);
  fixture.readFile.mockResolvedValue(await imageResult("C:/project/output/retry.png"));
  await page.getByTestId("chat-media-retry").click();
  await expect.element(page.getByTestId("attachment-lightbox")).toBeVisible();
  expect(document.querySelector('[aria-modal="true"]')).toBe(modal);
  await page.getByTestId("attachment-lightbox-backdrop").click({ position: { x: 2, y: 2 } });
  await expect.poll(() => useChatMediaViewerStore.getState().request).toBeNull();
});
