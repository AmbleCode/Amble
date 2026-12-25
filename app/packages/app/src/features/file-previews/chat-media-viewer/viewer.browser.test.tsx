import { flushSync } from "react-dom";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
import { ChatMediaViewerHost } from "./viewer";
import { useChatMediaViewerStore } from "./store";

const fixture = vi.hoisted(() => ({ uri: "", mode: "dark", native: false }));
const nativeFixtureStyles = vi.hoisted(() => ({
  container: { flex: 1, overflow: "hidden" } as const,
  leaf: { flex: 1 },
  frame: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    border: 0,
  } as const,
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHosts: () => [],
  useHostRuntimeClient: () => null,
  useHostRuntimeSnapshot: () => null,
  getHostRuntimeStore: () => ({ getSnapshot: () => null }),
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeConnectionStatus: () => "online",
}));
vi.mock("@/components/attachment-lightbox", () => ({ AttachmentLightbox: () => null }));
vi.mock("@/assistant-image/use-assistant-image", () => ({ useAssistantImage: () => null }));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/stores/session-store")>()),
  useSessionStore: (select: (state: { sessions: object }) => unknown) => select({ sessions: {} }),
}));
// Substitute acquisition only: exercise the actual modal, video element and controls.
vi.mock("@/features/file-previews/local-video-preview", async () => {
  const web = await import("../local-video-preview/viewer.web");
  const native = await vi.importActual<typeof import("../local-video-preview/viewer")>(
    "../local-video-preview/viewer.tsx",
  );
  return {
    isAudioFilePath: () => false,
    isImageFilePath: () => false,
    isVideoFilePath: () => false,
    LocalVideoViewer: (props: { uri: string; label: string }) =>
      fixture.native ? <native.LocalVideoViewer {...props} /> : <web.LocalVideoViewer {...props} />,
    useLocalVideoSource: () => ({ status: "ready", uri: fixture.uri }),
  };
});
vi.mock("react-native-webview", async () => {
  const { View } = await import("react-native");
  return {
    // Match the installed native WebView's flex-only outer container and leaf.
    // The document is absolute, so HTML cannot supply a missing native width.
    // This is a browser layout fixture, not UIKit or physical-device evidence.
    WebView: ({ source, style }: { source: { html: string }; style: object }) => (
      <View style={nativeFixtureStyles.container}>
        <View style={[nativeFixtureStyles.leaf, style]}>
          <iframe
            title="Native video viewport fixture"
            sandbox="allow-same-origin"
            srcDoc={source.html}
            style={nativeFixtureStyles.frame}
          />
        </View>
      </View>
    ),
  };
});
vi.mock("react-native-unistyles", async (importOriginal) => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  return {
    ...(await importOriginal<object>()),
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
  fixture.native = false;
});

test("the native player has a visible viewport inside centered mobile chat content", async () => {
  fixture.native = true;
  fixture.mode = "dark";
  fixture.uri = await makeVideo(1080, 1920);
  await i18n.changeLanguage("en");
  await page.viewport(390, 700);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  cleanup.push(() => {
    flushSync(() => root.unmount());
    container.remove();
  });
  useChatMediaViewerStore.getState().open({
    serverId: "server",
    workspaceRoot: "/project",
    path: "output/portrait-video.mp4",
    kind: "video",
    label: "Amble-Android-Release.mp4",
  });
  flushSync(() => root.render(<ChatMediaViewerHost />));
  const frame = document.querySelector<HTMLIFrameElement>("iframe")!;
  await expect.poll(() => frame.contentDocument?.querySelector("video")?.videoWidth).toBe(1080);
  for (const [width, height] of [
    [390, 700],
    [844, 390],
    [320, 480],
  ]) {
    await page.viewport(width, height);
    await expect.poll(() => frame.getBoundingClientRect().width).toBeGreaterThanOrEqual(width - 64);
    await expect
      .poll(() => {
        const bounds = frame.getBoundingClientRect();
        const close = document
          .querySelector('[data-testid="chat-media-close"]')!
          .getBoundingClientRect();
        return (
          bounds.width >= width - 64 &&
          bounds.height > 100 &&
          bounds.top >= close.bottom &&
          bounds.bottom <= height
        );
      })
      .toBe(true);
  }
  await page.screenshot({
    path: "../../../../output/mobile-chat-video-fix-20261022/native-layout-browser-fixture.png",
  });
  await page.getByTestId("chat-media-close").click();
  await expect.poll(() => document.querySelector("iframe")).toBeNull();
});

async function makeVideo(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#10324a";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#ffffff";
  context.font = `${Math.round(width / 16)}px sans-serif`;
  context.textAlign = "center";
  context.fillText("Top of video", width / 2, height / 10);
  context.fillText(`${width} × ${height}`, width / 2, height / 2);
  context.fillText("Bottom of video", width / 2, height * 0.9);
  const stream = canvas.captureStream(0);
  const captureTrack = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
  const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8" });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => chunks.push(event.data);
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  recorder.start();
  for (let frame = 0; frame < 5; frame++) {
    context.fillStyle = frame % 2 ? "#10324a" : "#ffffff";
    context.fillRect(0, height - 4, width, 4);
    captureTrack.requestFrame();
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  recorder.stop();
  await stopped;
  for (const track of stream.getTracks()) track.stop();
  const uri = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }));
  cleanup.push(() => URL.revokeObjectURL(uri));
  return uri;
}

for (const mode of ["dark", "light"]) {
  for (const [shape, dimensions] of [
    ["portrait", [1080, 1920]],
    ["landscape", [3840, 2160]],
  ] as const) {
    test(`large ${shape} chat videos fit the screen with reachable controls in ${mode}`, async () => {
      fixture.mode = mode;
      fixture.uri = await makeVideo(dimensions[0], dimensions[1]);
      await i18n.changeLanguage("en");
      await page.viewport(1200, 800);
      const container = document.createElement("div");
      document.body.append(container);
      const root = createRegistriesRoot(container);
      cleanup.push(() => {
        flushSync(() => root.unmount());
        container.remove();
      });
      useChatMediaViewerStore.getState().open({
        serverId: "server",
        workspaceRoot: "/project",
        path: "output/large-video.webm",
        kind: "video",
        label: "A large video with a long descriptive filename from the selected project.webm",
      });
      flushSync(() => root.render(<ChatMediaViewerHost />));
      const video = document.querySelector("video")!;
      // Reading a 4K video can take more than the default second on a busy machine.
      await expect.poll(() => video.videoWidth, { timeout: 15_000 }).toBe(dimensions[0]);
      expect(video.videoHeight).toBe(dimensions[1]);
      video.muted = true;
      video.loop = true;
      await video.play();
      await expect.poll(() => video.currentTime, { timeout: 15_000 }).toBeGreaterThan(0);
      video.pause();
      const position = video.currentTime;

      for (const [width, height] of [
        [1200, 800],
        [390, 700],
        [844, 390],
        [320, 480],
      ]) {
        await page.viewport(width, height);
        await expect
          .poll(() => {
            const bounds = video.getBoundingClientRect();
            const close = document
              .querySelector('[data-testid="chat-media-close"]')!
              .getBoundingClientRect();
            return (
              bounds.height > 0 &&
              bounds.width > 0 &&
              bounds.top >= close.bottom &&
              bounds.bottom <= height &&
              bounds.left >= 0 &&
              bounds.right <= width
            );
          })
          .toBe(true);
        const bounds = video.getBoundingClientRect();
        for (const action of document.querySelectorAll(
          '[data-testid^="local-video-controls"] [role="button"], [data-testid^="local-video-controls"] input',
        )) {
          const box = action.getBoundingClientRect();
          expect(box.top).toBeGreaterThanOrEqual(bounds.top);
          expect(box.bottom).toBeLessThanOrEqual(bounds.bottom + 1);
          expect(box.left).toBeGreaterThanOrEqual(bounds.left - 1);
          expect(box.right).toBeLessThanOrEqual(bounds.right + 1);
        }
        expect(document.querySelector("video")).toBe(video);
        expect(video.currentTime).toBe(position);
        expect(video.muted).toBe(true);
        await page.screenshot({
          path: `../../../../output/chat-video-screen-fit-20261016/${shape}-${mode}-${width}x${height}.png`,
        });
      }
      await page.getByTestId("chat-media-close").click();
      await expect.poll(() => document.querySelector("video")).toBeNull();
      expect(video.paused).toBe(true);
    });
  }
}
