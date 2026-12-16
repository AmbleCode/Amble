import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { DesignToolsHarness as AmbleDesignPanel } from "./design-tools-harness";
import { forgetSessions } from "../../../../../../extensions/amble-design/client/state/session";
import { draftStore } from "../../../../../../extensions/amble-design/client/state/draft";
import { VideoEditorPanel } from "../../../../../../extensions/video-editor/client/panel";
import { fixtureDocument } from "../../../../../../extensions/video-editor/client/timeline/test-support";
import {
  applyEditorOperation,
  type EditorOperation,
} from "../../../../../../extensions/video-editor/shared/editor";
import { darkTheme } from "@/styles/theme";
import { toPluginTheme } from "@/plugins/theme";
import {
  clippedControls,
  overflowsHorizontally,
  smallTargets,
} from "./responsive-audit.test-support";
import { DesignScreen } from "../../../../../../extensions/amble-design/client/design-screen";

// Both bundled extensions at phone, tablet, pane and desktop sizes, with long content.
// Desktop Chromium only: this is not a real phone and does not exercise touch hardware.

const fixture = vi.hoisted(() => ({
  handlers: {} as Record<string, (input: unknown) => unknown>,
}));

// The Design screen's interface is built from upstream at release time; its tools stand in here.
vi.mock("../../../../../../extensions/amble-design/client/codesign/design-app", async () => ({
  DesignApp: (await import("./design-tools-harness")).DesignToolsHarness,
}));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@amble/plugin/client", () => ({
  useAgents: () => [],
  useComposers: () => [],
  useWorkspaceLayout: () => null,
  useRpc: (contract: { name: string }) => async (input: unknown) => {
    const handler = fixture.handlers[contract.name];
    if (!handler) throw new Error(`UNMOCKED_RPC ${contract.name}`);
    return handler(input);
  },
  useWorkspace: (_id: string, select: (item: unknown) => unknown) =>
    select({ projectId: "project-1", name: "Launch video", archivingAt: null }),
  useWorkspaces: () => [],
  usePaseo: () => ({
    workspaces: {
      list: async () => ({
        entries: Array.from({ length: 9 }, (_, index) => ({
          id: `space-${index}`,
          projectId: `project-${index}`,
          name:
            index === 0
              ? "A very long workspace name for the expansion programme"
              : `Space ${index}`,
          projectDisplayName: "Amble",
          archivingAt: null,
        })),
      }),
    },
  }),
}));
vi.mock("@amble/plugin/client/react-native", () => ({
  Icon: () => null,
  copyText: async () => {},
}));

vi.setConfig({ testTimeout: 180_000 });

// The panels are rendered with the host props `mount` supplies.
type AnyPanel = React.ComponentType<Record<string, unknown>>;
const DESIGN = AmbleDesignPanel as unknown as AnyPanel;
const VIDEO = VideoEditorPanel as unknown as AnyPanel;
const SCREEN = DesignScreen as unknown as AnyPanel;

const host = { id: "test-host", label: "Test computer" };
const LONG =
  "Quarterly investor update for the Northern European expansion, final draft v7 reviewed by legal";

// The panel is mounted without app chrome; heights already subtract a phone's header and bars.
const SIZES = [
  { name: "phone-320", width: 320, height: 580 },
  { name: "phone-390", width: 390, height: 740 },
  { name: "phone-430", width: 430, height: 820 },
  { name: "landscape-667", width: 667, height: 320 },
  { name: "landscape-844", width: 844, height: 340 },
  { name: "tablet-768", width: 768, height: 940 },
  { name: "tablet-1024", width: 1024, height: 700 },
  { name: "pane-500", width: 500, height: 800 },
  { name: "pane-620", width: 620, height: 800 },
  { name: "desktop-1440", width: 1440, height: 850 },
] as const;

function installDesign() {
  const html = `<!doctype html><html><body style="margin:0;font-family:system-ui"><div style="padding:48px"><h1>${LONG}</h1><p>Body</p><a href="#">Get started</a></div></body></html>`;
  const artifacts = ["page", "deck", "one-pager", "ui-kit", "page", "page"].map((kind, index) => ({
    id: `d${index}`,
    title: index === 0 ? LONG : `Design ${index}`,
    kind,
    revision: 3,
    bytes: html.length,
    createdAt: 1_790_000_000_000,
    updatedAt: 1_790_100_000_000 - index * 50_000,
  }));
  fixture.handlers.list_design_artifacts = () => ({
    revision: 5,
    artifacts,
    canUndo: true,
    canRedo: false,
  });
  fixture.handlers.list_design_presets = () => ({ systems: [], skills: [], templates: [] });
  fixture.handlers.read_design_artifact = (input) => ({
    artifact: artifacts.find((item) => item.id === (input as { artifactId: string }).artifactId),
    html,
  });
  fixture.handlers.list_design_comments = () => ({ revision: 1, comments: [] });
  const deck = `<!doctype html><html><body>${[1, 2, 3, 4]
    .map((n) => `<section class="slide"><h1>${LONG} ${n}</h1></section>`)
    .join("")}</body></html>`;
  fixture.handlers.read_design_artifact = (input) => {
    const id = (input as { artifactId: string }).artifactId;
    return { artifact: artifacts.find((item) => item.id === id), html: id === "d1" ? deck : html };
  };
}

const operations: EditorOperation[] = [];

function installVideo() {
  let document = fixtureDocument();
  operations.length = 0;
  document.title = LONG;
  document.assets = document.assets.map((asset, index) =>
    index === 0 ? { ...asset, name: `${LONG}.mp4` } : asset,
  );
  fixture.handlers.get_video_editor = () => ({
    document,
    canUndo: true,
    canRedo: false,
    undoLabel: null,
    redoLabel: null,
    jobs: [],
    limits: { assets: 100, clips: 500, duration: 3600, importBytes: 512 * 1024 * 1024 },
  });
  fixture.handlers.read_media_chunk = () => {
    throw new Error("VIDEO_EDITOR_TEST_NO_MEDIA");
  };
  fixture.handlers.list_video_projects = () => ({ activeId: "default", projects: [] });
  let counter = 0;
  fixture.handlers.apply_video_edit = (input) => {
    const { operation } = input as { operation: EditorOperation };
    operations.push(operation);
    document = applyEditorOperation(document, operation, {
      now: "2026-11-27T00:00:00.000Z",
      actor: "manual",
      id: () => `new${(counter += 1)}`,
    }).document;
    return {
      document,
      canUndo: true,
      canRedo: false,
      undoLabel: null,
      redoLabel: null,
      jobs: [],
      limits: { assets: 100, clips: 500, duration: 3600, importBytes: 512 * 1024 * 1024 },
    };
  };
}

let root: ReturnType<typeof createRoot> | null = null;
let container: HTMLElement | null = null;

async function unmount() {
  await act(async () => root?.unmount());
  container?.remove();
  root = null;
  container = null;
}

/** Report a finger as the primary pointer, as a phone browser does. */
function useCoarsePointer() {
  const original = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    const list = original(query);
    if (query !== "(pointer: coarse)") return list;
    return new Proxy(list, {
      get: (target, key) => {
        if (key === "matches") return true;
        const value = Reflect.get(target, key);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  });
}

async function resize(size: { width: number; height: number }) {
  await page.viewport(size.width, size.height);
  await act(async () => {
    container!.style.width = `${size.width}px`;
    container!.style.height = `${size.height}px`;
  });
  await settle(500);
}

const button = (name: string) => page.getByRole("button", { name, exact: true }).first();

async function press(name: string) {
  await act(async () => {
    await button(name).click({ timeout: 5000 });
  });
  await settle(400);
}

function assertReachable(state: string, problems: string[]) {
  for (const item of clippedControls(container!)) {
    problems.push(`${state}: ${item.label} (${item.axis})`);
  }
  if (overflowsHorizontally(container!)) problems.push(`${state}: horizontal overflow`);
}

function touch(target: Element, type: string, x: number, y: number) {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 7,
    pointerType: "touch",
    button: 0,
    clientX: x,
    clientY: y,
  });
  target.dispatchEvent(event);
}

const LANDSCAPE = { width: 667, height: 320 };
const PORTRAIT = { width: 390, height: 740 };

afterEach(async () => {
  vi.restoreAllMocks();
  forgetSessions();
  draftStore.clear();
  await unmount();
  fixture.handlers = {};
});

const settle = (ms = 700) => new Promise((resolve) => setTimeout(resolve, ms));

async function mount(
  Panel: React.ComponentType<Record<string, unknown>>,
  size: { width: number; height: number },
) {
  await unmount();
  await page.viewport(size.width, size.height);
  container = document.createElement("div");
  container.style.cssText = `width:${size.width}px;height:${size.height}px;display:flex;position:relative;overflow:hidden`;
  document.body.style.margin = "0";
  document.body.appendChild(container);
  const theme = toPluginTheme(darkTheme);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  root = createRoot(container);
  await act(async () => {
    root!.render(
      <QueryClientProvider client={client}>
        <div style={{ flex: 1, display: "flex", minWidth: 0, minHeight: 0 }}>
          <Panel
            workspaceId={`ws-${size.width}x${size.height}`}
            host={host}
            params={{}}
            theme={theme}
            // The host's own compact rule on web: window narrower than the md breakpoint.
            layout={{ compact: size.width < 768, platform: "web" }}
          />
        </div>
      </QueryClientProvider>,
    );
  });
  await settle();
}

async function shot(name: string) {
  await page.screenshot({
    path: `.vitest-screenshots/responsive/${name}.png`,
    element: container!,
  });
}

test("Video editor at every size", async () => {
  installVideo();
  const problems: string[] = [];
  for (const size of SIZES) {
    await mount(VIDEO, size);
    await shot(`video-${size.name}`);
    for (const item of clippedControls(container!)) {
      problems.push(`${size.name}: ${item.label} (${item.axis})`);
    }
    if (overflowsHorizontally(container!)) problems.push(`${size.name}: horizontal overflow`);
  }
  expect(problems).toEqual([]);
});

test("Video editor single column gives the player, dock and timeline their own room", async () => {
  installVideo();
  for (const size of [PORTRAIT, { width: 320, height: 580 }, { width: 500, height: 800 }]) {
    await mount(VIDEO, size);
    const play = button("Play").element().getBoundingClientRect();
    const tab = page.getByRole("tab", { name: "Tools tab" }).element().getBoundingClientRect();
    expect(play.height).toBeGreaterThan(20);
    expect(play.bottom).toBeLessThanOrEqual(tab.top);
    // The timeline's first track is on screen without scrolling the page.
    const track = button("Track Video 1").element().getBoundingClientRect();
    if (size.height >= 740) expect(track.bottom).toBeLessThanOrEqual(size.height);
  }
});

test("Design gallery and stage at every size", async () => {
  installDesign();
  const problems: string[] = [];
  const audit = (state: string) => {
    for (const item of clippedControls(container!)) {
      problems.push(`${state}: ${item.label} (${item.axis})`);
    }
    if (overflowsHorizontally(container!)) problems.push(`${state}: horizontal overflow`);
  };
  for (const size of SIZES) {
    await mount(DESIGN, size);
    await shot(`design-gallery-${size.name}`);
    audit(`gallery ${size.name}`);
    await page.getByRole("button", { name: new RegExp("^Design 2, ", "u") }).click();
    await settle();
    await shot(`design-stage-${size.name}`);
    audit(`stage ${size.name}`);
  }
  expect(problems).toEqual([]);
});

test("Video editor asks an upright touch phone to rotate and keeps typed text", async () => {
  useCoarsePointer();
  installVideo();
  await mount(VIDEO, PORTRAIT);
  expect(container!.textContent).toContain("Turn your phone sideways");
  await shot("video-rotate-prompt");
  await resize(LANDSCAPE);
  expect(container!.textContent).not.toContain("Turn your phone sideways");
  const search = page.getByRole("textbox", { name: "Search media" });
  await search.fill("song");
  await resize(PORTRAIT);
  await resize({ width: 844, height: 340 });
  await expect.element(search).toHaveValue("song");
  await resize(PORTRAIT);
  await press("Continue upright");
  expect(container!.textContent).not.toContain("Turn your phone sideways");
  await shot("video-continued-upright");
});

test("Video editor panels and dialogs stay reachable on a low touch screen", async () => {
  useCoarsePointer();
  installVideo();
  await mount(VIDEO, LANDSCAPE);
  const problems: string[] = [];
  assertReachable("editor", problems);
  await shot("video-touch-landscape");
  for (const name of ["Export", "Projects", "History"]) {
    await press(name);
    await shot(`video-touch-${name.toLowerCase()}`);
    assertReachable(name, problems);
    await press(name);
  }
  await press("Export");
  const start = button("Start export").element() as HTMLElement;
  start.scrollIntoView({ block: "nearest" });
  expect(start.getBoundingClientRect().bottom).toBeLessThanOrEqual(LANDSCAPE.height);
  await press("Close export dialog");
  await act(async () => {
    (container!.querySelector('[id="ve-tl-clip-c1"]') as HTMLElement).click();
  });
  await act(async () => {
    await page.getByRole("tab", { name: "Inspector tab" }).click();
  });
  await settle();
  assertReachable("inspector", problems);
  await shot("video-touch-inspector");
  await press("Hide tool panel");
  await shot("video-touch-dock-hidden");
  assertReachable("dock hidden", problems);
  await press("Show tool panel");
  expect(problems).toEqual([]);
});

test("Video editor timeline moves, trims and opens menus by touch", async () => {
  useCoarsePointer();
  installVideo();
  await mount(VIDEO, { width: 844, height: 340 });
  const clip = () => container!.querySelector('[id="ve-tl-clip-c1"]') as HTMLElement;
  const drag = async (target: Element, dx: number) => {
    const rect = target.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    await act(async () => touch(target, "pointerdown", x, y));
    await act(async () => touch(target, "pointermove", x + dx / 2, y));
    await act(async () => touch(target, "pointermove", x + dx, y));
    await act(async () => touch(target, "pointerup", x + dx, y));
    await settle(500);
  };
  await drag(clip(), 80);
  expect(operations.map((operation) => operation.type)).toContain("move_clip");
  const before = operations.length;
  await drag(container!.querySelector('[aria-label^="Trim end of"]')!, -40);
  expect(operations.length).toBeGreaterThan(before);

  const rect = clip().getBoundingClientRect();
  await act(async () => touch(clip(), "pointerdown", rect.left + 20, rect.top + 10));
  await act(async () => settle(800));
  await act(async () => touch(clip(), "pointerup", rect.left + 20, rect.top + 10));
  await settle(300);
  expect(container!.textContent).toContain("Ripple delete");
  const menuItem = button("Duplicate").element().getBoundingClientRect();
  expect(menuItem.top).toBeLessThan(340);
  expect(menuItem.bottom).toBeLessThanOrEqual(340);
  await shot("video-touch-clip-menu");
});

test("Design panels, menus and dialogs stay reachable on small screens", async () => {
  useCoarsePointer();
  installDesign();
  const problems: string[] = [];
  for (const size of [{ width: 320, height: 580 }, LANDSCAPE]) {
    const tag = `${size.width}x${size.height}`;
    await mount(DESIGN, size);
    await press("New design");
    await shot(`design-create-${tag}`);
    assertReachable(`create ${tag}`, problems);
    await press("Close");
    await page.getByRole("button", { name: new RegExp("^Design 2, ", "u") }).click();
    await settle();
    await press("More");
    await shot(`design-more-${tag}`);
    const entries = [...container!.querySelectorAll('[role="menuitem"]')].map(
      (item) => item.getAttribute("aria-label") ?? "",
    );
    console.log(`MENU ${tag}: ${entries.join(" | ")}`);
    await act(async () => {
      await page
        .getByRole("menuitem", { name: /Comments/u })
        .first()
        .click({ timeout: 5000 });
    });
    await settle();
    await shot(`design-comments-${tag}`);
    assertReachable(`comments ${tag}`, problems);
    // The open side panel gets a usable height even on a phone held sideways.
    const panel = container!.querySelector('[aria-label="Comments"]')!.getBoundingClientRect();
    expect(panel.height).toBeGreaterThan(size.height * (size.height > size.width ? 0.3 : 0.55));
    await press("Code");
    await shot(`design-code-${tag}`);
    assertReachable(`code ${tag}`, problems);
  }
  expect(problems).toEqual([]);
});

test("Design keeps the unsaved draft through resize and remount", async () => {
  installDesign();
  await mount(DESIGN, PORTRAIT);
  await page.getByRole("button", { name: new RegExp("^Design 3, ", "u") }).click();
  await settle();
  await press("Code");
  const source = () => page.getByRole("textbox", { name: "Design HTML source" });
  await source().fill("<h1>my unsaved draft</h1>");
  await resize({ width: 844, height: 340 });
  await resize({ width: 1440, height: 850 });
  await expect.element(source()).toHaveValue("<h1>my unsaved draft</h1>");
  await resize(PORTRAIT);
  await expect.element(source()).toHaveValue("<h1>my unsaved draft</h1>");
  // A host shell change remounts the panel: reopening the design brings its draft back.
  await mount(DESIGN, PORTRAIT);
  await page.getByRole("button", { name: new RegExp("^Design 3, ", "u") }).click();
  await settle();
  await press("Code");
  await expect.element(source()).toHaveValue("<h1>my unsaved draft</h1>");
  await userEvent.keyboard("{Escape}");
});

test("Every Design side panel, the deck and the presenter fit a phone", async () => {
  useCoarsePointer();
  installDesign();
  const problems: string[] = [];
  const small: string[] = [];
  const check = (state: string) => {
    assertReachable(state, problems);
    small.push(...smallTargets(container!).map((item) => `${state}: ${item}`));
  };
  const choose = async (name: RegExp) => {
    await press("More");
    await act(async () => {
      await page.getByRole("menuitem", { name }).first().click({ timeout: 5000 });
    });
    await settle();
  };
  for (const size of [{ width: 320, height: 580 }, LANDSCAPE]) {
    const tag = `${size.width}x${size.height}`;
    forgetSessions();
    await mount(DESIGN, size);
    await page.getByRole("button", { name: new RegExp("^Design 2, ", "u") }).click();
    await settle();
    for (const panel of ["Edit", "Tweaks", "Variants", "Accessibility", "System", "Revisions"]) {
      await choose(new RegExp(`^${panel}$`, "u"));
      await shot(`design-panel-${panel}-${tag}`);
      check(`${panel} ${tag}`);
    }
    await press("Close");
    await choose(/^Breakpoints$/u);
    await shot(`design-breakpoints-${tag}`);
    check(`breakpoints ${tag}`);
    await press("Back to designs");
    await page.getByRole("button", { name: new RegExp("^Design 1, ", "u") }).click();
    await settle(1200);
    await shot(`design-deck-${tag}`);
    check(`deck ${tag}`);
    await press("Present");
    await shot(`design-presenter-${tag}`);
    const next = button("Next slide").element().getBoundingClientRect();
    expect(next.bottom).toBeLessThanOrEqual(size.height);
    await act(async () => {
      await page.getByRole("button", { name: "Exit", exact: true }).click({ timeout: 5000 });
    });
    await settle();
  }
  expect(problems).toEqual([]);
  expect(small).toEqual([]);
});

test("The Design screen keeps its studio when the phone rotates", async () => {
  installDesign();
  await mount(SCREEN, PORTRAIT);
  await shot("design-screen-portrait");
  const problems: string[] = [];
  assertReachable("screen portrait", problems);
  await page.getByRole("button", { name: new RegExp("^Design 2, ", "u") }).click();
  await settle();
  await press("Code");
  const source = () => page.getByRole("textbox", { name: "Design HTML source" });
  await source().fill("rotated draft");
  for (const size of [{ width: 844, height: 340 }, { width: 1440, height: 850 }, PORTRAIT]) {
    await resize(size);
    await expect.element(source()).toHaveValue("rotated draft");
    if (size.height < 480) {
      // Phone browsers fold the picker away; opened, search and chips share one row.
      await press("Workspaces");
      const search = page.getByRole("textbox", { name: "Find a workspace" }).element();
      const chip = button("Space 1").element();
      expect(
        Math.abs(search.getBoundingClientRect().top - chip.getBoundingClientRect().top),
      ).toBeLessThan(30);
      await press("Workspaces");
    }
    await shot(`design-screen-${size.width}`);
    assertReachable(`screen ${size.width}`, problems);
  }
  expect(problems).toEqual([]);
});

test("Video editor shortcut help stays inside a low panel", async () => {
  installVideo();
  await mount(VIDEO, LANDSCAPE);
  await press("Keyboard shortcuts");
  await shot("video-shortcuts-landscape");
  const close = button("Close").element().getBoundingClientRect();
  expect(close.top).toBeGreaterThanOrEqual(0);
  expect(close.bottom).toBeLessThanOrEqual(LANDSCAPE.height);
});
