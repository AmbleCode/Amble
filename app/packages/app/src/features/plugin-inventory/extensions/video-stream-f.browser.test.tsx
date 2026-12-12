import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { VideoEditorPanel } from "../../../../../../extensions/video-editor/client/panel";
import { exportComposition } from "../../../../../../extensions/video-editor/client/export/render-export";
import { darkTheme, lightTheme } from "@/styles/theme";
import { toPluginTheme } from "@/plugins/theme";
import { storedAssetUrls } from "./video-asset-urls.test-support";

const openScreen = () => undefined;

// Stream F: media bin, recording, drag and drop, projects, history and the export dialog,
// rendered by the real panel in Chromium with the RPC layer mocked.

const fixture = vi.hoisted(() => ({
  handlers: {} as Record<string, (input: unknown) => unknown>,
  calls: [] as Array<{ name: string; input: unknown }>,
}));

vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@amble/plugin/client", () => ({
  useRpc: (contract: { name: string }) => async (input: unknown) => {
    fixture.calls.push({ name: contract.name, input });
    const handler = fixture.handlers[contract.name];
    if (!handler) throw new Error(`UNMOCKED_RPC ${contract.name}`);
    return handler(input);
  },
  useWorkspace: (_id: string, select: (item: unknown) => unknown) =>
    select({ projectId: "project-1", name: "Launch video", archivingAt: null }),
  usePaseo: () => ({}),
}));
vi.mock("@amble/plugin/client/react-native", () => ({ copyText: async () => {} }));

const host = { id: "test-host", label: "Test computer" };
const NOW = "2026-11-02T12:00:00.000Z";

function asset(
  id: string,
  name: string,
  kind: "video" | "audio" | "image",
  bytes: number,
  duration: number | null,
) {
  return {
    id,
    kind,
    name,
    mime: kind === "video" ? "video/mp4" : kind === "audio" ? "audio/mpeg" : "image/png",
    bytes,
    duration,
    width: kind === "audio" ? null : 1920,
    height: kind === "audio" ? null : 1080,
    missing: false,
    source: { kind: "store", key: `assets/${id}/${name}` },
  };
}

function snapshot(options: { jobs?: unknown[]; range?: boolean; empty?: boolean } = {}) {
  const document = {
    schemaVersion: 2,
    revision: 7,
    title: options.empty ? "Untitled video" : "Launch teaser",
    width: 1920,
    height: 1080,
    fps: 30,
    background: "#000000",
    updatedAt: NOW,
    assets: options.empty
      ? []
      : [
          asset("a1", "intro-footage.mp4", "video", 18_400_000, 24.5),
          asset("a2", "theme.mp3", "audio", 3_200_000, 60),
          asset("a3", "logo.png", "image", 90_000, null),
          { ...asset("a4", "broll-harbour.mp4", "video", 52_000_000, 93), missing: true },
        ],
    tracks: [
      { id: "V1", kind: "video", name: "Video 1", muted: false, hidden: false },
      { id: "A1", kind: "audio", name: "Audio 1", muted: false, hidden: false },
      { id: "T1", kind: "title", name: "Titles", muted: false, hidden: false },
    ],
    clips: options.empty
      ? []
      : [
          {
            id: "c1",
            kind: "media",
            trackId: "V1",
            assetId: "a1",
            start: 0,
            duration: 12,
            inPoint: 5,
            opacity: 1,
            volume: 1,
            muted: false,
          },
        ],
    ...(options.range ? { range: { in: 2, out: 9 } } : {}),
  };
  return {
    document,
    canUndo: true,
    canRedo: true,
    undoLabel: "Add title",
    redoLabel: "Trim clip",
    jobs: options.jobs ?? [],
    videoProjectId: "main",
    limits: { assets: 100, clips: 500, duration: 3600, importBytes: 512 * 1024 * 1024 },
  };
}

const HISTORY = {
  revision: 7,
  current: 2,
  entries: [
    { index: 0, label: "Import intro-footage.mp4", actor: "manual", at: NOW },
    { index: 1, label: "Add intro-footage.mp4", actor: "agent", at: NOW },
    { index: 2, label: "Trim 8.00s clip", actor: "agent", at: NOW },
  ],
};

const PROJECTS = {
  active: "main",
  projects: [
    {
      id: "main",
      title: "Launch teaser",
      updatedAt: NOW,
      revision: 7,
      assets: 4,
      clips: 1,
      duration: 12,
      bytes: 1,
      isActive: true,
      isDefault: true,
      lastOpenedAt: NOW,
    },
    {
      id: "vp_second",
      title: "Vertical teaser",
      updatedAt: NOW,
      revision: 3,
      assets: 0,
      clips: 5,
      duration: 12,
      bytes: 0,
      isActive: false,
      isDefault: false,
      lastOpenedAt: null,
    },
  ],
};

let root: ReturnType<typeof createRoot> | null = null;
let container: HTMLElement | null = null;

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  fixture.handlers = {};
  fixture.calls = [];
  vi.restoreAllMocks();
});

async function mount(options: { dark: boolean; compact?: boolean }) {
  // A compact panel is phone width; the video editor arranges itself by its own size.
  const panelWidth = options.compact ? 390 : 1280;
  await page.viewport(panelWidth, 800);
  container = document.createElement("div");
  container.style.cssText = `width:${panelWidth}px;height:800px;display:flex;position:relative`;
  document.body.style.margin = "0";
  document.body.appendChild(container);
  const theme = toPluginTheme(options.dark ? darkTheme : lightTheme);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const errors: string[] = [];
  const onError = (event: ErrorEvent) => errors.push(event.message);
  window.addEventListener("error", onError);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      <QueryClientProvider client={client}>
        <div style={{ flex: 1, display: "flex", background: theme.colors.surface0 }}>
          <VideoEditorPanel
            context="workspace"
            workspaceId="ws-1"
            host={host}
            openScreen={openScreen}
            theme={theme}
            layout={{ compact: options.compact ?? false, platform: "web" }}
          />
        </div>
      </QueryClientProvider>,
    );
  });
  await new Promise((resolve) => setTimeout(resolve, 1200));
  window.removeEventListener("error", onError);
  return errors;
}

async function shot(name: string) {
  await page.screenshot({
    path: `.vitest-screenshots/video-stream-f/${name}.png`,
    element: container!,
  });
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const called = (name: string) => fixture.calls.filter((call) => call.name === name);

function baseHandlers(extra: Record<string, (input: unknown) => unknown> = {}, snap = snapshot()) {
  fixture.handlers = {
    get_video_editor: () => snap,
    read_media_chunk: () => {
      throw new Error("VIDEO_EDITOR_TEST_NO_MEDIA");
    },
    get_asset_thumbnail: () => ({ data: null }),
    ...extra,
  };
}

async function click(name: string, exact = true) {
  await act(async () => {
    await page.getByRole("button", { name, exact }).first().click();
  });
  await wait(250);
}

test("media bin: previews, badges, search, filter and sort", async () => {
  baseHandlers();
  const errors = await mount({ dark: true });
  expect(errors).toEqual([]);
  const text = container!.textContent ?? "";
  expect(text).toContain("intro-footage.mp4");
  expect(text).toContain("0:25"); // duration badge
  expect(text).toContain("17.5 MiB");
  expect(text).toContain("Original missing");
  expect(container!.querySelectorAll('[aria-label="Audio"]').length).toBeGreaterThan(0); // waveform stand-in
  await shot("bin-dark");

  const search = page.getByLabelText("Search media");
  await search.fill("theme");
  await wait(250);
  const binNames = () =>
    Array.from(container!.querySelectorAll('[aria-label^="Asset "]')).map((node) =>
      node.getAttribute("aria-label"),
    );
  expect(binNames()).toEqual(["Asset theme.mp3"]);
  expect(container!.textContent).toContain("1 of 4");
  await search.fill("");
  await click("Image");
  expect(binNames()).toEqual(["Asset logo.png"]);
  await click("All");
  await click("Name");
  expect(binNames()).toEqual([
    "Asset broll-harbour.mp4",
    "Asset intro-footage.mp4",
    "Asset logo.png",
    "Asset theme.mp3",
  ]);
});

test("media bin: light theme and compact layout render", async () => {
  baseHandlers();
  expect(await mount({ dark: false })).toEqual([]);
  await shot("bin-light");
  await act(async () => root?.unmount());
  container?.remove();
  baseHandlers();
  expect(await mount({ dark: true, compact: true })).toEqual([]);
  await shot("bin-compact");
});

test("a stored thumbnail is shown without regenerating it", async () => {
  // 1x1 transparent PNG.
  const png =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
  baseHandlers({ get_asset_thumbnail: () => ({ data: png }) });
  await mount({ dark: true });
  await wait(500);
  expect(container!.querySelectorAll("img").length).toBeGreaterThanOrEqual(1);
  expect(called("set_asset_thumbnail")).toHaveLength(0);
});

function dropFiles(target: Element, files: File[]) {
  const transfer = new DataTransfer();
  for (const file of files) transfer.items.add(file);
  for (const type of ["dragenter", "dragover", "drop"]) {
    target.dispatchEvent(
      new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer }),
    );
  }
}

function importHandlers() {
  let revision = 7;
  let counter = 0;
  const names = new Map<string, string>();
  return {
    get_video_editor: () => {
      const current = snapshot();
      current.document.revision = revision;
      return current;
    },
    begin_media_import: (input: unknown) => {
      const id = `up${++counter}`;
      names.set(id, (input as { name: string }).name);
      return { uploadId: id, offset: 0 };
    },
    append_media_import: () => ({ received: 1 }),
    finish_media_import: (input: unknown) => {
      revision += 1;
      const name = names.get((input as { uploadId: string }).uploadId) ?? "x";
      const next = snapshot();
      next.document.revision = revision;
      return { snapshot: next, asset: asset(`n${revision}`, name, "video", 10, 3) };
    },
    cancel_media_import: () => ({ cancelled: true }),
    set_asset_thumbnail: () => ({ stored: true }),
  };
}

test("dropping several files imports them in order with a visible queue", async () => {
  baseHandlers(importHandlers());
  await mount({ dark: true });
  const zone =
    container!
      .querySelector('[aria-label="Import video, audio or image"]')!
      .closest("div[style*='dashed']") ?? container!.querySelector("div[style*='dashed']");
  expect(zone).not.toBeNull();
  const pngBytes = new Uint8Array([1, 2, 3, 4, 5]);
  await act(async () => {
    dropFiles(zone!, [
      new File([pngBytes], "one.mp4", { type: "video/mp4" }),
      new File([pngBytes], "two.mov", { type: "" }),
      new File([pngBytes], "notes.txt", { type: "text/plain" }),
    ]);
  });
  await wait(1500);
  const begun = called("begin_media_import").map((call) => (call.input as { name: string }).name);
  expect(begun).toEqual(["one.mp4", "two.mov"]);
  expect(called("finish_media_import")).toHaveLength(2);
  // The second file used the revision the first import returned.
  const revisions = called("finish_media_import").map(
    (call) => (call.input as { expectedRevision: number }).expectedRevision,
  );
  expect(revisions).toEqual([7, 8]);
  expect(container!.textContent).toContain("Imported 2 files");
  expect(container!.textContent).toContain("skipped 1 that is not video, audio or image");
  await shot("bin-dropped");
});

test("a drop with only non-media files explains why nothing happened", async () => {
  baseHandlers(importHandlers());
  await mount({ dark: true });
  const zone = container!.querySelector("div[style*='dashed']")!;
  await act(async () => dropFiles(zone, [new File(["x"], "notes.txt", { type: "text/plain" })]));
  await wait(400);
  expect(called("begin_media_import")).toHaveLength(0);
  expect(container!.textContent).toContain("not a video, audio or image file");
});

test("recording: permission denial is explained, a webcam recording is added to the bin", async () => {
  baseHandlers(importHandlers());
  await mount({ dark: true });
  expect(container!.textContent).toContain("Record");
  // Denied.
  const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  const denied = vi
    .spyOn(navigator.mediaDevices, "getUserMedia")
    .mockRejectedValue(Object.assign(new Error("denied"), { name: "NotAllowedError" }));
  await click("Record Webcam");
  expect(container!.textContent).toContain("not allowed to record");
  expect(called("begin_media_import")).toHaveLength(0);
  denied.mockRestore();

  // Allowed: a canvas stream stands in for a camera.
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 180;
  const context = canvas.getContext("2d")!;
  const timer = setInterval(() => {
    context.fillStyle = `hsl(${Date.now() % 360} 80% 50%)`;
    context.fillRect(0, 0, 320, 180);
  }, 30);
  vi.spyOn(navigator.mediaDevices, "getUserMedia").mockImplementation(async () =>
    canvas.captureStream(30),
  );
  await click("Record Webcam");
  expect(container!.textContent).toContain("Webcam recording");
  expect(container!.querySelector('[aria-label="Input level"]')).not.toBeNull();
  await shot("recorder-active");
  await wait(1300);
  await click("Stop and add to bin");
  await wait(2000);
  clearInterval(timer);
  const begun = called("begin_media_import");
  expect(begun).toHaveLength(1);
  const request = begun[0]!.input as { name: string; mime: string; bytes: number };
  expect(request.name).toMatch(/^Webcam recording \d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}\.webm$/);
  expect(request.mime).toBe("video/webm");
  expect(request.bytes).toBeGreaterThan(100);
  const finished = called("finish_media_import")[0]!.input as {
    duration: number;
    width: number | null;
  };
  expect(finished.duration).toBeGreaterThan(1);
  void original;
});

test("recording: discard throws the clip away and uploads nothing", async () => {
  baseHandlers(importHandlers());
  await mount({ dark: true });
  const context = new AudioContext();
  const microphone = context.createMediaStreamDestination();
  const tone = context.createOscillator();
  tone.connect(microphone);
  tone.start();
  vi.spyOn(navigator.mediaDevices, "getUserMedia").mockImplementation(
    async () => microphone.stream,
  );
  await click("Record Voice-over");
  await wait(600);
  await click("Discard recording");
  await wait(300);
  void context.close();
  expect(called("begin_media_import")).toHaveLength(0);
  expect(container!.textContent).toContain("Record Voice-over");
});

test("recording sources the browser lacks are not offered", async () => {
  baseHandlers();
  Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true });
  try {
    await mount({ dark: true });
    expect(container!.textContent).not.toContain("Record Webcam");
    expect(container!.textContent).not.toContain("Record Screen");
  } finally {
    // jsdom-style restore: remove the own property so the prototype getter shows again.
    delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
  }
});

test("projects panel: list, open, create, rename and delete with confirmation", async () => {
  baseHandlers({
    list_video_projects: () => PROJECTS,
    open_video_project: () => ({ ...snapshot(), videoProjectId: "vp_second" }),
    create_video_project: () => ({
      videoProjectId: "vp_new",
      snapshot: { ...snapshot({ empty: true }), videoProjectId: "vp_new" },
    }),
    rename_video_project: () => PROJECTS,
    delete_video_project: () => PROJECTS,
  });
  await mount({ dark: true });
  await click("Projects");
  expect(container!.textContent).toContain("Vertical teaser");
  expect(container!.textContent).toContain("Launch teaser  (open)");
  expect(container!.textContent).toContain("Vertical short");
  await shot("projects-dark");
  await click("Open Vertical teaser");
  expect(called("open_video_project")).toHaveLength(1);
  expect(called("open_video_project")[0]!.input).toMatchObject({
    videoProjectId: "vp_second",
    projectId: "project-1",
  });

  await click("Projects");
  await click("Rename Vertical teaser");
  await page.getByRole("textbox", { name: "Project name", exact: true }).fill("Renamed teaser");
  await click("Save name");
  expect(called("rename_video_project")[0]!.input).toMatchObject({
    videoProjectId: "vp_second",
    title: "Renamed teaser",
  });

  await click("Delete Vertical teaser");
  expect(called("delete_video_project")).toHaveLength(0);
  expect(container!.textContent).toContain("cannot be undone");
  await click("Confirm delete Vertical teaser");
  expect(called("delete_video_project")).toHaveLength(1);

  await click("New from Vertical short");
  expect(called("create_video_project")[0]!.input).toMatchObject({
    templateId: "vertical-short",
    activate: true,
  });
});

test("history panel: lists labelled steps and jumps to the clicked one", async () => {
  baseHandlers({
    get_video_history: () => HISTORY,
    jump_video_history: () => snapshot(),
  });
  await mount({ dark: true });
  await click("History");
  expect(container!.textContent).toContain("Import intro-footage.mp4");
  expect(container!.textContent).toContain("Trim 8.00s clip  (undone)");
  await shot("history-dark");
  await click("Go to Import intro-footage.mp4");
  expect(called("jump_video_history")[0]!.input).toMatchObject({ steps: -1, expectedRevision: 7 });
  await click("History");
  await click("History");
  await click("Redo to Trim 8.00s clip");
  expect(called("jump_video_history")[1]!.input).toMatchObject({ steps: 1 });
  // The current row cannot be jumped to.
  const current = page.getByRole("button", { name: "Go to Add intro-footage.mp4" }).first();
  await expect.element(current).toBeDisabled();
});

test("export dialog: presets, capability-gated formats, range, estimate, and the request it sends", async () => {
  baseHandlers(
    {
      start_video_export: (input) => ({
        job: { id: "export_1", ...(input as object) },
        message: "queued",
      }),
    },
    snapshot({ range: true }),
  );
  await mount({ dark: true });
  await click("Export");
  expect(container!.textContent).toContain("Export video");
  const mp4 =
    MediaRecorder.isTypeSupported("video/mp4") ||
    MediaRecorder.isTypeSupported("video/mp4;codecs=avc1.42E01E");
  const mp4Button = page.getByRole("button", { name: "MP4", exact: true }).first();
  if (mp4) await expect.element(mp4Button).toBeEnabled();
  else {
    await expect.element(mp4Button).toBeDisabled();
    expect(container!.textContent).toContain("MP4 is off because this browser cannot encode it.");
  }
  expect(container!.textContent).toContain("1920 x 1080");
  await shot("export-dark");
  await click("Shorts / Reels / TikTok");
  expect(container!.textContent).toContain("1080 x 1920");
  expect(container!.textContent).toContain("fitted inside this frame");
  // A range already on the timeline is used by default; toggle it both ways.
  expect(container!.textContent).toContain("Only the in/out range: on");
  await click("Only the in/out range: on");
  expect(container!.textContent).toContain("Only the in/out range: off");
  await click("Only the in/out range: off");
  expect(container!.textContent).toContain("Only the in/out range: on");
  expect(container!.textContent).toContain("7s of video");
  await page.getByLabelText("Video Mbps").fill("6");
  await click("WebM");
  await click("Start export");
  const request = called("start_video_export")[0]!.input as Record<string, unknown>;
  expect(request).toMatchObject({
    expectedRevision: 7,
    format: "webm",
    preset: "vertical-9x16",
    fps: 30,
    videoBitrate: 6_000_000,
    range: { in: 2, out: 9 },
  });
});

test("export dialog: invalid settings disable Start and say why", async () => {
  baseHandlers();
  await mount({ dark: true });
  await click("Export");
  await page.getByLabelText("Width").fill("9000");
  await page.getByLabelText("Height").fill("9000");
  await wait(200);
  expect(container!.textContent).toContain("export settings are not valid");
  await expect
    .element(page.getByRole("button", { name: "Start export", exact: true }).first())
    .toBeDisabled();
});

test("export dialog in light and compact", async () => {
  baseHandlers();
  await mount({ dark: false });
  await click("Export");
  await shot("export-light");
  await act(async () => root?.unmount());
  container?.remove();
  baseHandlers();
  await mount({ dark: true, compact: true });
  await click("Export");
  await shot("export-compact");
});

test("export jobs show their preset and can be exported again", async () => {
  const job = {
    id: "export_9",
    status: "completed",
    revision: 7,
    fps: 30,
    format: "webm",
    preset: "web-720p",
    width: 1280,
    height: 720,
    videoBitrate: 4_000_000,
    range: { in: 2, out: 9 },
    createdAt: NOW,
    updatedAt: NOW,
    claimedBy: null,
    progress: 1,
    output: {
      key: "exports/export_9/v.webm",
      name: "v.webm",
      mime: "video/webm",
      bytes: 3_500_000,
      duration: 7,
    },
    error: null,
  };
  baseHandlers(
    {
      start_video_export: (input) => ({ job: { ...job, id: "export_10" }, message: String(input) }),
    },
    snapshot({ jobs: [job] }),
  );
  await mount({ dark: true });
  expect(container!.textContent).toContain("Web 720p");
  expect(container!.textContent).toContain("1280x720");
  expect(container!.textContent).toContain("2.0s to 9.0s");
  await shot("jobs-dark");
  await click("Export again");
  expect(called("start_video_export")[0]!.input).toMatchObject({
    preset: "web-720p",
    width: 1280,
    height: 720,
    videoBitrate: 4_000_000,
    range: { in: 2, out: 9 },
    format: "webm",
  });
});

test("an older host without videoProjectId still works and edits are unpinned", async () => {
  const legacy = snapshot();
  delete (legacy as { videoProjectId?: string }).videoProjectId;
  baseHandlers({ apply_video_edit: () => legacy }, legacy);
  const errors = await mount({ dark: true });
  expect(errors).toEqual([]);
  await click("Add to timeline");
  const edit = called("apply_video_edit")[0]!.input as Record<string, unknown>;
  expect(edit).not.toHaveProperty("videoProjectId");
});

test("edits are pinned to the video project on screen", async () => {
  baseHandlers({ apply_video_edit: () => snapshot() });
  await mount({ dark: true });
  await click("Add to timeline");
  expect(called("apply_video_edit")[0]!.input).toMatchObject({ videoProjectId: "main" });
});

// --- Real encodes in Chromium (no mocks): the fast WebCodecs path and the MediaRecorder path ---

function titleDocument(extra: Record<string, unknown> = {}) {
  const base = snapshot({ empty: true }).document;
  return {
    ...base,
    width: 640,
    height: 360,
    clips: [
      {
        id: "t1",
        kind: "title",
        trackId: "T1",
        title: {
          text: "Encoded by the fast path",
          fontSize: 48,
          color: "#ffffff",
          background: "#1d4ed8",
          position: "middle",
        },
        start: 0,
        duration: 2,
        inPoint: 0,
        opacity: 1,
        volume: 0,
        muted: true,
      },
    ],
    ...extra,
  } as never;
}

function loadVideo(blob: Blob): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.muted = true;
    video.preload = "auto";
    video.addEventListener("loadedmetadata", () => resolve(video));
    video.addEventListener("error", () => reject(new Error("video failed to load")));
    video.src = URL.createObjectURL(blob);
  });
}

function wavBytes(seconds: number, hertz: number): Uint8Array {
  const rate = 44100;
  const frames = Math.round(seconds * rate);
  const bytes = new Uint8Array(44 + frames * 2);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, value: string) =>
    [...value].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + frames * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, frames * 2, true);
  for (let i = 0; i < frames; i += 1)
    view.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * hertz * i) / rate) * 12000), true);
  return bytes;
}

test("fast export: WebCodecs plus our muxer produce a seekable WebM of the right length and size", async () => {
  const engines: string[] = [];
  const progress: number[] = [];
  const result = await exportComposition({
    document: titleDocument(),
    resolveUrl: async () => "",
    fps: 15,
    format: "webm",
    width: 640,
    height: 360,
    onEngine: (engine) => engines.push(engine),
    onProgress: (value) => progress.push(value),
  });
  expect(engines).toEqual(["fast"]);
  expect(result.mime).toBe("video/webm");
  expect(result.duration).toBeCloseTo(2, 1);
  expect(result.blob.size).toBeGreaterThan(500);
  expect(progress[progress.length - 1]).toBe(1);
  const video = await loadVideo(result.blob as unknown as Blob);
  expect(video.videoWidth).toBe(640);
  expect(video.videoHeight).toBe(360);
  expect(video.duration).toBeGreaterThan(1.8);
  expect(video.duration).toBeLessThan(2.3);
  await new Promise<void>((resolve) => {
    video.addEventListener("seeked", () => resolve());
    video.currentTime = 1.2;
  });
  expect(Math.abs(video.currentTime - 1.2)).toBeLessThan(0.2);
});

test("fast export carries the offline audio mix as Opus", async () => {
  const tone = wavBytes(1.5, 440);
  const assetUrls = storedAssetUrls((key) => (key === "assets/tone/tone.wav" ? tone : undefined));
  const doc = titleDocument({
    assets: [
      {
        id: "tone",
        kind: "audio",
        name: "tone.wav",
        mime: "audio/wav",
        bytes: tone.length,
        duration: 1.5,
        width: null,
        height: null,
        missing: false,
        source: { kind: "store", key: "assets/tone/tone.wav" },
      },
    ],
    clips: [
      ...(titleDocument() as { clips: unknown[] }).clips,
      {
        id: "a1c",
        kind: "media",
        trackId: "A1",
        assetId: "tone",
        start: 0,
        duration: 1.5,
        inPoint: 0,
        opacity: 1,
        volume: 1,
        muted: false,
      },
    ],
  });
  const engines: string[] = [];
  const result = await exportComposition({
    document: doc,
    resolveUrl: (stored) => assetUrls.resolve(stored),
    fps: 10,
    format: "webm",
    width: 320,
    height: 180,
    onEngine: (engine) => engines.push(engine),
  });
  assetUrls.dispose();
  expect(engines).toEqual(["fast"]);
  const context = new AudioContext();
  const decoded = await context.decodeAudioData(await result.blob.arrayBuffer());
  expect(decoded.duration).toBeGreaterThan(1.2);
  const channel = decoded.getChannelData(0);
  let energy = 0;
  for (let i = 0; i < channel.length; i += 1) energy += channel[i]! * channel[i]!;
  expect(Math.sqrt(energy / channel.length)).toBeGreaterThan(0.02);
  await context.close();
});

test("fast export honours the range: only that part is rendered", async () => {
  const result = await exportComposition({
    document: titleDocument({
      clips: [
        { ...(titleDocument() as { clips: Array<Record<string, unknown>> }).clips[0], duration: 4 },
      ],
    }),
    resolveUrl: async () => "",
    fps: 10,
    format: "webm",
    range: { in: 1, out: 2.5 },
  });
  expect(result.duration).toBeCloseTo(1.5, 2);
  const video = await loadVideo(result.blob as unknown as Blob);
  expect(video.duration).toBeGreaterThan(1.3);
  expect(video.duration).toBeLessThan(1.8);
});

test("the MediaRecorder path still works, at a different size and for a range", async () => {
  const engines: string[] = [];
  const result = await exportComposition({
    document: titleDocument({
      clips: [
        { ...(titleDocument() as { clips: Array<Record<string, unknown>> }).clips[0], duration: 3 },
      ],
    }),
    resolveUrl: async () => "",
    fps: 15,
    format: "webm",
    fast: false,
    width: 360,
    height: 640,
    videoBitrate: 1_500_000,
    range: { in: 0.5, out: 2 },
    onEngine: (engine) => engines.push(engine),
  });
  expect(engines).toEqual(["realtime"]);
  expect(result.duration).toBeCloseTo(1.5, 2);
  const video = await loadVideo(result.blob as unknown as Blob);
  expect(video.videoWidth).toBe(360);
  expect(video.videoHeight).toBe(640);
}, 30_000);
