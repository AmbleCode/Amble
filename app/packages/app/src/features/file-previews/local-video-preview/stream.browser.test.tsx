import { afterEach, expect, test, vi } from "vitest";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { page } from "vitest/browser";
import { LocalVideoViewer } from "./viewer.web";
import { exposeVideoStream } from "./stream-platform.web";
import type { VideoStreamSource } from "./stream-source";
import type { Theme } from "@/styles/theme";
const appearance = vi.hoisted(() => ({ mode: "dark" }));
// The browser harness stubs native SVG; render the same Lucide paths through its web package.
vi.mock("lucide-react-native", async () => await import("lucide-react"));

vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: Record<string, unknown> | ((theme: Theme) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof styles === "function"
                ? styles(appearance.mode === "dark" ? darkTheme : lightTheme)
                : styles)[key],
          },
        ),
    },
  };
});

const close: (() => void)[] = [];
const engine = navigator.userAgent.includes("Chrome") ? "chromium" : "webkit";
afterEach(() => {
  for (const cleanup of close.splice(0).toReversed()) cleanup();
  appearance.mode = "dark";
});

test("the worker player remains script-free on WebKit and denies an unrelated frame", async () => {
  const abort = new AbortController();
  const read = vi.fn(async (_offset: number, length: number) => new Uint8Array(length));
  const exposed = await exposeVideoStream(
    { size: 100, mimeType: "video/mp4", read, close() {} },
    abort.signal,
  );
  const frame = document.createElement("iframe");
  frame.sandbox.add("allow-same-origin", "allow-scripts");
  frame.src = exposed.uri;
  document.body.appendChild(frame);
  close.push(() => {
    abort.abort();
    exposed.close();
    frame.remove();
  });
  await expect
    .poll(() => frame.contentDocument?.querySelector("video"), { timeout: 10_000 })
    .toBeTruthy();
  const playerDocument = frame.contentDocument!;
  const injected = playerDocument.createElement("script");
  injected.textContent = "document.documentElement.dataset.executed='yes'";
  playerDocument.body.appendChild(injected);
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(playerDocument.documentElement.dataset.executed).toBeUndefined();
  // Navigation itself is allowed, but this unrelated viewer must receive no source bytes.
  const before = read.mock.calls.length;
  const unrelated = document.createElement("iframe");
  unrelated.src = exposed.uri.replace("/player/", "/video/");
  document.body.appendChild(unrelated);
  close.push(() => unrelated.remove());
  await expect.poll(() => unrelated.contentDocument?.URL).toBe(unrelated.src);
  await expect.poll(() => unrelated.contentDocument?.readyState).toBe("complete");
  expect(unrelated.contentDocument!.querySelector("video")).toBeNull();
  expect(read.mock.calls.length).toBe(before);
});

test("desktop video controls retain playback and fit compact panes in both themes", async () => {
  const bytes = await recordedVideo();
  const uri = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "video/mp4" }));
  close.push(() => URL.revokeObjectURL(uri));
  const container = document.createElement("div");
  container.style.cssText = "width:100%;height:300px";
  document.body.appendChild(container);
  const root = createRoot(container);
  close.push(() => {
    root.unmount();
    container.remove();
  });
  const label = "A long descriptive filename for a video from the selected LAN computer.mp4";
  flushSync(() => root.render(<LocalVideoViewer uri={uri} label={label} />));
  const video = container.querySelector("video")!;
  await expect.poll(() => video.readyState >= 2 || Boolean(video.error)).toBe(true);
  expect(video.error, "the test browser must decode the shared MP4 fixture").toBeNull();
  await page.getByTestId("local-video-controls-play").click();
  await expect.poll(() => video.readyState).toBeGreaterThanOrEqual(2);
  await expect.poll(() => video.currentTime).toBeGreaterThan(0);
  await page.getByTestId("local-video-controls-play").click();
  await page.getByTestId("local-video-controls-mute").click();
  expect(video.muted).toBe(true);
  for (const mode of ["dark", "light"]) {
    appearance.mode = mode;
    for (const width of [1200, 320]) {
      await page.viewport(width, 600);
      flushSync(() => root.render(<LocalVideoViewer uri={uri} label={label} />));
      const bound = container.getBoundingClientRect();
      for (const action of container.querySelectorAll("[role=button],input")) {
        const box = action.getBoundingClientRect();
        expect(box.right).toBeLessThanOrEqual(bound.right + 1);
        expect(box.left).toBeGreaterThanOrEqual(bound.left - 1);
      }
      expect(video.muted).toBe(true);
      await page.screenshot({
        path: `../../../../.vitest-screenshots/lan-video-${engine}-controls-${mode}-${width}.png`,
      });
    }
  }
}, 30_000);
async function recordedVideo() {
  const response = await fetch(new URL("./fixtures/lan-clip.mp4", import.meta.url));
  expect(response.ok).toBe(true);
  return new Uint8Array(await response.arrayBuffer());
}
test("the browser plays a real video through the worker with no LAN HTTP request", async () => {
  const bytes = await recordedVideo();
  const reads: number[] = [];
  const abort = new AbortController();
  const source: VideoStreamSource = {
    size: bytes.length,
    mimeType: "video/mp4",
    read: async (offset, length) => {
      reads.push(length);
      return bytes.slice(offset, offset + length);
    },
    close() {},
  };
  const exposed = await exposeVideoStream(source, abort.signal);
  close.push(() => {
    abort.abort();
    exposed.close();
  });
  const container = document.createElement("div");
  container.style.cssText = "width:100%;height:300px";
  document.body.appendChild(container);
  const root = createRoot(container);
  close.push(() => {
    root.unmount();
    container.remove();
  });
  flushSync(() =>
    root.render(
      <LocalVideoViewer uri={exposed.uri} label="LAN clip with a long descriptive filename.mp4" />,
    ),
  );
  const frame = document.querySelector<HTMLIFrameElement>(`iframe[src="${exposed.uri}"]`)!;
  await expect.poll(() => frame.contentDocument?.URL, { timeout: 15_000 }).toBe(exposed.uri);
  await expect.poll(() => frame.contentDocument?.querySelector("video")).toBeTruthy();
  const video = frame.contentDocument!.querySelector("video")!;
  video.muted = true;
  await video.play();
  await expect.poll(() => video.readyState).toBeGreaterThanOrEqual(2);
  await expect.poll(() => video.currentTime, { timeout: 5000 }).toBeGreaterThan(0);
  expect(reads.length).toBeGreaterThan(0);
  expect(Math.max(...reads)).toBeLessThanOrEqual(192 * 1024);
  video.pause();
  video.currentTime = 3;
  await expect.poll(() => video.seeking).toBe(false);
  expect(video.currentTime).toBeCloseTo(3, 1);
  video.currentTime = 1;
  await expect.poll(() => video.seeking).toBe(false);
  expect(video.currentTime).toBeCloseTo(1, 1);
  for (const width of [1200, 390]) {
    await page.viewport(width, 600);
    await page.screenshot({
      path: `../../../../.vitest-screenshots/lan-video-${engine}-${width}.png`,
    });
  }
}, 30_000);
test("the scoped player shows codec recovery at compact and desktop sizes", async () => {
  const read: [number, number][] = [];
  const abort = new AbortController();
  const source: VideoStreamSource = {
    size: 8_000_000,
    mimeType: "video/mp4",
    read: async (offset, length) => {
      read.push([offset, length]);
      return new Uint8Array(length);
    },
    close() {},
  };
  const exposed = await exposeVideoStream(source, abort.signal);
  close.push(() => {
    abort.abort();
    exposed.close();
  });
  const container = document.createElement("div");
  container.style.cssText = "width:100%;height:300px";
  document.body.appendChild(container);
  const root = createRoot(container);
  close.push(() => {
    root.unmount();
    container.remove();
  });
  flushSync(() =>
    root.render(<LocalVideoViewer uri={exposed.uri} label="Unsupported LAN clip.mp4" />),
  );
  const frame = container.querySelector("iframe")!;
  await expect
    .poll(() => frame.contentDocument?.URL === exposed.uri, { timeout: 10_000 })
    .toBe(true);
  const url = exposed.uri.replace("/player/", "/video/");
  await expect.poll(() => frame.contentDocument?.querySelector("video")).toBeTruthy();
  const video = frame.contentDocument!.querySelector("video")!;
  video.muted = true;
  await video.play().catch(() => {});
  // The worker's narrow scope does not intercept requests from the owning app page.
  expect((await fetch(url)).status).toBe(404);
  await expect.element(page.getByRole("alert")).toBeVisible();
  expect(container.textContent).toContain("VIDEO_PLAYBACK_FAILED");
  expect(read.length).toBeGreaterThan(0);
  expect(Math.max(...read.map(([, length]) => length))).toBeLessThanOrEqual(192 * 1024);
  for (const width of [1200, 320]) {
    await page.viewport(width, 600);
    await page.screenshot({
      path: `../../../../.vitest-screenshots/lan-video-${engine}-error-${width}.png`,
    });
  }
}, 30_000);
