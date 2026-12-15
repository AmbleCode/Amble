import { createElement, type ElementType } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { DOWNLOAD_CHUNK_BYTES } from "@getpaseo/protocol/file-download";
import type { Theme } from "@/styles/theme";
import { AgentArtifactUploadContent } from "./upload-viewer";
import type { DownloadableArtifact } from "./download";

const fixture = vi.hoisted(() => ({
  route: { type: "directTcp" as "directTcp" | "relay", endpoint: "192.168.1.8:6767" },
  media: true,
  denied: false,
  bytes: new Uint8Array(0),
  digest: "",
  mode: "dark",
  token: vi.fn(),
  uploadToken: vi.fn(),
  download: vi.fn(),
  transfer: vi.fn(),
}));

vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("./upload-audio-player", () => ({ UploadAudioPlayer: () => null }));
vi.mock("@/components/markdown/renderer", () => ({ MarkdownRenderer: () => null }));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  getHostRuntimeStore: () => ({ getSnapshot: () => null }),
  useHostRuntimeClient: () => null,
  useHostRuntimeSnapshot: () => null,
  useHosts: () => [],
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeConnectionStatus: () => "online",
}));
vi.mock("@/hooks/use-is-local-daemon", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useIsLocalDaemon: () => false,
}));
vi.mock("@/workspace/desktop-open-targets", () => ({
  useDesktopOpenTargets: () => ({ targets: [], isAvailable: false }),
  openDesktopTarget: vi.fn(),
}));
vi.mock("@/stores/download-store", () => ({
  buildDownloadUrl: () => {
    throw new Error("LAN playback attempted HTTP");
  },
  resolveDaemonDownloadTarget: () => {
    throw new Error("LAN playback guessed an HTTP listener");
  },
  useDownloadStore: (selector: (store: unknown) => unknown) =>
    selector({ startDownload: fixture.download }),
}));
vi.mock("./use-upload-preview", () => ({
  useUploadPreview: ({ enabled }: { enabled: boolean }) => {
    if (enabled) throw new Error("Video bypassed the direct-route gate");
    return { status: "idle" };
  },
}));
vi.mock("@/stores/session-store", async (importOriginal) => {
  const client = {
    isConnected: true,
    getConnectionRoute: () => fixture.route,
    supportsFileMedia: () => fixture.media,
    supportsFileDownloads: () => true,
    requestDownloadToken: fixture.token,
    requestUploadDownloadToken: fixture.uploadToken,
    fileDownload: fixture.transfer,
    subscribeConnectionStatus: (listener: (status: { status: string }) => void) => {
      listener({ status: "connected" });
      return () => {};
    },
  };
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    useSessionStore: (selector: (store: unknown) => unknown) =>
      selector({
        sessions: { server: { client, serverInfo: { features: { uploadDownload: true } } } },
      }),
  };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const theme = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  return {
    useUnistyles: () => ({ theme: theme(), rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme() {} },
    withUnistyles: (Component: ElementType) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return createElement(Component, { ...props, ...uniProps?.(theme()) });
      },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: Record<string, unknown> | ((theme: Theme) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof styles === "function" ? styles(theme()) : styles)[key],
          },
        ),
    },
  };
});

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const stop of cleanup.splice(0).toReversed()) stop();
  vi.clearAllMocks();
  fixture.route = { type: "directTcp", endpoint: "192.168.1.8:6767" };
  fixture.media = true;
  fixture.denied = false;
  fixture.mode = "dark";
});

function artifact(upload: boolean): DownloadableArtifact {
  const common = {
    id: "video",
    label: "Amble business demonstration from the selected computer.mp4",
    mimeType: "video/mp4",
  };
  return upload
    ? { ...common, kind: "file", path: "/uploads/clip.mp4" }
    : { ...common, kind: "generated", cwd: "/repo", path: "clip.mp4", tier: "deliverable" };
}

function mount(file: DownloadableArtifact) {
  const container = document.createElement("div");
  container.style.cssText = "width:100%;max-width:800px;margin:auto;background:#1c2023";
  document.body.appendChild(container);
  const root = createRoot(container);
  const render = (enabled = true) =>
    flushSync(() =>
      root.render(
        <AgentArtifactUploadContent serverId="server" artifact={file} enabled={enabled} />,
      ),
    );
  cleanup.push(() => {
    flushSync(() => root.unmount());
    container.remove();
  });
  render();
  return { container, render };
}

async function prepareVideo() {
  const response = await fetch(
    new URL("../../file-previews/local-video-preview/fixtures/lan-clip.mp4", import.meta.url),
  );
  expect(response.ok).toBe(true);
  fixture.bytes = new Uint8Array(await response.arrayBuffer());
  fixture.digest = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", fixture.bytes)),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  const payload = { token: "once", error: null, mimeType: "video/mp4" };
  fixture.token.mockResolvedValue(payload);
  fixture.uploadToken.mockResolvedValue(payload);
  fixture.transfer.mockImplementation(async (command) => {
    if (command.action === "close") return { status: "closed" };
    if (command.action === "open")
      return fixture.denied
        ? { status: "error", code: "DOWNLOAD_DENIED" }
        : {
            status: "opened",
            transferId: "video",
            fileName: "clip.mp4",
            size: fixture.bytes.length,
            ...(command.media ? { mimeType: "video/mp4" } : {}),
          };
    const end = Math.min(
      fixture.bytes.length,
      command.offset + (command.length ?? DOWNLOAD_CHUNK_BYTES),
    );
    const bytes = fixture.bytes.slice(command.offset, end);
    return {
      status: "chunk",
      transferId: "video",
      offset: command.offset,
      data: btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")),
      ...(command.length === undefined && end === fixture.bytes.length
        ? { sha256: fixture.digest }
        : {}),
    };
  });
}

test.each([true, false])(
  "LAN artifacts play, seek and stop with media transport %s",
  async (media) => {
    fixture.media = media;
    await prepareVideo();
    const file = artifact(!media);
    const view = mount(file);
    await expect.poll(() => view.container.querySelector("iframe")).toBeTruthy();
    const frame = view.container.querySelector("iframe")!;
    await expect
      .poll(() => frame.contentDocument?.querySelector("video"), { timeout: 15_000 })
      .toBeTruthy();
    const video = frame.contentDocument!.querySelector("video")!;
    video.muted = true;
    await video.play();
    await expect.poll(() => video.currentTime).toBeGreaterThan(0);
    video.pause();
    video.currentTime = 3;
    await expect.poll(() => video.seeking).toBe(false);
    expect(video.currentTime).toBeCloseTo(3, 1);
    video.currentTime = 1;
    await expect.poll(() => video.seeking).toBe(false);
    expect(video.currentTime).toBeCloseTo(1, 1);
    expect(fixture.transfer).toHaveBeenCalledWith({
      action: "open",
      token: "once",
      ...(media ? { media: true } : {}),
    });
    expect(media ? fixture.token : fixture.uploadToken).toHaveBeenCalledOnce();
    expect(media ? fixture.uploadToken : fixture.token).not.toHaveBeenCalled();
    for (const mode of ["dark", "light"]) {
      fixture.mode = mode;
      for (const width of [1200, 390]) {
        await page.viewport(width, 600);
        view.container.style.background = mode === "dark" ? "#1c2023" : "#fff";
        view.render();
        await page.screenshot({
          path: `../../../../.vitest-screenshots/artifact-lan-${media}-${mode}-${width}.png`,
        });
      }
    }
    view.render(false);
    expect(view.container.querySelector("iframe")).toBeNull();
    await expect.poll(() => video.paused).toBe(true);
    expect(fixture.transfer).toHaveBeenCalledWith({ action: "close", transferId: "video" });
  },
  30_000,
);

test.each([true, false])(
  "remote video %s requires explicit Download without requesting playback",
  async (upload) => {
    fixture.route = { type: "relay", endpoint: "relay.example:443" };
    const view = mount(artifact(upload));
    await expect
      .poll(() => view.container.textContent)
      .toContain("Download this video to play it over a remote connection");
    expect(fixture.token).not.toHaveBeenCalled();
    expect(fixture.uploadToken).not.toHaveBeenCalled();
    expect(fixture.transfer).not.toHaveBeenCalled();
    expect(view.container.querySelector("iframe,video")).toBeNull();
    await page.getByTestId("agent-artifact-upload-download").click();
    expect(fixture.download).toHaveBeenCalledOnce();
    for (const width of [1200, 390]) {
      await page.viewport(width, 600);
      await page.screenshot({
        path: `../../../../.vitest-screenshots/artifact-remote-${upload}-${width}.png`,
      });
    }
  },
);

test("LAN denial retains a readable error and Download", async () => {
  await prepareVideo();
  fixture.denied = true;
  const view = mount(artifact(false));
  await expect.poll(() => view.container.textContent).toContain("VIDEO_PLAYBACK_FAILED");
  expect(view.container.querySelector("iframe,video")).toBeNull();
  for (const width of [1200, 390]) {
    await page.viewport(width, 600);
    await page.screenshot({
      path: `../../../../.vitest-screenshots/artifact-video-denied-${width}.png`,
    });
  }
  await page.getByTestId("agent-artifact-upload-download").click();
  expect(fixture.download).toHaveBeenCalledOnce();
});
