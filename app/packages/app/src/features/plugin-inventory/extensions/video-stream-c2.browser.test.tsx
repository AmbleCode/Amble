import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { VideoEditorPanel } from "../../../../../../extensions/video-editor/client/panel";
import {
  applyEditorOperation,
  type EditorDocument,
  type EditorOperation,
} from "../../../../../../extensions/video-editor/shared/editor";
import {
  curveBox,
  sampleCurve,
  timeToX,
  valueToY,
  valueWindow,
} from "../../../../../../extensions/video-editor/client/inspector/curve";
import { animatableProperty } from "../../../../../../extensions/video-editor/shared/features/keyframes";
import { darkTheme, lightTheme } from "@/styles/theme";
import { toPluginTheme } from "@/plugins/theme";

const openScreen = () => undefined;

// Stream C2 (keyframes, easing, transitions, speed, reverse) UI cases. The RPC mock runs the
// real shared reducer, and the media chunks are real PNG files drawn with a canvas, so the
// pixels read back from the preview canvas prove the render stages, not just the controls.

const fixture = vi.hoisted(() => ({
  handlers: {} as Record<string, (input: unknown) => unknown>,
  // The real useRpc returns a stable callback. A fresh function every render would recreate
  // the asset URLs, which replaces the preview canvas mid-render and leaves it blank.
  rpcs: new Map<string, (input: unknown) => Promise<unknown>>(),
}));

vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@amble/plugin/client", () => ({
  useRpc: (contract: { name: string }) => {
    let call = fixture.rpcs.get(contract.name);
    if (!call) {
      call = async (input: unknown) => {
        const handler = fixture.handlers[contract.name];
        if (!handler) throw new Error(`UNMOCKED_RPC ${contract.name}`);
        return handler(input);
      };
      fixture.rpcs.set(contract.name, call);
    }
    return call;
  },
  useWorkspace: (_id: string, select: (item: unknown) => unknown) =>
    select({ projectId: "project-1", name: "Launch video", archivingAt: null }),
  usePaseo: () => ({}),
}));
vi.mock("@amble/plugin/client/react-native", () => ({
  copyText: async () => {},
}));

const host = { id: "test-host", label: "Test computer" };
const NOW = "2026-11-02T12:00:00.000Z";
const WIDTH = 640;
const HEIGHT = 360;

function imageAsset(id: string, name: string) {
  return {
    id,
    kind: "image" as const,
    name,
    mime: "image/png",
    bytes: 2000,
    duration: null,
    width: WIDTH,
    height: HEIGHT,
    missing: false,
    source: { kind: "store" as const, key: `key-${id}` },
  };
}

const baseTracks = [
  { id: "V1", kind: "video" as const, name: "Video 1", muted: false, hidden: false },
  { id: "A1", kind: "audio" as const, name: "Audio 1", muted: false, hidden: false },
  { id: "T1", kind: "title" as const, name: "Titles", muted: false, hidden: false },
];

function mediaClip(
  id: string,
  assetId: string,
  start: number,
  duration: number,
  extra: Record<string, unknown> = {},
) {
  return {
    id,
    kind: "media" as const,
    trackId: "V1",
    assetId,
    start,
    duration,
    inPoint: 0,
    opacity: 1,
    volume: 1,
    muted: false,
    ...extra,
  };
}

/** Red 0..4 then blue 4..8, two images on one track (images have no source limit). */
function imageDocument(
  blueExtra: Record<string, unknown> = {},
  redExtra: Record<string, unknown> = {},
): EditorDocument {
  return {
    schemaVersion: 2,
    revision: 7,
    title: "Transition test",
    width: WIDTH,
    height: HEIGHT,
    fps: 30,
    background: "#000000",
    updatedAt: NOW,
    assets: [imageAsset("red", "red.png"), imageAsset("blue", "blue.png")],
    tracks: baseTracks,
    clips: [mediaClip("c1", "red", 0, 4, redExtra), mediaClip("c2", "blue", 4, 4, blueExtra)],
  } as EditorDocument;
}

/** A video asset the headless browser cannot decode: for control and operation checks. */
function videoDocument(): EditorDocument {
  return {
    schemaVersion: 2,
    revision: 7,
    title: "Speed test",
    width: 1280,
    height: 720,
    fps: 30,
    background: "#000000",
    updatedAt: NOW,
    assets: [
      {
        id: "v1",
        kind: "video",
        name: "footage.mp4",
        mime: "video/mp4",
        bytes: 18_400_000,
        duration: 24.5,
        width: 1920,
        height: 1080,
        missing: false,
        source: { kind: "store", key: "kv" },
      },
    ],
    tracks: baseTracks,
    clips: [
      mediaClip("c1", "v1", 0, 6, { inPoint: 2 }),
      mediaClip("c2", "v1", 6, 4, { inPoint: 12 }),
    ],
  } as EditorDocument;
}

let current: EditorDocument;
let applied: EditorOperation[];
let rejected: string[];
let nextId: number;
let media: Record<string, Uint8Array>;

function snapshot(document: EditorDocument) {
  return {
    document,
    canUndo: true,
    canRedo: false,
    undoLabel: "Edit",
    redoLabel: null,
    jobs: [],
    limits: { assets: 100, clips: 500, duration: 3600, importBytes: 512 * 1024 * 1024 },
  };
}

async function solidPng(color: string): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext("2d")!;
  context.fillStyle = color;
  context.fillRect(0, 0, WIDTH, HEIGHT);
  const blob: Blob = await new Promise((resolve) =>
    canvas.toBlob((value) => resolve(value!), "image/png"),
  );
  return new Uint8Array(await blob.arrayBuffer());
}

beforeEach(async () => {
  applied = [];
  rejected = [];
  nextId = 0;
  media = { "key-red": await solidPng("#ff0000"), "key-blue": await solidPng("#0000ff") };
  fixture.handlers.get_video_editor = () => snapshot(current);
  fixture.handlers.read_media_chunk = (input) => {
    const { key, offset, length } = input as { key: string; offset: number; length: number };
    const bytes = media[key];
    if (!bytes) throw new Error("VIDEO_EDITOR_TEST_NO_MEDIA");
    const slice = bytes.slice(offset, offset + length);
    let binary = "";
    for (const byte of slice) binary += String.fromCharCode(byte);
    return {
      data: btoa(binary),
      offset,
      length: slice.length,
      eof: offset + slice.length >= bytes.length,
    };
  };
  fixture.handlers.apply_video_edit = (input) => {
    const { operation } = input as { operation: EditorOperation };
    applied.push(operation);
    try {
      current = applyEditorOperation(current, operation, {
        now: NOW,
        actor: "manual",
        id: () => `new${++nextId}`,
      }).document;
    } catch (failure) {
      rejected.push((failure as Error).message);
      throw failure;
    }
    return snapshot(current);
  };
});

let root: ReturnType<typeof createRoot> | null = null;
let container: HTMLElement | null = null;

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  fixture.handlers = {};
});

const settle = (ms = 400) => new Promise((resolve) => setTimeout(resolve, ms));

async function mount(options: { dark: boolean; compact?: boolean } = { dark: true }) {
  await page.viewport(1280, 800);
  container = document.createElement("div");
  container.style.cssText = "width:1280px;height:800px;display:flex;position:relative";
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
  await settle(1500);
  window.removeEventListener("error", onError);
  return errors;
}

async function shot(name: string) {
  await page.screenshot({
    path: `.vitest-screenshots/video-stream-c2/${name}.png`,
    element: container!,
  });
}

const byLabel = (label: string) =>
  container!.querySelector(`[aria-label="${label}"]`) as HTMLElement | null;

async function click(label: string, options: { nth?: number } = {}) {
  const locator = page.getByRole("button", { name: label, exact: true }).nth(options.nth ?? 0);
  await act(async () => {
    await locator.click();
  });
  await settle();
}

async function openTab(name: string) {
  await act(async () => {
    await page
      .getByRole("tab", { name: `${name} tab`, exact: true })
      .first()
      .click();
  });
  await settle();
}

async function fillNumber(label: string, value: string) {
  const input = container!.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement | null;
  expect(input, `input ${label}`).not.toBeNull();
  await act(async () => {
    const locator = page.elementLocator(input!);
    await locator.fill(value);
    input!.blur();
  });
  await settle();
}

/** Click the ruler at `seconds`, then wait for the preview to repaint. */
async function seekTo(seconds: number, clipLabel = "Clip red.png", clipDuration = 4) {
  const first = byLabel(clipLabel)!;
  const pps = first.getBoundingClientRect().width / clipDuration;
  const lane = byLabel("Timeline position")!;
  await act(async () => {
    await page
      .elementLocator(lane)
      .click({ position: { x: Math.round(seconds * pps) + 1, y: 12 } } as never);
  });
  await settle(900);
}

function previewCanvas(): HTMLCanvasElement {
  const found = [...container!.querySelectorAll("canvas")].find(
    (canvas) => canvas.width === WIDTH && canvas.height === HEIGHT,
  );
  expect(found, "preview canvas").toBeDefined();
  return found!;
}

function pixel(fx: number, fy: number): [number, number, number] {
  const canvas = previewCanvas();
  const data = canvas
    .getContext("2d")!
    .getImageData(Math.floor(fx * (WIDTH - 1)), Math.floor(fy * (HEIGHT - 1)), 1, 1).data;
  return [data[0]!, data[1]!, data[2]!];
}

function near(actual: number[], expected: number[], tolerance = 24) {
  for (let index = 0; index < 3; index += 1) {
    expect(
      Math.abs(actual[index]! - expected[index]!),
      `channel ${index}: ${actual} vs ${expected}`,
    ).toBeLessThanOrEqual(tolerance);
  }
}

/** Repaints are async and the machine may be busy: retry the read until it matches or time runs out. */
async function nearEventually(fx: number, fy: number, expected: number[], tolerance = 24) {
  const deadline = Date.now() + 8000;
  for (;;) {
    const actual = pixel(fx, fy);
    if (
      expected.every((value, index) => Math.abs(actual[index]! - value) <= tolerance) ||
      Date.now() > deadline
    ) {
      near(actual, expected, tolerance);
      return;
    }
    await settle(250);
  }
}

function thumbPixel(label: string, fx: number, fy: number): number[] {
  const wrapper = byLabel(label)!;
  const canvas = wrapper.querySelector("canvas")!;
  const data = canvas
    .getContext("2d")!
    .getImageData(
      Math.floor(fx * (canvas.width - 1)),
      Math.floor(fy * (canvas.height - 1)),
      1,
      1,
    ).data;
  return [data[0]!, data[1]!, data[2]!];
}

test("a crossfade between two clips blends them mid-transition and is pure outside it", async () => {
  current = imageDocument({ transition: { in: { type: "fade", duration: 2, easing: "linear" } } });
  const errors = await mount();
  expect(errors).toEqual([]);
  await seekTo(1);
  await nearEventually(0.5, 0.5, [255, 0, 0]);
  await seekTo(5);
  // 1s into a 2s linear fade: half red (still drawn past its end) under half blue.
  await nearEventually(0.5, 0.5, [127, 0, 127], 34);
  await shot("crossfade-mid-dark");
  await seekTo(7);
  await nearEventually(0.5, 0.5, [0, 0, 255]);
});

test("a wipe reveals the incoming clip from the right while the outgoing clip stays underneath", async () => {
  current = imageDocument({
    transition: { in: { type: "wipe-left", duration: 2, easing: "linear" } },
  });
  await mount();
  await seekTo(5);
  await nearEventually(0.15, 0.5, [255, 0, 0]);
  await nearEventually(0.85, 0.5, [0, 0, 255]);
  await shot("wipe-mid-dark");
});

test("a dip to black fades the outgoing clip to black, then the incoming one up from black", async () => {
  current = imageDocument({
    transition: { in: { type: "dip-black", duration: 2, easing: "linear" } },
  });
  await mount();
  await seekTo(4.5);
  // A quarter of the way: the red tail is half dipped.
  await nearEventually(0.5, 0.5, [127, 0, 0], 40);
  await seekTo(5);
  await nearEventually(0.5, 0.5, [0, 0, 0], 40);
  await seekTo(5.5);
  await nearEventually(0.5, 0.5, [0, 0, 127], 40);
});

test("a slide pushes the incoming clip across the frame", async () => {
  current = imageDocument({
    transition: { in: { type: "push-left", duration: 2, easing: "linear" } },
  });
  await mount();
  await seekTo(5);
  // Half way: red leaving to the left (left half), blue entering from the right.
  await nearEventually(0.2, 0.5, [255, 0, 0]);
  await nearEventually(0.8, 0.5, [0, 0, 255]);
});

test("the Transitions tool previews every type and applies one to the selected cut", async () => {
  current = imageDocument();
  await mount();
  await click("Transitions tool");
  expect(container!.textContent).toContain("Select a clip, then choose a transition.");
  // Every type has its own preview canvas.
  for (const label of [
    "Crossfade",
    "Dissolve",
    "Wipe left",
    "Slide up",
    "Push right",
    "Zoom in",
    "Iris",
    "Dip to black",
    "Dip to white",
  ]) {
    expect(byLabel(`${label} transition`), label).not.toBeNull();
    expect(byLabel(`${label} preview`)?.querySelector("canvas"), `${label} canvas`).not.toBeNull();
  }
  // The wipe-left thumbnail shows the outgoing clip on the left and the incoming one on the right.
  const left = thumbPixel("Wipe left preview", 0.12, 0.15);
  const right = thumbPixel("Wipe left preview", 0.88, 0.15);
  near(left, [79, 134, 198], 12);
  near(right, [224, 138, 60], 12);
  await click("Clip blue.png");
  await click("Wipe left transition");
  await shot("transitions-tool-dark");
  await click("Apply to selected cut");
  expect(applied.at(-1)).toEqual({
    type: "add_transition",
    clipId: "c2",
    edge: "in",
    transitionType: "wipe-left",
    duration: 0.5,
  });
  expect(rejected).toEqual([]);
  expect(
    (current.clips.find((clip) => clip.id === "c2") as { transition?: unknown }).transition,
  ).toEqual({
    in: { type: "wipe-left", duration: 0.5, easing: "ease-in-out" },
  });
  expect(container!.textContent).toContain("Now: Wipe left, 0.5s");
  // The preview canvas now shows the wipe: at 4.25s (progress about 0.5) the frame is split.
  await seekTo(4.25);
  await nearEventually(0.1, 0.5, [255, 0, 0]);
  await nearEventually(0.9, 0.5, [0, 0, 255]);
  // Removing it from the panel sends remove_transition.
  await click("Remove transition from target");
  expect(applied.at(-1)).toEqual({ type: "remove_transition", clipId: "c2", edge: "in" });
});

test("a transition the previous clip has no footage for is refused with a clear message", async () => {
  current = {
    ...videoDocument(),
    clips: [
      { ...mediaClip("c1", "v1", 0, 6, { inPoint: 18.5 }) },
      { ...mediaClip("c2", "v1", 6, 4, { inPoint: 0 }) },
    ],
  } as EditorDocument;
  await mount();
  await click("Transitions tool");
  await click("Clip footage.mp4", { nth: 1 });
  await click("Crossfade transition");
  expect(container!.textContent).toContain("no spare footage");
  const apply = byLabel("Apply to selected cut")!;
  expect(apply.getAttribute("aria-disabled")).toBe("true");
  await shot("transition-no-footage-dark");
});

test("keyframes: the Animate tab adds, edits and drags keyframes and the preview follows", async () => {
  current = imageDocument();
  await mount();
  await click("Clip red.png");
  await openTab("Animate");
  await click("Appearance properties");
  // Clicking a clip moves the playhead; put it back at the clip start.
  await seekTo(0);
  await click("Add keyframe Opacity");
  expect(applied.at(-1)).toMatchObject({
    type: "set_keyframe",
    clipId: "c1",
    property: "opacity",
    value: 1,
  });
  expect((applied.at(-1) as { t: number }).t).toBeLessThan(0.15);
  await seekTo(2);
  await click("Add keyframe Opacity");
  await fillNumber("Opacity value", "0");
  expect(applied.at(-1)).toMatchObject({
    type: "set_keyframe",
    clipId: "c1",
    property: "opacity",
    value: 0,
  });
  expect(rejected).toEqual([]);
  const frames = (
    current.clips[0] as unknown as { keyframes: { opacity: { t: number; value: number }[] } }
  ).keyframes.opacity;
  expect(frames).toHaveLength(2);
  expect(frames[1]!.value).toBe(0);
  expect(frames[1]!.t).toBeGreaterThan(1.8);
  expect(frames[1]!.t).toBeLessThan(2.2);
  // Halfway between the two keyframes the clip is half transparent over black.
  await seekTo(frames[1]!.t / 2);
  await nearEventually(0.5, 0.5, [127, 0, 0], 34);
  await shot("keyframe-curve-dark");
  // The curve view is a real canvas with the diamonds drawn.
  expect(byLabel("Opacity value over time")?.querySelector("canvas")).not.toBeNull();
  // Easing picker: choose an easing and a bezier.
  await click("Easing bezier");
  expect(applied.at(-1)).toMatchObject({
    type: "set_keyframe",
    property: "opacity",
    easing: "bezier",
    bezier: [0.25, 0.1, 0.25, 1],
  });
  await shot("keyframe-bezier-dark");
});

test("dragging a keyframe on the curve sends move_keyframe", async () => {
  current = imageDocument(
    {},
    {
      keyframes: {
        opacity: [
          { t: 0, value: 1, easing: "linear" },
          { t: 2, value: 0, easing: "linear" },
        ],
      },
    },
  );
  await mount();
  await click("Clip red.png");
  await openTab("Animate");
  await click("Show Opacity curve");
  const canvas = byLabel("Opacity value over time")!.querySelector("canvas")!;
  const rect = canvas.getBoundingClientRect();
  const frames = [
    { t: 0, value: 1, easing: "linear" as const },
    { t: 2, value: 0, easing: "linear" as const },
  ];
  const property = animatableProperty("opacity")!;
  const box = curveBox(268, 120);
  const window = valueWindow(frames, property, sampleCurve(frames, 4));
  const startX = timeToX(box, 4, 2);
  const startY = valueToY(box, window, 0);
  const endX = timeToX(box, 4, 3);
  const endY = valueToY(box, window, 0.5);
  const fire = (target: EventTarget, type: string, x: number, y: number) =>
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: "mouse",
        button: 0,
        clientX: rect.left + x,
        clientY: rect.top + y,
      }),
    );
  await act(async () => {
    fire(canvas, "pointerdown", startX, startY);
    fire(globalThis.window, "pointermove", (startX + endX) / 2, (startY + endY) / 2);
    fire(globalThis.window, "pointermove", endX, endY);
    fire(globalThis.window, "pointerup", endX, endY);
  });
  await settle();
  expect(rejected).toEqual([]);
  const move = applied.at(-1) as { type: string; from: number; to: number; value: number };
  expect(move.type).toBe("move_keyframe");
  expect(move.from).toBe(2);
  expect(move.to).toBeCloseTo(3, 1);
  expect(move.value).toBeCloseTo(0.5, 1);
});

test("the Speed tab sets presets, free speeds and reverse, and warns about the limits", async () => {
  current = videoDocument();
  await mount();
  await click("Clip footage.mp4", { nth: 0 });
  await openTab("Speed");
  expect(container!.textContent).toContain("0.1x to 10x");
  await click("Speed 2x");
  expect(applied.at(-1)).toEqual({
    type: "set_clip_speed",
    clipId: "c1",
    speed: 2,
    keep: "source",
  });
  expect((current.clips[0] as { speed?: number; duration: number }).speed).toBe(2);
  expect(current.clips[0]!.duration).toBe(3);
  // Free speed: the multiplier field commits on blur.
  await fillNumber("Speed multiplier", "8");
  expect(applied.at(-1)).toMatchObject({ type: "set_clip_speed", speed: 8 });
  expect(container!.textContent).toContain("mute sound");
  await click("Reverse clip");
  expect(applied.at(-1)).toEqual({ type: "set_clip_reverse", clipId: "c1", reverse: true });
  expect(container!.textContent).toContain("silent");
  await shot("speed-tab-dark");
  // Reset puts both back.
  await click("Reset");
  expect((current.clips[0] as { speed?: number }).speed).toBeUndefined();
  expect((current.clips[0] as { reverse?: boolean }).reverse).toBeUndefined();
  expect(current.clips[0]!.duration).toBe(6);
  expect(rejected).toEqual([]);
});

test("slowing a clip into its neighbour shows the overlap message instead of corrupting the project", async () => {
  current = videoDocument();
  await mount();
  await click("Clip footage.mp4", { nth: 0 });
  await openTab("Speed");
  await click("Speed 0.5x");
  expect(rejected).toEqual(["VIDEO_EDITOR_OVERLAP"]);
  expect(current.clips[0]!.duration).toBe(6);
  expect(container!.textContent).toContain("overlap");
});

test("the Animate tab edits a clip's transitions", async () => {
  current = imageDocument({ transition: { in: { type: "fade", duration: 1, easing: "linear" } } });
  await mount();
  await click("Clip blue.png");
  await openTab("Animate");
  expect(container!.textContent).toContain("Start of clip");
  expect(container!.textContent).toContain("Crossfade");
  await click("Change in transition type");
  await click("Iris");
  expect(applied.at(-1)).toEqual({
    type: "update_transition",
    clipId: "c2",
    edge: "in",
    transitionType: "iris",
  });
  await click("in transition easing ease-in");
  expect(applied.at(-1)).toEqual({
    type: "update_transition",
    clipId: "c2",
    edge: "in",
    easing: "ease-in",
  });
  await click("Add out transition");
  expect(applied.at(-1)).toMatchObject({
    type: "add_transition",
    clipId: "c2",
    edge: "out",
    transitionType: "fade",
  });
  await shot("animate-transitions-dark");
  await click("Remove in transition");
  expect(
    (current.clips[1] as { transition?: Record<string, unknown> }).transition,
  ).not.toHaveProperty("in");
});

test("the Transitions tool and Animate tab in the light theme", async () => {
  current = imageDocument({ transition: { in: { type: "iris", duration: 1, easing: "linear" } } });
  await mount({ dark: false });
  await click("Transitions tool");
  await click("Clip blue.png");
  await shot("transitions-tool-light");
  await openTab("Animate");
  await shot("animate-tab-light");
});
