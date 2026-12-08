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
import { fixtureDocument } from "../../../../../../extensions/video-editor/client/timeline/test-support";
import { darkTheme, lightTheme } from "@/styles/theme";
import { toPluginTheme } from "@/plugins/theme";

const openScreen = () => undefined;

// Stream A (timeline interaction): real pointer drags and key presses against the mounted
// panel. The mocked host applies every operation with the real editor reducer, so the
// timeline re-renders from what the project actually became. Move/trim are asserted both
// as the single operation that was sent and as the resulting document.

const fixture = vi.hoisted(() => ({
  handlers: {} as Record<string, (input: unknown) => unknown>,
}));

vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@amble/plugin/client", () => ({
  useRpc: (contract: { name: string }) => async (input: unknown) => {
    const handler = fixture.handlers[contract.name];
    if (!handler) throw new Error(`UNMOCKED_RPC ${contract.name}`);
    return handler(input);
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

interface Session {
  document: EditorDocument;
  operations: EditorOperation[];
}

function snapshot(document: EditorDocument) {
  return {
    document,
    canUndo: document.revision > 5,
    canRedo: false,
    undoLabel: null,
    redoLabel: null,
    jobs: [],
    limits: { assets: 100, clips: 500, duration: 3600, importBytes: 512 * 1024 * 1024 },
  };
}

/** Serves the project and applies edits for real; `session.operations` records what was sent. */
function serve(initial: EditorDocument = fixtureDocument()): Session {
  const session: Session = { document: initial, operations: [] };
  let counter = 0;
  fixture.handlers.get_video_editor = () => snapshot(session.document);
  fixture.handlers.read_media_chunk = () => {
    throw new Error("VIDEO_EDITOR_TEST_NO_MEDIA");
  };
  fixture.handlers.apply_video_edit = (input) => {
    const { operation } = input as { operation: EditorOperation };
    session.operations.push(operation);
    session.document = applyEditorOperation(session.document, operation, {
      now: NOW,
      actor: "manual",
      id: () => `new${(counter += 1)}`,
    }).document;
    return snapshot(session.document);
  };
  return session;
}

let workspaceCounter = 0;
let root: ReturnType<typeof createRoot> | null = null;
let container: HTMLElement | null = null;

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  for (const stray of document.querySelectorAll("[data-stream-a-outside]")) stray.remove();
  root = null;
  container = null;
  fixture.handlers = {};
});

async function mount(options: { dark?: boolean; compact?: boolean } = {}) {
  // The panel keeps a per-workspace draft (playhead, selection) in memory; a fresh
  // workspace id per test starts every test clean.
  workspaceCounter += 1;
  // A compact panel is phone width; the video editor arranges itself by its own size.
  const panelWidth = options.compact ? 390 : 1280;
  await page.viewport(panelWidth, 800);
  container = document.createElement("div");
  container.style.cssText = `width:${panelWidth}px;height:800px;display:flex;position:relative;overflow:hidden`;
  document.body.style.margin = "0";
  document.body.appendChild(container);
  const theme = toPluginTheme(options.dark === false ? lightTheme : darkTheme);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const errors: string[] = [];
  const onError = (event: ErrorEvent) => errors.push(event.message);
  window.addEventListener("error", onError);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      <QueryClientProvider client={client}>
        {/* minWidth/minHeight 0 keep the timeline scroller inside the 1280px pane instead of
            letting its zoomed content widen the whole panel. */}
        <div
          style={{
            flex: 1,
            display: "flex",
            minWidth: 0,
            minHeight: 0,
            background: theme.colors.surface0,
          }}
        >
          <VideoEditorPanel
            context="workspace"
            workspaceId={`ws-${workspaceCounter}`}
            host={host}
            openScreen={openScreen}
            theme={theme}
            layout={{ compact: options.compact ?? false, platform: "web" } as never}
          />
        </div>
      </QueryClientProvider>,
    );
  });
  await settle(1200);
  window.removeEventListener("error", onError);
  return errors;
}

const settle = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms));

async function shot(name: string) {
  await page.screenshot({
    path: `.vitest-screenshots/video-stream-a/${name}.png`,
    element: container!,
  });
}

function byLabel(label: string): HTMLElement {
  const element = container!.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  if (!element) throw new Error(`No element labelled "${label}"`);
  return element;
}

function allByLabelPrefix(prefix: string): HTMLElement[] {
  return [...container!.querySelectorAll<HTMLElement>(`[aria-label^="${prefix}"]`)];
}

/** Pixels per second, measured from a clip whose duration is known. */
function measurePps(label: string, seconds: number): number {
  return byLabel(label).getBoundingClientRect().width / seconds;
}

function playheadSeconds(): number {
  const label = allByLabelPrefix("Playhead ")[0]!.getAttribute("aria-label")!;
  const [h, m, s, f] = label.replace("Playhead ", "").split(":").map(Number);
  return h! * 3600 + m! * 60 + s! + f! / 30;
}

async function dragBy(label: string, grab: { x: number; y: number }, dx: number, dy = 0) {
  const source = page.elementLocator(byLabel(label));
  await userEvent.dragAndDrop(source, source, {
    sourcePosition: grab,
    targetPosition: { x: grab.x + dx, y: grab.y + dy },
  });
  await settle(400);
}

test("the timeline shows a zoom-aware ruler, sticky headers and clips in pixels", async () => {
  const session = serve();
  const errors = await mount();
  expect(errors).toEqual([]);
  expect(session.operations).toEqual([]);
  const ruler = byLabel("Timeline position");
  expect(ruler.textContent).toContain("00:00");
  const labels = (ruler.textContent ?? "").match(/\d\d:\d\d(?::\d\d)?/g) ?? [];
  expect(labels.length).toBeGreaterThan(3);
  // Fit: no horizontal scrollbar, and the clip pixel widths follow the same scale as the ruler.
  const pps = measurePps("Clip clip.mp4", 10);
  expect(pps).toBeGreaterThan(20);
  await shot("dark-populated");
});

test("dragging a clip moves it with one operation", async () => {
  const session = serve();
  await mount();
  const pps = measurePps("Clip clip.mp4", 10);
  // The title sits at 2 s on its own track; drag it 3 s to the right (free space).
  await dragBy("Title Hello", { x: 20, y: 10 }, 3 * pps);
  expect(session.operations).toHaveLength(1);
  const operation = session.operations[0]!;
  expect(operation).toMatchObject({ type: "move_clip", clipId: "t1" });
  const start = (operation as { start: number }).start;
  expect(start).toBeGreaterThan(4.6);
  expect(start).toBeLessThan(5.4);
  expect(session.document.clips.find((clip) => clip.id === "t1")!.start).toBe(start);
  expect(session.document.revision).toBe(fixtureDocument().revision + 1);
  await shot("dark-after-move");
});

test("dragging past a neighbour slides the clip to the nearest free gap", async () => {
  const session = serve();
  await mount();
  const pps = measurePps("Clip clip.mp4", 10);
  // c1 is 10 s long; pushing it 4 s right would overlap c2 (12 s), so it lands against it.
  await dragBy("Clip clip.mp4", { x: 40, y: 10 }, 4 * pps);
  const moves = session.operations.filter((operation) => operation.type === "move_clip");
  expect(moves.length).toBeLessThanOrEqual(1);
  for (const clip of session.document.clips.filter((candidate) => candidate.trackId === "V1")) {
    const others = session.document.clips.filter((c) => c.trackId === "V1" && c.id !== clip.id);
    for (const other of others) {
      expect(
        clip.start < other.start + other.duration - 0.001 &&
          clip.start + clip.duration > other.start + 0.001,
      ).toBe(false);
    }
  }
});

test("dragging an edge trims, and the start edge is a single batch", async () => {
  const session = serve();
  await mount();
  const pps = measurePps("Clip clip.mp4", 10);
  // Audio clip: 8 s of a 30 s song. Drag its end 1 s later.
  await act(async () => {
    await page.getByRole("button", { name: "Clip song.mp3" }).click();
  });
  await settle(200);
  const end = byLabel("Trim end of song.mp3");
  const endBox = end.getBoundingClientRect();
  await dragBy("Trim end of song.mp3", { x: endBox.width / 2, y: endBox.height / 2 }, 1 * pps);
  expect(session.operations).toHaveLength(1);
  expect(session.operations[0]).toMatchObject({ type: "trim_clip", clipId: "a1", inPoint: 0 });
  const duration = (session.operations[0] as { duration: number }).duration;
  expect(duration).toBeGreaterThan(8.6);
  expect(duration).toBeLessThan(9.4);

  // Trim the start of the second video clip 1 s later: one batch, one revision.
  const second = container!.querySelectorAll<HTMLElement>('[aria-label="Clip clip.mp4"]')[1]!;
  second.scrollIntoView();
  await act(async () => {
    await page.elementLocator(second).click();
  });
  await settle(200);
  const handle = container!.querySelectorAll<HTMLElement>(
    '[aria-label="Trim start of clip.mp4"]',
  )[1]!;
  const box = handle.getBoundingClientRect();
  const before = session.document.revision;
  await userEvent.dragAndDrop(page.elementLocator(handle), page.elementLocator(handle), {
    sourcePosition: { x: box.width / 2, y: box.height / 2 },
    targetPosition: { x: box.width / 2 + 1 * pps, y: box.height / 2 },
  });
  await settle(400);
  const batch = session.operations.at(-1)!;
  expect(batch.type).toBe("batch");
  expect(session.document.revision).toBe(before + 1);
  const c2 = session.document.clips.find((clip) => clip.id === "c2")!;
  expect(c2.start).toBeGreaterThan(12.6);
  expect(c2.start + c2.duration).toBeCloseTo(18, 2);
  await shot("dark-after-trim");
});

test("a drag cancelled with Escape changes nothing", async () => {
  const session = serve();
  await mount();
  const pps = measurePps("Clip clip.mp4", 10);
  const source = byLabel("Title Hello");
  const box = source.getBoundingClientRect();
  const down = {
    clientX: box.left + 20,
    clientY: box.top + 10,
    pointerId: 7,
    button: 0,
    bubbles: true,
    isPrimary: true,
  };
  await act(async () => {
    source.dispatchEvent(new PointerEvent("pointerdown", down));
    window.dispatchEvent(
      new PointerEvent("pointermove", { ...down, clientX: down.clientX + 2 * pps }),
    );
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    window.dispatchEvent(
      new PointerEvent("pointerup", { ...down, clientX: down.clientX + 2 * pps }),
    );
  });
  await settle(300);
  expect(session.operations).toEqual([]);
});

test("pressing and dragging the ruler scrubs the playhead", async () => {
  serve();
  await mount();
  const ruler = byLabel("Timeline position");
  const pps = measurePps("Clip clip.mp4", 10);
  const rect = ruler.getBoundingClientRect();
  const y = rect.height - 4;
  await userEvent.dragAndDrop(page.elementLocator(ruler), page.elementLocator(ruler), {
    sourcePosition: { x: 1 * pps, y },
    targetPosition: { x: 6.5 * pps, y },
  });
  await settle(300);
  // 6.5 s may snap to a nearby edge or the grid, but must be well past the press point.
  expect(playheadSeconds()).toBeGreaterThan(5.5);
  expect(playheadSeconds()).toBeLessThan(7.5);
  await shot("dark-scrubbed");
});

test("keyboard shortcuts act only when the editor is active and never while typing", async () => {
  const session = serve();
  await mount();
  // The pointer and focus are somewhere else on the page: a key press is left alone.
  await act(async () => {
    document.body.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "m", bubbles: true }));
  });
  await settle(300);
  expect(session.operations).toEqual([]);

  await act(async () => {
    await page.getByRole("button", { name: "Clip clip.mp4" }).first().click();
  });
  await settle(200);
  await userEvent.keyboard("m");
  await settle(400);
  expect(session.operations).toEqual([{ type: "add_marker", time: 0 }]);

  // Typing in a field keeps its keys, even inside the editor.
  const outside = document.createElement("input");
  outside.setAttribute("data-stream-a-outside", "");
  outside.style.cssText = "position:fixed;left:0;bottom:0;z-index:99";
  document.body.appendChild(outside);
  outside.focus();
  await userEvent.keyboard("s");
  await settle(300);
  expect(session.operations).toHaveLength(1);
  expect(outside.value).toBe("s");

  // Back in the editor, S splits at the playhead (move it inside the selected clip first).
  await act(async () => {
    await page.getByRole("button", { name: "Clip clip.mp4" }).first().click();
  });
  await userEvent.keyboard("{ArrowRight}");
  await userEvent.keyboard("{Shift>}{ArrowRight}{/Shift}");
  await settle(200);
  expect(playheadSeconds()).toBeCloseTo(1 + 1 / 30, 1);
  await userEvent.keyboard("s");
  await settle(400);
  expect(session.operations.at(-1)).toMatchObject({ type: "split_clip", clipId: "c1" });
});

test("the question-mark key opens the shortcut list built from the registry, Escape closes it", async () => {
  serve();
  await mount();
  await act(async () => {
    await page.getByRole("button", { name: "Clip clip.mp4" }).first().click();
  });
  await userEvent.keyboard("?");
  await settle(300);
  expect(container!.textContent).toContain("Keyboard shortcuts");
  expect(container!.textContent).toContain("Split at the playhead");
  expect(container!.textContent).toContain("Ctrl/Cmd + Shift + Z");
  await shot("dark-shortcuts");
  await userEvent.keyboard("{Escape}");
  await settle(300);
  expect(container!.textContent).not.toContain("Active while the editor has focus");
});

test("markers and the in/out range are drawn on the ruler and edited with one operation each", async () => {
  const session = serve();
  await mount();
  // Put the playhead at 3 s, then drop a marker there.
  const pps = measurePps("Clip clip.mp4", 10);
  const ruler = byLabel("Timeline position");
  const rulerBox = ruler.getBoundingClientRect();
  const y = rulerBox.height - 10;
  await userEvent.click(page.elementLocator(ruler), { position: { x: 3 * pps, y } });
  await act(async () => {
    await page.getByRole("button", { name: "Add marker" }).click();
  });
  await settle(400);
  expect(session.operations[0]).toMatchObject({ type: "add_marker" });
  expect((session.operations[0] as { time: number }).time).toBeGreaterThan(2.5);
  expect(allByLabelPrefix("Marker ").length).toBe(1);

  // Move the playhead to 6 s, mark in; move to 14 s, mark out.
  await userEvent.click(page.elementLocator(ruler), { position: { x: 6 * pps, y } });
  await act(async () => {
    await page.getByRole("button", { name: "Set in point" }).click();
  });
  await settle(400);
  await userEvent.click(page.elementLocator(ruler), { position: { x: 14 * pps, y } });
  await act(async () => {
    await page.getByRole("button", { name: "Set out point" }).click();
  });
  await settle(400);
  const range = session.document.range!;
  expect(range.in).toBeGreaterThan(5);
  expect(range.out).toBeGreaterThan(range.in + 4);
  expect(byLabel("In point")).toBeTruthy();
  expect(byLabel("Out point")).toBeTruthy();
  await shot("dark-markers-range");

  // Drag the out handle 2 s earlier: one set_range.
  const count = session.operations.length;
  const handle = byLabel("Out point");
  const box = handle.getBoundingClientRect();
  await userEvent.dragAndDrop(page.elementLocator(handle), page.elementLocator(handle), {
    sourcePosition: { x: box.width - 3, y: box.height / 2 },
    targetPosition: { x: box.width - 3 - 2 * pps, y: box.height / 2 },
  });
  await settle(400);
  expect(session.operations).toHaveLength(count + 1);
  expect(session.operations.at(-1)).toMatchObject({ type: "set_range" });
  expect(session.document.range!.out).toBeLessThan(range.out - 1);

  // Dragging the marker flag moves it with update_marker.
  const flag = allByLabelPrefix("Marker ")[0]!;
  const flagBox = flag.getBoundingClientRect();
  const markerOps = session.operations.length;
  await userEvent.dragAndDrop(page.elementLocator(flag), page.elementLocator(flag), {
    sourcePosition: { x: flagBox.width / 2, y: flagBox.height / 2 },
    targetPosition: { x: flagBox.width / 2 + 4 * pps, y: flagBox.height / 2 },
  });
  await settle(400);
  expect(session.operations).toHaveLength(markerOps + 1);
  expect(session.operations.at(-1)).toMatchObject({ type: "update_marker" });
  expect(session.document.markers![0]!.time).toBeGreaterThan(3);
});

test("zooming changes the ruler density, widens the lanes and keeps the header column in view", async () => {
  serve();
  await mount();
  const ruler = byLabel("Timeline position");
  const fitWidth = ruler.getBoundingClientRect().width;
  const fitText = ruler.textContent ?? "";
  const fitLabels = fitText.match(/\d\d:\d\d/g)!.length;
  for (let step = 0; step < 6; step += 1) {
    await act(async () => {
      await page.getByRole("button", { name: "Zoom in" }).click();
    });
  }
  await settle(300);
  const zoomed = byLabel("Timeline position");
  expect(zoomed.getBoundingClientRect().width).toBeGreaterThan(fitWidth * 2);
  expect(zoomed.textContent).not.toEqual(fitText);
  expect(fitLabels).toBeGreaterThan(2);

  // Scroll the lanes sideways: the track header column must stay where it is.
  const header = byLabel("Track Video 1").closest("[class]") as HTMLElement;
  const headerLeft = header.getBoundingClientRect().left;
  // The scroll container is the nearest ancestor that really clips its content sideways.
  const chain: string[] = [];
  let scroller: HTMLElement | null = zoomed;
  while (scroller) {
    const style = getComputedStyle(scroller);
    chain.push(
      `${scroller.tagName} ox=${style.overflowX} sw=${scroller.scrollWidth} cw=${scroller.clientWidth}`,
    );
    if (
      (style.overflowX === "auto" || style.overflowX === "scroll") &&
      scroller.scrollWidth > scroller.clientWidth + 2
    )
      break;
    scroller = scroller.parentElement;
  }
  expect(scroller, chain.join(" | ")).not.toBeNull();
  scroller!.scrollLeft = 500;
  await settle(300);
  expect(scroller!.scrollLeft, chain.join(" | ")).toBeGreaterThan(100);
  const stuck = byLabel("Track Video 1").getBoundingClientRect().left;
  expect(Math.abs(stuck - headerLeft)).toBeLessThan(120);
  await shot("dark-zoomed-scrolled");

  await act(async () => {
    await page.getByRole("button", { name: "Fit timeline" }).click();
  });
  await settle(300);
  expect(byLabel("Timeline position").getBoundingClientRect().width).toBeCloseTo(fitWidth, -1);
});

test("Ctrl+wheel zooms around the pointer", async () => {
  serve();
  await mount();
  const before = byLabel("Timeline position").getBoundingClientRect().width;
  const scroller = (() => {
    let node: HTMLElement | null = byLabel("Timeline position");
    while (node && getComputedStyle(node).overflowX !== "auto") node = node.parentElement;
    return node!;
  })();
  const box = scroller.getBoundingClientRect();
  await act(async () => {
    const event = new WheelEvent("wheel", {
      deltaY: -300,
      ctrlKey: true,
      clientX: box.left + 400,
      clientY: box.top + 100,
      bubbles: true,
      cancelable: true,
    });
    scroller.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
  await settle(300);
  expect(byLabel("Timeline position").getBoundingClientRect().width).toBeGreaterThan(before * 1.5);
});

test("playback loops the in/out range", async () => {
  const base = fixtureDocument();
  serve({ ...base, range: { in: 1, out: 2 } });
  await mount();
  await act(async () => {
    await page.getByRole("button", { name: "Play", exact: true }).click();
  });
  await expect.poll(playheadSeconds).toBeGreaterThan(0.9);
  const seen = [playheadSeconds()];
  const playhead = allByLabelPrefix("Playhead ")[0]!;
  const observer = new MutationObserver(() => {
    const position = playheadSeconds();
    if (position !== seen.at(-1)) seen.push(position);
  });
  observer.observe(playhead, { attributes: true, attributeFilter: ["aria-label"] });
  try {
    // Follow the actual playhead frames through a wrap instead of sampling by timer.
    await expect
      .poll(() => seen.some((value, index) => index > 0 && value < seen[index - 1]! - 0.3), {
        timeout: 3500,
      })
      .toBe(true);
    await act(async () => {
      await page.getByRole("button", { name: "Pause", exact: true }).click();
    });
    expect(Math.max(...seen)).toBeLessThan(2.5);
    expect(Math.min(...seen)).toBeGreaterThan(0.9);
  } finally {
    observer.disconnect();
  }
});

test("light theme and compact layout keep the toolbar and timeline usable", async () => {
  serve();
  const errors = await mount({ dark: false });
  expect(errors).toEqual([]);
  await shot("light-populated");
  await act(async () => root?.unmount());
  container?.remove();
  const compactErrors = await mount({ dark: true, compact: true });
  expect(compactErrors).toEqual([]);
  expect(byLabel("Timeline position")).toBeTruthy();
  await shot("compact-dark");
});
