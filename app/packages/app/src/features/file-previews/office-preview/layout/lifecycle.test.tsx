/** @vitest-environment jsdom */
import { afterEach, expect, test, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { createHash } from "node:crypto";
import { JSDOM } from "jsdom";
import {
  createViewportState,
  emptyViewport,
  readViewport,
  readViewportEvent,
} from "./viewport-state";
import { VIEWPORT_BRIDGE_SCRIPT } from "./viewport-bridge";
import { ViewportSurface } from "./surface.web";
const fixture = vi.hoisted(() => ({ prepare: vi.fn(), render: vi.fn(), load: vi.fn() }));
vi.mock("./package", () => ({
  prepareLayoutPackage: fixture.prepare,
  prepareLayoutFiles: vi.fn(),
  LAYOUT_LIMITS: { pages: 200, images: 100, html: 24 * 1024 * 1024 },
}));
vi.mock("docx-preview", () => ({ renderAsync: fixture.render }));
vi.mock("@office-kit/pptx", () => ({
  loadPresentation: fixture.load,
  getSlides: () => [{}],
  getSlideSize: () => ({ width: 100, height: 100 }),
  findShapesWithMedia: () => [],
  getShapeMedia: vi.fn(),
  getShapeBoundsResolved: vi.fn(),
}));
vi.mock("@office-kit/pptx-preview", () => ({
  renderSlideToSvg: () => '<svg viewBox="0 0 100 100"></svg>',
}));
import { renderOfficeLayout } from "./render.web";
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.useRealTimers();
});

test("an obsolete preparation cannot start the third-party DOCX renderer", async () => {
  let finish!: (bytes: Uint8Array) => void;
  fixture.prepare.mockImplementation(
    () =>
      new Promise<Uint8Array>((resolve) => {
        finish = resolve;
      }),
  );
  fixture.render.mockImplementation(async (_bytes, container) => {
    container.innerHTML = '<section class="docx"></section>';
  });
  const controller = new AbortController();
  const pending = renderOfficeLayout(new Uint8Array([1]), "DOCX", 0, { signal: controller.signal });
  controller.abort();
  finish(new Uint8Array([2]));
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(fixture.render).not.toHaveBeenCalled();
});

test("activity is rechecked after a delayed presentation load", async () => {
  fixture.prepare.mockResolvedValue(new Uint8Array([1]));
  let finish!: () => void;
  fixture.load.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  let active = true;
  const pending = renderOfficeLayout(new Uint8Array([1]), "PPTX", 0, { isActive: () => active });
  await vi.waitFor(() => expect(fixture.load).toHaveBeenCalledOnce());
  active = false;
  finish();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
});

test("late third-party DOM is disposed after its source is aborted", async () => {
  fixture.prepare.mockResolvedValue(new Uint8Array([1]));
  let finish!: () => void;
  let media!: HTMLVideoElement;
  const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  const load = vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  fixture.render.mockImplementation(
    (_bytes, container) =>
      new Promise<void>((resolve) => {
        finish = () => {
          media = document.createElement("video");
          media.src = "data:video/mp4;base64,AA==";
          container.append(media);
          resolve();
        };
      }),
  );
  const controller = new AbortController();
  const pending = renderOfficeLayout(new Uint8Array([1]), "DOCX", 0, { signal: controller.signal });
  await vi.waitFor(() => expect(fixture.render).toHaveBeenCalledOnce());
  controller.abort();
  finish();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(media.hasAttribute("src")).toBe(false);
  expect(pause).toHaveBeenCalled();
  expect(load).toHaveBeenCalled();
});

test("viewport state retains each view independently without retaining data from another owner", () => {
  const first = createViewportState(),
    replacement = createViewportState();
  const snapshot = {
    zoom: 1.4,
    x: 24,
    y: 610,
    media: [{ index: 0, time: 42, paused: true, volume: 0.4, muted: false, rate: 1.25 }],
  };
  expect(first.write("slide 1", snapshot)).toBe(true);
  expect(first.read("slide 1")).toEqual(snapshot);
  expect(first.read("slide 2")).toEqual(emptyViewport());
  expect(replacement.read("slide 1")).toEqual(emptyViewport());
  expect(first.write("slide 1", { ...snapshot, zoom: Infinity })).toBe(false);
  expect(first.read("slide 1")).toEqual(snapshot);
});

test("untrusted viewport messages cannot add arbitrary state, excessive media or invalid coordinates", () => {
  expect(readViewport({ ...emptyViewport(), x: NaN })).toBeNull();
  expect(
    readViewport({
      ...emptyViewport(),
      media: Array.from({ length: 65 }, () => ({
        index: 0,
        time: 0,
        paused: true,
        volume: 1,
        muted: false,
        rate: 1,
      })),
    }),
  ).toBeNull();
  expect(readViewportEvent("x".repeat(65537))).toBeNull();
  expect(
    readViewportEvent({
      type: "viewport.eval",
      sourceId: "scope",
      revision: 0,
      scale: 1,
      viewport: emptyViewport(),
    }),
  ).toBeNull();
  expect(
    readViewportEvent({
      type: "viewport.state",
      sourceId: "scope",
      revision: 0,
      scale: 1,
      viewport: { ...emptyViewport(), script: "ignored" },
    })?.viewport,
  ).toEqual(emptyViewport());
});

test("the fixed bridge has only adjacent configuration, with no document-supplied executable code", () => {
  expect(VIEWPORT_BRIDGE_SCRIPT).not.toContain("eval(");
  expect(VIEWPORT_BRIDGE_SCRIPT).not.toContain("Function(");
  expect(createHash("sha256").update(VIEWPORT_BRIDGE_SCRIPT).digest("base64")).toHaveLength(44);
});

test("Safari without CSS zoom restores authored coordinates through measured scaled geometry without replacing media", () => {
  const scroll = vi.fn(),
    outgoing = vi.fn(),
    mediaTime = 37;
  const config = {
    sourceId: "safari",
    width: 800,
    viewport: {
      ...emptyViewport(),
      zoom: 0.499,
      y: 600,
      media: [{ index: 0, time: mediaTime, paused: true, volume: 0.5, muted: false, rate: 1.25 }],
    },
  };
  const dom = new JSDOM(
    `<main class="layout"><video></video><p>Authored page</p></main><script type="application/json">${JSON.stringify(config)}</script><script>${VIEWPORT_BRIDGE_SCRIPT}</script>`,
    {
      runScripts: "dangerously",
      beforeParse(window) {
        Object.defineProperty(window, "CSS", { value: { supports: () => false } });
        Object.defineProperty(window.HTMLElement.prototype, "scrollWidth", { get: () => 800 });
        Object.defineProperty(window.HTMLElement.prototype, "scrollHeight", { get: () => 2000 });
        Object.defineProperty(window.HTMLMediaElement.prototype, "readyState", { get: () => 1 });
        window.HTMLMediaElement.prototype.pause = vi.fn();
        window.HTMLMediaElement.prototype.load = vi.fn();
        window.scrollTo = (value?: number | ScrollToOptions, vertical?: number) => {
          const x = typeof value === "number" ? value : (value?.left ?? 0);
          const y = typeof value === "number" ? (vertical ?? 0) : (value?.top ?? 0);
          scroll(x, y);
          Object.defineProperty(window, "scrollX", { value: x, configurable: true });
          Object.defineProperty(window, "scrollY", { value: Math.floor(y), configurable: true });
        };
        window.postMessage = outgoing;
      },
    },
  );
  try {
    const shell = dom.window.document.querySelector<HTMLElement>("[data-viewport-shell]")!;
    const player = dom.window.document.querySelector("video")!;
    expect(scroll).toHaveBeenLastCalledWith(0, 299.4);
    expect(shell.style.height).toBe("998px");
    expect(player.currentTime).toBe(mediaTime);
    const oldSurface = dom.window.document.querySelector("main")!;
    const value = {
      type: "viewport.configure",
      sourceId: "safari",
      revision: 1,
      viewport: { ...config.viewport, zoom: 1.5 },
    };
    dom.window.dispatchEvent(
      new dom.window.MessageEvent("message", { data: value, source: dom.window.parent }),
    );
    expect(dom.window.document.querySelector("main")).toBe(oldSurface);
    expect(dom.window.document.querySelector("video")).toBe(player);
    expect(shell.style.height).toBe("3000px");
    expect(scroll).toHaveBeenLastCalledWith(0, 900);
    expect(player.currentTime).toBe(mediaTime);
    expect(outgoing).toHaveBeenCalledWith(
      expect.objectContaining({ type: "viewport.ready", revision: 1, scale: 1.5 }),
      "*",
    );
  } finally {
    dom.window.close();
  }
});

test.each([
  [2, 0.25, true],
  [2, 0.75, false],
  [3, 0.25, true],
  [3, 0.5, false],
] as const)(
  "viewport capture at DPR %s distinguishes rounding from %s CSS-pixel movement",
  (density, movement, rounded) => {
    const outgoing = vi.fn();
    const config = {
      sourceId: "density",
      width: 800,
      viewport: { ...emptyViewport(), zoom: 1, y: 600 },
    };
    const dom = new JSDOM(
      `<main class="layout"><p>Page</p></main><script type="application/json">${JSON.stringify(config)}</script><script>${VIEWPORT_BRIDGE_SCRIPT}</script>`,
      {
        runScripts: "dangerously",
        beforeParse(window) {
          Object.defineProperty(window, "CSS", { value: { supports: () => true } });
          Object.defineProperty(window, "devicePixelRatio", { value: density });
          window.scrollTo = (_horizontal?: number | ScrollToOptions, vertical?: number) => {
            Object.defineProperty(window, "scrollY", { value: vertical ?? 0, configurable: true });
          };
          window.postMessage = outgoing;
        },
      },
    );
    try {
      Object.defineProperty(dom.window, "scrollY", { value: 600 + movement });
      dom.window.dispatchEvent(new dom.window.Event("pagehide"));
      expect(outgoing).toHaveBeenLastCalledWith(
        expect.objectContaining({
          type: "viewport.released",
          viewport: expect.objectContaining({ y: rounded ? 600 : 600 + movement }),
        }),
        "*",
      );
    } finally {
      dom.window.close();
    }
  },
);

function configuration(frame: HTMLIFrameElement) {
  const parsed = new DOMParser().parseFromString(frame.srcdoc, "text/html");
  return JSON.parse(parsed.querySelector('script[type="application/json"]')!.textContent!);
}
function message(
  frame: HTMLIFrameElement,
  value: unknown,
  source: Window | null = frame.contentWindow,
) {
  act(() => {
    window.dispatchEvent(new MessageEvent("message", { data: value, source }));
  });
}
test("a retained surface changes zoom without replacing its document and rejects other windows", () => {
  const change = vi.fn(),
    snapshot = { ...emptyViewport(), y: 420 };
  const props = {
    body: "<p>Approved content</p>",
    width: 816,
    enabled: true,
    sourceId: "doc",
    viewport: snapshot,
    onChange: change,
  };
  const view = render(<ViewportSurface {...props} />);
  const frame = view.container.querySelector("iframe")!;
  const initial = frame.srcdoc,
    config = configuration(frame);
  message(
    frame,
    {
      type: "viewport.state",
      sourceId: config.sourceId,
      revision: 0,
      scale: 1,
      viewport: snapshot,
    },
    window,
  );
  expect(change).not.toHaveBeenCalled();
  message(frame, {
    type: "viewport.state",
    sourceId: config.sourceId,
    revision: 0,
    scale: 1,
    viewport: snapshot,
  });
  expect(change).toHaveBeenCalledWith(snapshot, 1);
  const zoomed = readViewport({ ...snapshot, zoom: 1.5 })!;
  view.rerender(<ViewportSurface {...props} viewport={zoomed} />);
  expect(view.container.querySelector("iframe")).toBe(frame);
  expect(frame.srcdoc).toBe(initial);
});

test("hide releases the heavy frame and restore uses retained state with a fresh generation", () => {
  vi.useFakeTimers();
  const change = vi.fn(),
    viewport = { ...emptyViewport(), zoom: 1.25, y: 730 };
  const props = {
    body: "<p>Retained</p>",
    width: 816,
    enabled: true,
    sourceId: "doc",
    viewport,
    onChange: change,
  };
  const view = render(<ViewportSurface {...props} />);
  const old = view.container.querySelector("iframe")!,
    oldId = configuration(old).sourceId;
  view.rerender(<ViewportSurface {...props} enabled={false} />);
  act(() => {
    vi.advanceTimersByTime(250);
  });
  expect(view.container.querySelector("iframe")).toBeNull();
  view.rerender(<ViewportSurface {...props} />);
  const current = view.container.querySelector("iframe")!,
    config = configuration(current);
  expect(config.viewport).toEqual(viewport);
  expect(config.sourceId).not.toBe(oldId);
  message(current, {
    type: "viewport.state",
    sourceId: oldId,
    revision: 0,
    scale: 1,
    viewport: emptyViewport(),
  });
  expect(change).not.toHaveBeenCalled();
});
