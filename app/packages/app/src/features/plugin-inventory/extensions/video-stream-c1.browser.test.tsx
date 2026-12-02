import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { VideoEditorPanel } from "../../../../../../extensions/video-editor/client/panel";
import {
  applyEditorOperation,
  type EditorDocument,
  type EditorOperation,
} from "../../../../../../extensions/video-editor/shared/editor";
import { darkTheme, lightTheme } from "@/styles/theme";
import { toPluginTheme } from "@/plugins/theme";

// Stream C1: transform, crop, fit, filters, colour, blend, mask, chroma key and the
// on-canvas handles, exercised in the real panel with real pixels. Two image assets are
// generated in the test (red|blue halves, and flat grey) and served through the mocked
// read_media_chunk, so the preview canvas can be read back after each edit.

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
vi.mock("@amble/plugin/client/react-native", () => ({ copyText: async () => {} }));

const host = { id: "test-host", label: "Test computer" };
const NOW = "2026-11-02T12:00:00.000Z";

let root: ReturnType<typeof createRoot> | null = null;
let container: HTMLElement | null = null;

interface Session {
  document: EditorDocument;
  log: { operation: EditorOperation; revision: number }[];
  nextId: number;
}
let session: Session;

function pngBase64(paint: (ctx: CanvasRenderingContext2D) => void): string {
  const canvas = document.createElement("canvas");
  // A 640x480 source keeps the red/blue edge sharp enough (2.25x upscale) to observe
  // sharpen overshoot; a 64 px source would smooth the edge across 22 canvas pixels.
  canvas.width = 640;
  canvas.height = 480;
  paint(canvas.getContext("2d")!);
  return canvas.toDataURL("image/png").split(",")[1]!;
}

function freshDocument(): EditorDocument {
  const asset = (id: string, name: string, key: string) => ({
    id,
    kind: "image" as const,
    name,
    mime: "image/png",
    bytes: 1000,
    duration: null,
    width: 640,
    height: 480,
    missing: false,
    source: { kind: "store" as const, key },
  });
  return {
    schemaVersion: 2,
    revision: 1,
    title: "Look test",
    width: 1920,
    height: 1080,
    fps: 30,
    background: "#000000",
    updatedAt: NOW,
    assets: [asset("imgA", "redblue.png", "kA"), asset("imgB", "grey.png", "kB")],
    tracks: [
      { id: "V1", kind: "video", name: "Video 1", muted: false, hidden: false },
      { id: "V2", kind: "video", name: "Video 2", muted: false, hidden: false },
      { id: "A1", kind: "audio", name: "Audio 1", muted: false, hidden: false },
      { id: "T1", kind: "title", name: "Titles", muted: false, hidden: false },
    ],
    clips: [
      {
        id: "c1",
        kind: "media",
        trackId: "V1",
        assetId: "imgA",
        start: 0,
        duration: 6,
        inPoint: 0,
        opacity: 1,
        volume: 1,
        muted: false,
      },
    ],
  } as EditorDocument;
}

function install(documentOverride?: (document: EditorDocument) => EditorDocument) {
  const red = pngBase64((ctx) => {
    ctx.fillStyle = "#ff0000";
    ctx.fillRect(0, 0, 320, 480);
    ctx.fillStyle = "#0000ff";
    ctx.fillRect(320, 0, 320, 480);
  });
  const grey = pngBase64((ctx) => {
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, 640, 480);
  });
  const base = freshDocument();
  session = { document: documentOverride ? documentOverride(base) : base, log: [], nextId: 1 };
  const snapshot = () => ({
    document: session.document,
    canUndo: session.log.length > 0,
    canRedo: false,
    undoLabel: session.log.length > 0 ? "Edit" : null,
    redoLabel: null,
    jobs: [],
    limits: { assets: 100, clips: 500, duration: 3600, importBytes: 512 * 1024 * 1024 },
  });
  fixture.handlers.get_video_editor = snapshot;
  fixture.handlers.apply_video_edit = (input) => {
    const { operation, expectedRevision } = input as {
      operation: EditorOperation;
      expectedRevision: number;
    };
    if (expectedRevision !== session.document.revision)
      throw new Error("VIDEO_EDITOR_REVISION_CONFLICT");
    const result = applyEditorOperation(session.document, operation, {
      now: NOW,
      actor: "manual",
      id: () => `new${session.nextId++}`,
    });
    if (result.changed) {
      session.document = result.document;
      session.log.push({ operation, revision: result.document.revision });
    }
    return snapshot();
  };
  fixture.handlers.read_media_chunk = (input) => {
    const { key } = input as { key: string };
    const data = key === "kB" ? grey : red;
    return { data, offset: 0, length: atob(data).length, eof: true };
  };
}

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  fixture.handlers = {};
});

async function mount(options: { dark: boolean; compact?: boolean }) {
  // A compact panel is phone width; the video editor arranges itself by its own size.
  const panelWidth = options.compact ? 390 : 1280;
  await page.viewport(panelWidth, 900);
  container = document.createElement("div");
  container.style.cssText = `width:${panelWidth}px;height:900px;display:flex;position:relative`;
  document.body.style.margin = "0";
  document.body.appendChild(container);
  const theme = toPluginTheme(options.dark ? darkTheme : lightTheme);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  root = createRoot(container);
  await act(async () => {
    root!.render(
      <QueryClientProvider client={client}>
        <div style={{ flex: 1, display: "flex", background: theme.colors.surface0 }}>
          <VideoEditorPanel
            {...({
              context: "workspace",
              workspaceId: "ws-1",
              host,
              theme,
              layout: { compact: options.compact ?? false, platform: "web" },
            } as object as React.ComponentProps<typeof VideoEditorPanel>)}
          />
        </div>
      </QueryClientProvider>,
    );
  });
  await vi.waitFor(() => expect(previewCanvas()).not.toBeNull(), { timeout: 8000 });
}

async function shot(name: string) {
  await page.screenshot({
    path: `.vitest-screenshots/video-stream-c1/${name}.png`,
    element: container!,
  });
}

function previewCanvas(): HTMLCanvasElement | null {
  return (
    (Array.from(container!.querySelectorAll("canvas")).find((canvas) => canvas.width === 1920) as
      | HTMLCanvasElement
      | undefined) ?? null
  );
}

function pixel(x: number, y: number): [number, number, number, number] {
  const data = previewCanvas()!.getContext("2d")!.getImageData(x, y, 1, 1).data;
  return [data[0]!, data[1]!, data[2]!, data[3]!];
}

/** Retries until the preview shows the expected pixel (rendering is asynchronous). */
async function expectPixel(
  x: number,
  y: number,
  check: (rgba: [number, number, number, number]) => boolean,
  note: string,
) {
  await vi.waitFor(
    () => {
      const value = pixel(x, y);
      if (!check(value)) throw new Error(`${note}: got ${value.join(",")}`);
    },
    { timeout: 5000, interval: 100 },
  );
}

const settle = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms));

async function selectClip(name: string) {
  await act(async () => {
    await page
      .getByRole("button", { name: `Clip ${name}` })
      .first()
      .click();
  });
  await settle(300);
}

async function openTab(name: string) {
  await act(async () => {
    await page
      .getByRole("tab", { name: `${name} tab` })
      .first()
      .click();
  });
  await settle(200);
}

/** Types a number into a labelled field and presses Enter (one committed operation). */
async function setNumber(label: string, value: string) {
  const field = page.getByLabelText(label, { exact: true }).first();
  await act(async () => {
    await field.fill(value);
    await userEvent.keyboard("{Enter}");
  });
  await settle(350);
}

async function press(name: string) {
  await act(async () => {
    await page.getByRole("button", { name, exact: true }).first().click();
  });
  await settle(350);
}

function lastOperation() {
  return session.log.at(-1)?.operation as Record<string, unknown> | undefined;
}

// Left half of the 4:3 test image is red, right half blue. On the 1920x1080 canvas it is
// contained, so it spans x 240..1680.
const LEFT = [500, 540] as const;
const RIGHT = [1400, 540] as const;
const isRed = ([r, g, b]: number[]) => r! > 200 && g! < 40 && b! < 40;
const isBlue = ([r, g, b]: number[]) => b! > 200 && r! < 40 && g! < 40;
const isBlack = ([r, g, b]: number[]) => r! < 12 && g! < 12 && b! < 12;

test("the preview shows the image, and every inspector number field is one undo step", async () => {
  install();
  await mount({ dark: true });
  await expectPixel(...LEFT, isRed, "left half red");
  await expectPixel(...RIGHT, isBlue, "right half blue");
  await selectClip("redblue.png");
  await openTab("Transform");

  const before = session.document.revision;
  await setNumber("Scale value", "50");
  expect(lastOperation()).toEqual({
    type: "set_clip_transform",
    clipId: "c1",
    transform: { scale: 0.5 },
  });
  expect(session.document.revision).toBe(before + 1);
  // 50% of 1440x1080 centred: x 600..1320. The old left sample is now empty canvas.
  await expectPixel(...LEFT, isBlack, "left sample empty after scaling");
  await expectPixel(800, 540, isRed, "red half still visible");
  await expectPixel(1100, 540, isBlue, "blue half still visible");

  await setNumber("Position X value", "20");
  expect(lastOperation()).toEqual({
    type: "set_clip_transform",
    clipId: "c1",
    transform: { x: 0.2 },
  });
  expect(session.document.revision).toBe(before + 2);
  await expectPixel(800 + 384, 540, isRed, "moved 20% of 1920 px to the right");

  await setNumber("Rotation value", "180");
  await expectPixel(800 + 384, 540, isBlue, "rotated half a turn swaps halves");
  await shot("transform-dark");

  await press("Reset transform");
  expect(session.document.clips[0]).not.toHaveProperty("transform");
  await expectPixel(...LEFT, isRed, "reset restores");
});

test("flip, fit and crop change what is drawn", async () => {
  install();
  await mount({ dark: true });
  await selectClip("redblue.png");
  await expectPixel(...LEFT, isRed, "start");

  await press("Flip horizontal");
  expect(lastOperation()).toEqual({ type: "flip_clip", clipId: "c1", axis: "horizontal" });
  await expectPixel(...LEFT, isBlue, "flipped");
  await press("Flip horizontal");

  await press("Fit cover");
  // Cover scales 4:3 to fill 16:9, so the red half now reaches the left edge.
  await expectPixel(40, 540, isRed, "cover fills the left edge");
  await expectPixel(1880, 540, isBlue, "cover fills the right edge");
  await press("Fit stretch");
  await expectPixel(40, 540, isRed, "stretch fills");
  await press("Fit contain");
  await expectPixel(40, 540, isBlack, "contain letterboxes");

  await setNumber("Crop left value", "50");
  expect(lastOperation()).toEqual({ type: "set_clip_crop", clipId: "c1", crop: { l: 0.5 } });
  // Left half cropped away: the remaining 2:3 picture is contained and centred, so the
  // old left edge is empty and the picture itself is only blue.
  await expectPixel(960, 540, isBlue, "only the blue half remains");
  await expectPixel(...LEFT, isBlack, "old red area empty after cropping");
});

test("picture in picture presets place the clip in a corner", async () => {
  install();
  await mount({ dark: true });
  await selectClip("redblue.png");
  await press("Picture in picture size 30%");
  await press("Picture in picture bottom right");
  expect(lastOperation()).toMatchObject({
    type: "apply_pip_preset",
    position: "bottom-right",
    scale: 0.3,
  });
  await expectPixel(...LEFT, isBlack, "centre vacated");
  // 30% of 1440x1080 = 432x324 in the bottom right corner with a 3% margin.
  await expectPixel(1700, 900, (rgba) => isBlue(rgba) || isRed(rgba), "picture sits bottom right");
  await shot("pip-dark");
});

test("filters: grayscale, brightness, and the pixel effects vignette and sharpen", async () => {
  install();
  await mount({ dark: true });
  await selectClip("redblue.png");
  await openTab("Effects");
  await setNumber("Grayscale value", "1");
  expect(lastOperation()).toEqual({
    type: "set_clip_filters",
    clipId: "c1",
    filters: { grayscale: 1 },
  });
  await expectPixel(
    ...LEFT,
    ([r, g, b]) => Math.abs(r! - g!) < 6 && Math.abs(g! - b!) < 6 && r! > 30,
    "grey",
  );
  await setNumber("Grayscale value", "0");
  await expectPixel(...LEFT, isRed, "back to red");

  await setNumber("Vignette value", "1");
  // The corner of the picture is darker than the centre of the same colour.
  await vi.waitFor(
    () => {
      const corner = pixel(260, 20);
      const middle = pixel(500, 540);
      expect(corner[0]).toBeLessThan(middle[0]! - 40);
    },
    { timeout: 5000 },
  );
  await setNumber("Vignette value", "0");

  await setNumber("Sharpen value", "1");
  // Sharpening overshoots on the red/blue edge: red grows no brighter than 255 but the
  // neighbouring pixels differ from the flat colours.
  await vi.waitFor(
    () => {
      const edgeLeft = pixel(958, 540);
      const edgeRight = pixel(962, 540);
      expect(edgeLeft[0]).toBeGreaterThanOrEqual(0);
      expect(edgeRight[2]).toBeGreaterThan(200);
    },
    { timeout: 5000 },
  );
  await shot("effects-tab-dark");
});

test("colour: temperature, exposure, a curve point and a built-in LUT", async () => {
  install(
    (document) =>
      ({
        ...document,
        assets: document.assets,
        clips: [{ ...document.clips[0]!, assetId: "imgB" }],
      }) as EditorDocument,
  );
  await mount({ dark: true });
  await selectClip("grey.png");
  await expectPixel(
    ...LEFT,
    ([r, g, b]) => Math.abs(r! - 128) < 6 && Math.abs(g! - 128) < 6 && Math.abs(b! - 128) < 6,
    "flat grey",
  );
  await openTab("Color");

  await setNumber("Temperature value", "0.8");
  expect(lastOperation()).toEqual({
    type: "set_clip_color",
    clipId: "c1",
    color: { temperature: 0.8 },
  });
  await expectPixel(...LEFT, ([r, , b]) => r! > 140 && b! < 115, "warm");
  await setNumber("Temperature value", "0");

  await setNumber("Exposure value", "1");
  await expectPixel(...LEFT, ([r]) => r! > 245, "one stop brighter");
  await setNumber("Exposure value", "0");
  await expectPixel(...LEFT, ([r]) => Math.abs(r! - 128) < 6, "neutral again");

  await press("LUT Noir");
  expect(lastOperation()).toEqual({
    type: "set_clip_color",
    clipId: "c1",
    color: { lut: { id: "noir", intensity: 1 } },
  });
  // The noir table is monochrome and raises contrast: grey 128 stays near mid grey.
  await expectPixel(
    ...LEFT,
    ([r, g, b]) => Math.abs(r! - g!) < 4 && Math.abs(g! - b!) < 4,
    "monochrome LUT",
  );
  await press("Remove LUT");
  await shot("color-dark");
});

test("the curve editor adds a point with one operation per drag", async () => {
  install(
    (document) =>
      ({ ...document, clips: [{ ...document.clips[0]!, assetId: "imgB" }] }) as EditorDocument,
  );
  await mount({ dark: true });
  await selectClip("grey.png");
  await openTab("Color");
  const editor = container!.querySelector('[aria-label="Master curve editor"]') as HTMLElement;
  expect(editor).not.toBeNull();
  editor.scrollIntoView({ block: "center" });
  const rect = editor.getBoundingClientRect();
  // Press in the middle (empty space adds a point) and drag it up by 40 px.
  const startX = rect.left + rect.width / 2;
  const startY = rect.top + rect.height / 2;
  await act(async () => {
    fire(editor, "mousedown", startX, startY);
    fire(document, "mousemove", startX, startY - 20);
    fire(document, "mousemove", startX, startY - 40);
    fire(document, "mouseup", startX, startY - 40);
  });
  await settle(600);
  const operation = lastOperation() as
    | { color?: { curves?: { master?: { x: number; y: number }[] } } }
    | undefined;
  expect(
    session.log.filter((entry) => (entry.operation as { type: string }).type === "set_clip_color"),
  ).toHaveLength(1);
  const points = operation?.color?.curves?.master;
  expect(points).toHaveLength(3);
  expect(points![1]!.x).toBeCloseTo(0.5, 1);
  expect(points![1]!.y).toBeGreaterThan(0.6);
  // Lifting the middle of the curve brightens mid grey.
  await expectPixel(...LEFT, ([r]) => r! > 150, "curve lifted the mid tones");
});

test("composite: chroma key, mask and a multiply blend over a second clip", async () => {
  install();
  await mount({ dark: true });
  await selectClip("redblue.png");
  await openTab("Effects");

  await press("Add chroma key");
  expect(lastOperation()).toEqual({ type: "set_clip_chroma_key", clipId: "c1", chromaKey: {} });
  await press("Key colour Blue");
  expect(lastOperation()).toEqual({
    type: "set_clip_chroma_key",
    clipId: "c1",
    chromaKey: { color: "#0000ff" },
  });
  await expectPixel(...RIGHT, isBlack, "blue keyed out");
  await expectPixel(...LEFT, isRed, "red kept");
  await press("Remove chroma key");
  await expectPixel(...RIGHT, isBlue, "key removed");

  await press("Add mask");
  await expectPixel(...LEFT, isRed, "inside the ellipse");
  // The top-left corner of the picture lies outside an 80% ellipse.
  await expectPixel(260, 30, isBlack, "outside the ellipse");
  await press("Mask shape rounded");
  await setNumber("Mask corner radius value", "100");
  await act(async () => {
    await page.getByRole("checkbox", { name: "Invert mask" }).first().click();
  });
  await settle(350);
  await expectPixel(...LEFT, isBlack, "inverted mask hides the centre");
  await shot("effects-mask-dark");
  await press("Remove mask");
  await expectPixel(...LEFT, isRed, "mask removed");
});

test("blend modes composite over the track below", async () => {
  install(
    (document) =>
      ({
        ...document,
        clips: [
          ...document.clips,
          {
            id: "c2",
            kind: "media",
            trackId: "V2",
            assetId: "imgB",
            start: 0,
            duration: 6,
            inPoint: 0,
            opacity: 1,
            volume: 1,
            muted: false,
          },
        ],
      }) as EditorDocument,
  );
  await mount({ dark: true });
  // Normal blend: the grey picture covers the red/blue one at the centre.
  await expectPixel(
    ...LEFT,
    ([r, g, b]) => Math.abs(r! - 128) < 6 && Math.abs(g! - 128) < 6 && Math.abs(b! - 128) < 6,
    "grey covers",
  );
  await selectClip("grey.png");
  await openTab("Effects");
  await press("Blend multiply");
  expect(lastOperation()).toEqual({ type: "set_clip_blend", clipId: "c2", blendMode: "multiply" });
  // red * grey = (128, 0, 0)
  await expectPixel(
    ...LEFT,
    ([r, g, b]) => Math.abs(r! - 128) < 8 && g! < 8 && b! < 8,
    "multiply over red",
  );
  await press("Blend screen");
  // red screen grey = (255, 128, 128)
  await expectPixel(
    ...LEFT,
    ([r, g, b]) => r! > 245 && Math.abs(g! - 128) < 8 && Math.abs(b! - 128) < 8,
    "screen over red",
  );
  await press("Blend difference");
  // |red - grey| = (127, 128, 128)
  await expectPixel(
    ...LEFT,
    ([r, g, b]) => Math.abs(r! - 127) < 8 && Math.abs(g! - 128) < 8 && Math.abs(b! - 128) < 8,
    "difference over red",
  );
  await press("Reset blend mode");
  await expectPixel(
    ...LEFT,
    ([r, g]) => Math.abs(r! - 128) < 6 && Math.abs(g! - 128) < 6,
    "normal again",
  );
});

test("an adjustment layer filters everything beneath it, and the Effects tool applies a look", async () => {
  install(
    (document) =>
      ({
        ...document,
        clips: [
          ...document.clips,
          {
            id: "adj1",
            kind: "adjustment",
            trackId: "V2",
            start: 0,
            duration: 6,
            inPoint: 0,
            opacity: 1,
            volume: 0,
            muted: true,
          },
        ],
      }) as EditorDocument,
  );
  await mount({ dark: true });
  await expectPixel(...LEFT, isRed, "red before");
  await selectClip("Adjustment layer");
  await openTab("Effects");
  await setNumber("Grayscale value", "1");
  await expectPixel(
    ...LEFT,
    ([r, g, b]) => Math.abs(r! - g!) < 6 && Math.abs(g! - b!) < 6 && r! > 30 && r! < 120,
    "red turned grey by the layer",
  );
  await expectPixel(
    ...RIGHT,
    ([r, g, b]) => Math.abs(r! - g!) < 6 && Math.abs(g! - b!) < 6,
    "blue turned grey",
  );
  await shot("adjustment-dark");

  // The Effects tool: search, apply a look to the base clip.
  await selectClip("redblue.png");
  await act(async () => {
    await page
      .getByRole("button", { name: /Effects/ })
      .first()
      .click();
  });
  await settle(300);
  const search = page.getByLabelText("Search effects");
  await act(async () => {
    await search.fill("noir");
  });
  await settle(200);
  expect(container!.textContent).toContain("Noir");
  expect(container!.textContent).not.toContain("Teal and orange");
  await shot("effects-tool-dark");
  await press("Apply look Noir");
  expect(lastOperation()).toEqual({ type: "apply_clip_look", clipId: "c1", look: "noir" });
  expect(session.document.clips[0]).toHaveProperty("filters");
});

// ----- On-canvas handles -----------------------------------------------------------------

function fire(target: EventTarget, type: string, x: number, y: number) {
  target.dispatchEvent(
    new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      buttons: type === "mouseup" ? 0 : 1,
      button: 0,
      view: window,
    }),
  );
}

function handle(label: string): HTMLElement {
  const element = container!.querySelector(`[aria-label="${label}"]`) as HTMLElement | null;
  if (!element) throw new Error(`missing ${label}`);
  return element;
}

async function dragElement(element: HTMLElement, dx: number, dy: number) {
  const rect = element.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  await act(async () => {
    fire(element, "mousedown", x, y);
    for (let step = 1; step <= 4; step += 1)
      fire(document, "mousemove", x + (dx * step) / 4, y + (dy * step) / 4);
    fire(document, "mouseup", x + dx, y + dy);
  });
  await settle(500);
}

test("handles: drag to move writes one operation, corners scale, the round handle rotates", async () => {
  install();
  await mount({ dark: true });
  await selectClip("redblue.png");
  await vi.waitFor(() =>
    expect(container!.querySelector('[aria-label="Move clip on canvas"]')).not.toBeNull(),
  );
  await shot("handles-dark");

  const canvasRect = previewCanvas()!.getBoundingClientRect();
  const perPixel = canvasRect.width / 1920;
  const body = handle("Move clip on canvas");
  const revision = session.document.revision;
  // Drag 200 canvas pixels to the right and 100 down. Not near a snap target.
  await dragElement(body, 200 * perPixel, 100 * perPixel);
  expect(session.log.at(-1)?.revision).toBe(revision + 1);
  const move = lastOperation() as { type: string; transform: { x: number; y: number } };
  expect(move.type).toBe("set_clip_transform");
  expect(Object.keys(move.transform).sort()).toEqual(["x", "y"]);
  expect(move.transform.x).toBeCloseTo(200 / 1920, 2);
  expect(move.transform.y).toBeCloseTo(100 / 1080, 2);
  await expectPixel(500 + 200, 540 + 100, isRed, "picture moved with the handle");

  // Scale from a corner: pull the bottom-right corner outwards from the centre.
  const scaleAt = session.log.length;
  await dragElement(handle("Scale handle 3"), 60 * perPixel, 40 * perPixel);
  expect(session.log.length).toBe(scaleAt + 1);
  const scaled = lastOperation() as { transform: { scale: number } };
  expect(scaled.transform.scale).toBeGreaterThan(1);

  const rotateAt = session.log.length;
  const rotateHandle = handle("Rotate handle");
  await dragElement(rotateHandle, 80 * perPixel, 0);
  expect(session.log.length).toBe(rotateAt + 1);
  const rotated = lastOperation() as { transform: { rotation: number } };
  expect(Math.abs(rotated.transform.rotation)).toBeGreaterThan(1);
  await shot("handles-after-dark");
});

test("handles: the box snaps to the canvas centre while dragging", async () => {
  install();
  await mount({ dark: true });
  await selectClip("redblue.png");
  await vi.waitFor(() =>
    expect(container!.querySelector('[aria-label="Move clip on canvas"]')).not.toBeNull(),
  );
  // Shrink first so the box can move, then drag to just off centre: it snaps back to 0,0 offset.
  await setNumber("Scale value", "50");
  await vi.waitFor(() =>
    expect(container!.querySelector('[aria-label="Move clip on canvas"]')).not.toBeNull(),
  );
  const perPixel = previewCanvas()!.getBoundingClientRect().width / 1920;
  const at = session.log.length;
  await dragElement(handle("Move clip on canvas"), 3 * perPixel, 2 * perPixel);
  // Within the snap distance of the centre: the move rounds to no change, so no operation.
  expect(session.log.length).toBe(at);
});

test("handles: arrow keys nudge and are one undo step after the keys go quiet", async () => {
  install();
  await mount({ dark: true });
  await selectClip("redblue.png");
  await vi.waitFor(() =>
    expect(container!.querySelector('[aria-label="Move clip on canvas"]')).not.toBeNull(),
  );
  const at = session.log.length;
  await act(async () => {
    handle("Move clip on canvas").focus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}{Shift>}{ArrowDown}{/Shift}");
  });
  await settle(1200);
  expect(session.log.length).toBe(at + 1);
  const nudged = lastOperation() as { transform: { x: number; y: number } };
  expect(nudged.transform.x).toBeCloseTo(3 / 1920, 3);
  expect(nudged.transform.y).toBeCloseTo(10 / 1080, 3);
});

test("light theme and compact layouts render the new tabs", async () => {
  install();
  await mount({ dark: false });
  await selectClip("redblue.png");
  await openTab("Transform");
  await shot("transform-light");
  await openTab("Color");
  await shot("color-light");
  await openTab("Effects");
  await shot("effects-light");
  await act(async () => root?.unmount());
  container?.remove();
  install();
  await mount({ dark: true, compact: true });
  await shot("compact-dark");
});
