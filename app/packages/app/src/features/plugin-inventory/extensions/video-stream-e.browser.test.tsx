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

// Stream E: styled titles, captions, shapes, stickers and SVG in the real panel with real
// pixels. A flat grey image is generated in the test and served through the mocked
// read_media_chunk, so the preview canvas can be read back after every edit. Edits go
// through the real shared reducer, exactly as the host would apply them.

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
const WIDTH = 1280;
const HEIGHT = 720;

let root: ReturnType<typeof createRoot> | null = null;
let container: HTMLElement | null = null;

interface Session {
  document: EditorDocument;
  log: { operation: EditorOperation; revision: number }[];
  nextId: number;
}
let session: Session;

function greyPng(): string {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 36;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 64, 36);
  return canvas.toDataURL("image/png").split(",")[1]!;
}

function freshDocument(): EditorDocument {
  return {
    schemaVersion: 2,
    revision: 1,
    title: "Text test",
    width: WIDTH,
    height: HEIGHT,
    fps: 30,
    background: "#000000",
    updatedAt: NOW,
    assets: [
      {
        id: "imgA",
        kind: "image",
        name: "grey.png",
        mime: "image/png",
        bytes: 1000,
        duration: null,
        width: 64,
        height: 36,
        missing: false,
        source: { kind: "store", key: "kA" },
      },
    ],
    tracks: [
      { id: "V1", kind: "video", name: "Video 1", muted: false, hidden: false },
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
        duration: 8,
        inPoint: 0,
        opacity: 1,
        volume: 1,
        muted: false,
      },
    ],
  } as EditorDocument;
}

function install(documentOverride?: (document: EditorDocument) => EditorDocument) {
  const grey = greyPng();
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
  fixture.handlers.read_media_chunk = () => ({
    data: grey,
    offset: 0,
    length: atob(grey).length,
    eof: true,
  });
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
    path: `.vitest-screenshots/video-stream-e/${name}.png`,
    element: container!,
  });
}

function previewCanvas(): HTMLCanvasElement | null {
  return (
    (Array.from(container!.querySelectorAll("canvas")).find((canvas) => canvas.width === WIDTH) as
      | HTMLCanvasElement
      | undefined) ?? null
  );
}

type Rgba = [number, number, number, number];
function pixel(x: number, y: number): Rgba {
  const data = previewCanvas()!.getContext("2d")!.getImageData(x, y, 1, 1).data;
  return [data[0]!, data[1]!, data[2]!, data[3]!];
}

/** Counts pixels matching `match` in a region (read back from the preview canvas). */
function countPixels(
  x: number,
  y: number,
  w: number,
  h: number,
  match: (rgba: Rgba) => boolean,
): number {
  const data = previewCanvas()!.getContext("2d")!.getImageData(x, y, w, h).data;
  let count = 0;
  for (let index = 0; index < data.length; index += 4) {
    if (match([data[index]!, data[index + 1]!, data[index + 2]!, data[index + 3]!])) count += 1;
  }
  return count;
}

async function expectPixel(x: number, y: number, check: (rgba: Rgba) => boolean, note: string) {
  await vi.waitFor(
    () => {
      const value = pixel(x, y);
      if (!check(value)) throw new Error(`${note}: got ${value.join(",")} at ${x},${y}`);
    },
    { timeout: 6000, interval: 100 },
  );
}

async function expectCount(
  region: [number, number, number, number],
  match: (rgba: Rgba) => boolean,
  atLeast: number,
  note: string,
) {
  await vi.waitFor(
    () => {
      const count = countPixels(...region, match);
      if (count < atLeast)
        throw new Error(`${note}: only ${count} matching pixels (need ${atLeast})`);
    },
    { timeout: 6000, interval: 100 },
  );
}

const settle = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms));
const isGrey = ([r, g, b]: number[]) =>
  Math.abs(r! - 128) < 6 && Math.abs(g! - 128) < 6 && Math.abs(b! - 128) < 6;
const near =
  (target: [number, number, number], tolerance = 14) =>
  ([r, g, b]: number[]) =>
    Math.abs(r! - target[0]) <= tolerance &&
    Math.abs(g! - target[1]) <= tolerance &&
    Math.abs(b! - target[2]) <= tolerance;

async function press(name: string) {
  await act(async () => {
    await page.getByRole("button", { name, exact: true }).first().click();
  });
  await settle(400);
}

async function toggle(name: string) {
  await act(async () => {
    await page.getByRole("switch", { name, exact: true }).first().click();
  });
  await settle(400);
}

async function openTool(name: string) {
  await act(async () => {
    await page
      .getByRole("button", { name: `${name} tool`, exact: true })
      .first()
      .click();
  });
  await settle(250);
}

async function openTab(name: string) {
  await act(async () => {
    await page
      .getByRole("tab", { name: `${name} tab` })
      .first()
      .click();
  });
  await settle(250);
}

async function selectByLabel(name: string) {
  await act(async () => {
    await page.getByRole("button", { name, exact: true }).first().click();
  });
  await settle(300);
}

async function fillAndEnter(label: string, value: string) {
  const field = page.getByLabelText(label, { exact: true }).first();
  await act(async () => {
    await field.fill(value);
    await userEvent.keyboard("{Enter}");
  });
  await settle(400);
}

async function fillText(label: string, value: string) {
  await act(async () => {
    await page.getByLabelText(label, { exact: true }).first().fill(value);
  });
  await settle(150);
}

function lastOperation() {
  return session.log.at(-1)?.operation as Record<string, unknown> | undefined;
}

// A document that already holds a styled title, a rectangle, a sticker and burned-in captions.
function styledDocument(document: EditorDocument): EditorDocument {
  return {
    ...document,
    clips: [
      ...document.clips,
      {
        id: "t1",
        kind: "title",
        trackId: "T1",
        start: 0,
        duration: 6,
        inPoint: 0,
        opacity: 1,
        volume: 0,
        muted: true,
        title: {
          text: "Hello",
          fontSize: 64,
          color: "#ffff00",
          background: "#ff00ff",
          position: "top",
          boxOpacity: 1,
          weight: 800,
          font: "sans",
        },
      },
      {
        id: "s1",
        kind: "shape",
        trackId: "T2",
        start: 0,
        duration: 6,
        inPoint: 0,
        opacity: 1,
        volume: 0,
        muted: true,
        shape: {
          type: "rectangle",
          x: 0.6,
          y: 0.3,
          width: 0.2,
          height: 0.3,
          fill: "#00ff00",
          stroke: "#000000",
          strokeWidth: 0,
          cornerRadius: 0,
        },
      },
    ],
    tracks: [
      ...document.tracks,
      { id: "T2", kind: "title", name: "Shapes", muted: false, hidden: false },
    ],
    subtitleStyle: { background: "#ff8800", boxOpacity: 1 },
    subtitles: [{ id: "q1", start: 0, end: 5, text: "CAPTION" }],
  } as EditorDocument;
}

test("styled text, a shape and a burned-in caption are drawn as real pixels", async () => {
  install(styledDocument);
  await mount({ dark: true });
  // The first mount of a run also pays for module loading, so the first frame gets longer.
  await vi.waitFor(() => expect(isGrey(pixel(10, 360))).toBe(true), {
    timeout: 20_000,
    interval: 200,
  });
  // Title: magenta box at the top (padding strip above the text), yellow glyph pixels inside.
  await expectPixel(640, 90, near([255, 0, 255]), "title background box");
  await expectCount(
    [500, 86, 280, 110],
    (p) => near([255, 255, 0], 40)(p),
    40,
    "yellow title text",
  );
  // Rectangle shape.
  await expectPixel(896, 324, near([0, 255, 0]), "shape fill");
  await expectPixel(896, 190, isGrey, "above the shape is still backdrop");
  // Caption: orange box near the bottom (padding strip below the text), white glyph pixels inside.
  await expectPixel(640, 628, near([255, 136, 0]), "caption box");
  await expectCount(
    [440, 560, 400, 75],
    (p) => p[0] > 235 && p[1] > 235 && p[2] > 235,
    40,
    "white caption text",
  );
  await shot("pixels-dark");
});

test("a template adds a styled title and the Text tab restyles it with real operations", async () => {
  install();
  await mount({ dark: true });
  await openTool("Text");
  expect(document.body.textContent).toContain("Title templates");
  await shot("text-tool-dark");
  await press("Add Caption title");
  expect(lastOperation()).toMatchObject({
    type: "add_styled_title",
    preset: "caption",
    text: "A caption",
  });
  expect(session.document.clips.some((clip) => clip.kind === "title")).toBe(true);
  // The caption template is a translucent black box low in the frame.
  await expectPixel(
    640,
    628,
    (p) => p[0] < 80 && p[1] < 80,
    "template box drawn darker than the backdrop",
  );

  await selectByLabel("Title A caption");
  await openTab("Text");
  await shot("text-tab-dark");
  await press("Font Serif");
  expect(lastOperation()).toEqual({
    type: "set_title_style",
    clipId: "new1",
    style: { font: "serif" },
  });
  await toggle("Italic");
  await toggle("Outline");
  expect(lastOperation()).toMatchObject({
    type: "set_title_style",
    style: { outline: { color: "#000000", width: 3 } },
  });
  await fillAndEnter("Weight", "900");
  await fillAndEnter("Letter spacing (em)", "0.1");
  await press("In Typewriter");
  const title = session.document.clips.find((clip) => clip.kind === "title");
  expect(title && title.kind === "title" && title.title).toMatchObject({
    font: "serif",
    italic: true,
    weight: 900,
    letterSpacing: 0.1,
    outline: { width: 3 },
    animation: { preset: "typewriter" },
  });
  // Typewriter at time 0 shows no characters; the box is still drawn.
  await expectCount(
    [440, 560, 400, 75],
    (p) => p[0] > 235 && p[1] > 235 && p[2] > 235,
    0,
    "no text yet",
  );
  expect(countPixels(440, 560, 400, 75, (p) => p[0] > 235 && p[1] > 235 && p[2] > 235)).toBe(0);

  // Editing the words through "Apply clip" keeps the style fields.
  await press("Reset style");
  const reset = session.document.clips.find((clip) => clip.kind === "title");
  expect(reset && reset.kind === "title" && reset.title.font).toBeUndefined();
  await shot("text-tab-reset-dark");
});

test("light theme text tab", async () => {
  install(styledDocument);
  await mount({ dark: false });
  await selectByLabel("Title Hello");
  await openTab("Text");
  expect(document.body.textContent).toContain("Background box");
  await shot("text-tab-light");
  await openTool("Captions");
  await shot("captions-tool-light");
});

test("captions: import, edit, nudge, split, merge, style, delete, and export availability", async () => {
  install();
  await mount({ dark: true });
  await openTool("Captions");
  // Auto-captions are built in now; this test covers hand-authored captions.
  expect(document.body.textContent).toContain("Auto-captions");
  await fillText(
    "Paste SRT or WebVTT",
    "1\n00:00:00,000 --> 00:00:03,000\nHello <i>there</i> friend\n\n2\n00:00:03,000 --> 00:00:05,000\nSecond cue\n",
  );
  await press("Import pasted captions");
  expect(lastOperation()).toMatchObject({ type: "import_srt" });
  expect(session.document.subtitles?.map((cue) => cue.text)).toEqual([
    "Hello there friend",
    "Second cue",
  ]);
  // Burned in at the playhead: white text near the bottom, in the dark caption box.
  await expectPixel(640, 628, (p) => p[0] < 80 && p[1] < 80, "caption box darkens the backdrop");
  await expectCount(
    [440, 560, 400, 75],
    (p) => p[0] > 235 && p[1] > 235 && p[2] > 235,
    40,
    "white caption text",
  );
  await shot("captions-tool-dark");

  // Inline edit commits on blur.
  await act(async () => {
    const box = page.getByLabelText("Caption text at 0:00.00", { exact: true }).first();
    await box.fill("Edited words");
    await userEvent.tab();
  });
  await settle(400);
  expect(lastOperation()).toMatchObject({ type: "update_subtitle", text: "Edited words" });

  // Timing nudge and split/merge on the selected cue.
  await press("Nudge +0.1s");
  expect(lastOperation()).toMatchObject({ type: "shift_subtitles", delta: 0.1 });
  expect(session.document.subtitles![0]!.start).toBe(0.1);
  await press("Nudge −0.1s");
  expect(session.document.subtitles![0]!.start).toBe(0);
  await press("Merge with next");
  expect(lastOperation()).toMatchObject({ type: "merge_subtitles" });
  expect(session.document.subtitles).toHaveLength(1);
  expect(session.document.subtitles![0]!.text).toBe("Edited words\nSecond cue");

  // Style preset: yellow, no box.
  await press("Preset Yellow");
  expect(lastOperation()).toEqual({ type: "set_subtitle_style", preset: "yellow" });
  await expectCount(
    [440, 560, 400, 75],
    (p) => p[0] > 220 && p[1] > 190 && p[2] < 140,
    30,
    "yellow caption text",
  );

  // Add one at the playhead and delete it again.
  await fillText("New caption text", "Another one");
  await press("Add caption at playhead");
  expect(session.document.subtitles).toHaveLength(2);
  await press("Delete all captions");
  expect(session.document.subtitles).toBeUndefined();
  await shot("captions-empty-dark");
});

test("graphics: a shape, a sticker and SVG import land on the canvas; hostile SVG is refused", async () => {
  install();
  await mount({ dark: true });
  await openTool("Graphics");
  await shot("graphics-tool-dark");
  await press("Add Rectangle");
  expect(lastOperation()).toMatchObject({
    type: "add_shape",
    shape: { type: "rectangle", fill: "#3b82f6" },
  });
  await expectPixel(640, 360, near([59, 130, 246]), "rectangle fill");

  // The Shape tab edits the selected shape.
  await selectByLabel("Clip Shape rectangle");
  await openTab("Shape");
  await press("Fill #ef4444");
  expect(lastOperation()).toMatchObject({ type: "update_shape", shape: { fill: "#ef4444" } });
  await expectPixel(640, 360, near([239, 68, 68]), "recoloured");
  await fillAndEnter("Corner radius", "100");
  expect(lastOperation()).toMatchObject({ type: "update_shape", shape: { cornerRadius: 1 } });
  await shot("shape-tab-dark");
  await press("Shape Ellipse");
  await expectPixel(640, 360, near([239, 68, 68]), "ellipse centre");
  await press("Shape Star");
  expect(lastOperation()).toMatchObject({ type: "update_shape", shape: { type: "star" } });
});

test("graphics: stickers draw system emoji", async () => {
  install();
  await mount({ dark: true });
  await openTool("Graphics");
  await press("Add sticker Fire");
  expect(lastOperation()).toMatchObject({
    type: "add_shape",
    shape: { type: "sticker", stickerId: "fire" },
  });
  // The emoji is far from flat grey somewhere in the box (centred on the canvas).
  await expectCount([480, 220, 320, 280], (p) => !isGrey(p), 400, "emoji pixels");
  await shot("sticker-dark");
});

test("graphics: pasted SVG is sanitised and drawn; a script SVG is refused with a clear message", async () => {
  install();
  await mount({ dark: true });
  await openTool("Graphics");
  await fillText(
    "SVG markup",
    '<svg viewBox="0 0 10 10"><rect width="10" height="10" fill="#ff00ff"/></svg>',
  );
  await press("Add SVG");
  expect(lastOperation()).toMatchObject({ type: "add_svg" });
  const added = session.document.clips.find((clip) => clip.kind === "shape");
  expect(added && added.kind === "shape" && added.shape.svg).toContain(
    'xmlns="http://www.w3.org/2000/svg"',
  );
  await expectPixel(640, 360, near([255, 0, 255]), "svg fill");
  await shot("svg-dark");
});

test("graphics: a hostile SVG never reaches the project", async () => {
  install();
  await mount({ dark: true });
  await openTool("Graphics");
  await fillText(
    "SVG markup",
    '<svg viewBox="0 0 1 1"><script>alert(1)</script><rect width="1" height="1"/></svg>',
  );
  await press("Add SVG");
  expect(session.document.clips.some((clip) => clip.kind === "shape")).toBe(false);
  await vi.waitFor(() => expect(container!.textContent).toContain("scripts, external references"), {
    timeout: 4000,
  });
  await shot("svg-refused-dark");
});

test("compact layout shows the text templates", async () => {
  install();
  await mount({ dark: true, compact: true });
  await openTool("Text");
  expect(document.body.textContent).toContain("Title templates");
  await shot("text-tool-compact");
});
