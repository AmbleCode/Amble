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
import { darkTheme, lightTheme } from "@/styles/theme";
import { toPluginTheme } from "@/plugins/theme";

const openScreen = () => undefined;

// Stream B (tracks and clip operations) UI cases. The RPC mock runs the real shared reducer,
// so a click here goes through the same validation and lock rules as the server.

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

function initialDocument(): EditorDocument {
  return {
    schemaVersion: 2,
    revision: 7,
    title: "Launch teaser",
    width: 1920,
    height: 1080,
    fps: 30,
    background: "#000000",
    updatedAt: NOW,
    assets: [
      {
        id: "asset1",
        kind: "video",
        name: "intro-footage.mp4",
        mime: "video/mp4",
        bytes: 18_400_000,
        duration: 24.5,
        width: 1920,
        height: 1080,
        missing: false,
        source: { kind: "store", key: "k1" },
      },
      {
        id: "asset2",
        kind: "audio",
        name: "theme.mp3",
        mime: "audio/mpeg",
        bytes: 3_200_000,
        duration: 60,
        width: null,
        height: null,
        missing: false,
        source: { kind: "store", key: "k2" },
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
        assetId: "asset1",
        start: 0,
        duration: 6,
        inPoint: 5,
        opacity: 1,
        volume: 1,
        muted: false,
      },
      {
        id: "c2",
        kind: "media",
        trackId: "V1",
        assetId: "asset1",
        start: 6,
        duration: 4,
        inPoint: 0,
        opacity: 1,
        volume: 1,
        muted: false,
      },
      {
        id: "c5",
        kind: "media",
        trackId: "V1",
        assetId: "asset1",
        start: 14,
        duration: 3,
        inPoint: 0,
        opacity: 1,
        volume: 1,
        muted: false,
      },
      {
        id: "c3",
        kind: "media",
        trackId: "A1",
        assetId: "asset2",
        start: 0,
        duration: 17,
        inPoint: 0,
        opacity: 1,
        volume: 0.8,
        muted: false,
      },
      {
        id: "c4",
        kind: "title",
        trackId: "T1",
        title: {
          text: "Amble 0.2 is here",
          fontSize: 64,
          color: "#ffffff",
          background: "#000000",
          position: "bottom",
        },
        start: 1,
        duration: 4,
        inPoint: 0,
        opacity: 1,
        volume: 0,
        muted: true,
      },
    ],
  };
}

let current: EditorDocument;
let applied: EditorOperation[];
let rejected: string[];
let nextId: number;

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

beforeEach(() => {
  current = initialDocument();
  applied = [];
  rejected = [];
  nextId = 0;
  fixture.handlers.get_video_editor = () => snapshot(current);
  fixture.handlers.read_media_chunk = () => {
    throw new Error("VIDEO_EDITOR_TEST_NO_MEDIA");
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

async function mount(options: { dark: boolean; compact?: boolean } = { dark: true }) {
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
  await settle(1500);
  window.removeEventListener("error", onError);
  return errors;
}

const settle = (ms = 400) => new Promise((resolve) => setTimeout(resolve, ms));

async function shot(name: string) {
  await page.screenshot({
    path: `.vitest-screenshots/video-stream-b/${name}.png`,
    element: container!,
  });
}

const byLabel = (label: string) =>
  container!.querySelector(`[aria-label="${label}"]`) as HTMLElement | null;
// A selected clip block draws a 2px outline (aria-selected is not emitted for buttons).
const isSelected = (node: Element | null) =>
  !!node && getComputedStyle(node).borderTopWidth === "2px";
const selected = (label: string) => isSelected(byLabel(label));
const clipStates = () =>
  [...container!.querySelectorAll('[aria-label="Clip intro-footage.mp4"]')].map(isSelected);
const disabled = (label: string) =>
  byLabel(label)?.getAttribute("aria-disabled") === "true" ||
  (byLabel(label) as HTMLButtonElement | null)?.disabled === true;

async function click(
  label: string,
  options: { modifiers?: ("Control" | "Shift")[]; button?: "right"; nth?: number } = {},
) {
  const locator = page.getByRole("button", { name: label, exact: true }).nth(options.nth ?? 0);
  await act(async () => {
    await locator.click({
      ...(options.modifiers ? { modifiers: options.modifiers } : {}),
      ...(options.button ? { button: options.button } : {}),
    } as never);
  });
  await settle();
}

test("solo and lock buttons are live and send track state operations", async () => {
  const errors = await mount();
  expect(errors).toEqual([]);
  expect(disabled("Solo Video 1")).toBe(false);
  expect(disabled("Lock Video 1")).toBe(false);
  await click("Solo Video 1");
  await click("Lock Audio 1");
  expect(applied).toEqual([
    { type: "set_track_state", trackId: "V1", solo: true },
    { type: "set_track_state", trackId: "A1", locked: true },
  ]);
  expect(byLabel("Unsolo Video 1")).not.toBeNull();
  expect(byLabel("Unlock Audio 1")).not.toBeNull();
  expect(container!.textContent).toContain("solo");
  expect(container!.textContent).toContain("locked");
  await shot("track-solo-lock-dark");
});

test("the track menu adds, moves and removes tracks", async () => {
  await mount();
  await click("Track menu Video 1");
  expect(byLabel("Video 1 menu")).not.toBeNull();
  expect(disabled("Move track up")).toBe(true);
  await shot("track-menu-dark");
  await click("Add video track");
  expect(applied.at(-1)).toEqual({ type: "add_track", kind: "video", index: 1 });
  expect(current.tracks.map((track) => track.id)).toEqual(["V1", "V2", "A1", "T1"]);
  expect(container!.textContent).toContain("Video 2");
  // The menu closes after an action. Move the new track down, then remove it.
  expect(byLabel("Video 1 menu")).toBeNull();
  await click("Track menu Video 2");
  await click("Move track down");
  expect(applied.at(-1)).toEqual({ type: "reorder_track", trackId: "V2", index: 2 });
  expect(current.tracks.map((track) => track.id)).toEqual(["V1", "A1", "V2", "T1"]);
  await click("Track menu Video 2");
  await click("Remove track");
  expect(applied.at(-1)).toEqual({ type: "remove_track", trackId: "V2" });
  expect(current.tracks.map((track) => track.id)).toEqual(["V1", "A1", "T1"]);
});

test("removing a track that holds clips asks for them to be deleted with it", async () => {
  await mount();
  await click("Track menu Video 1");
  await click("Remove track and 3 clips");
  expect(applied.at(-1)).toEqual({ type: "remove_track", trackId: "V1", deleteClips: true });
  expect(current.clips.map((clip) => clip.id)).toEqual(["c3", "c4"]);
});

test("ctrl-click and shift-click build a multi-selection", async () => {
  await mount();
  await click("Clip intro-footage.mp4", { nth: 0 });
  expect(selected("Clip intro-footage.mp4")).toBe(true);
  await click("Clip intro-footage.mp4", { nth: 2, modifiers: ["Control"] });
  expect(clipStates()).toEqual([true, false, true]);
  // Shift-click from the primary clip (the third) back to the second selects the range.
  await click("Clip intro-footage.mp4", { nth: 1, modifiers: ["Shift"] });
  expect(clipStates()).toEqual([true, true, true]);
  // A plain click collapses the selection again.
  await click("Clip intro-footage.mp4", { nth: 1 });
  expect(clipStates()).toEqual([false, true, false]);
  expect(applied).toEqual([]);
  await click("Clip intro-footage.mp4", { nth: 0 });
  await click("Clip intro-footage.mp4", { nth: 2, modifiers: ["Control"] });
  await shot("multi-select-dark");
});

test("the clip context menu duplicates, ripple deletes, copies and pastes", async () => {
  await mount();
  await click("Clip intro-footage.mp4", { nth: 1, button: "right" });
  expect(byLabel("Clip menu")).not.toBeNull();
  for (const name of [
    "Duplicate",
    "Ripple delete",
    "Split clip",
    "Copy",
    "Cut",
    "Paste",
    "Delete",
  ]) {
    expect(byLabel(name)).not.toBeNull();
  }
  // Nothing was copied yet.
  expect(disabled("Paste")).toBe(true);
  await shot("clip-context-menu-dark");

  await click("Duplicate");
  expect(applied.at(-1)).toEqual({ type: "duplicate_clip", clipId: "c2" });
  // c2 is 6-10 and the copy would land on 10-14, which is free.
  expect(current.clips.find((clip) => clip.id === "new1")).toMatchObject({
    trackId: "V1",
    start: 10,
    duration: 4,
  });

  await click("Clip intro-footage.mp4", { nth: 0, button: "right" });
  await click("Ripple delete");
  expect(applied.at(-1)).toEqual({ type: "ripple_delete_clip", clipId: "c1" });
  expect(current.clips.find((clip) => clip.id === "c2")!.start).toBe(0);
  expect(current.clips.find((clip) => clip.id === "new1")!.start).toBe(4);

  // Copy, then paste on the lane at the playhead (0) is blocked by overlap and reported.
  await click("Clip intro-footage.mp4", { nth: 0, button: "right" });
  await click("Copy");
  expect(container!.textContent).toContain("Copied 1 clip.");
  await click("Clip intro-footage.mp4", { nth: 0, button: "right" });
  await click("Paste");
  expect(rejected.at(-1)).toBe("VIDEO_EDITOR_OVERLAP");
  expect(container!.textContent).toContain(
    "That clip would overlap another clip on the same track.",
  );
  await shot("paste-overlap-error-dark");
});

test("cut removes the clip and paste puts a copy with a new id on the focused track", async () => {
  await mount();
  await click("Clip theme.mp3", { button: "right" });
  await click("Cut");
  expect(applied.at(-1)).toEqual({ type: "remove_clip", clipId: "c3" });
  expect(current.clips.some((clip) => clip.id === "c3")).toBe(false);
  // Focus the audio track and paste through its menu.
  await click("Track Audio 1");
  await click("Track menu Audio 1");
  await click("Paste at playhead");
  expect(applied.at(-1)).toMatchObject({ type: "paste_clips", start: 0, trackId: "A1" });
  expect(current.clips.find((clip) => clip.id === "new1")).toMatchObject({
    trackId: "A1",
    start: 0,
    duration: 17,
    assetId: "asset2",
  });
});

test("a multi-selection moves and deletes together", async () => {
  await mount();
  await click("Clip intro-footage.mp4", { nth: 1 });
  await click("Clip intro-footage.mp4", { nth: 2, modifiers: ["Control"] });
  await click("Clip intro-footage.mp4", { nth: 2, button: "right" });
  expect(byLabel("2 clips selected menu")).not.toBeNull();
  await click("Delete");
  const batch = applied.at(-1) as { type: string; operations: { type: string; clipId: string }[] };
  expect(batch.type).toBe("batch");
  expect(batch.operations.map((operation) => [operation.type, operation.clipId]).sort()).toEqual([
    ["remove_clip", "c2"],
    ["remove_clip", "c5"],
  ]);
  expect(current.clips.filter((clip) => clip.trackId === "V1").map((clip) => clip.id)).toEqual([
    "c1",
  ]);
});

test("a locked track disables clip actions in the menu", async () => {
  await mount();
  await click("Lock Video 1");
  expect(current.tracks[0]).toMatchObject({ locked: true });
  await click("Clip intro-footage.mp4", { nth: 1, button: "right" });
  expect(disabled("Duplicate")).toBe(true);
  expect(disabled("Ripple delete")).toBe(true);
  expect(disabled("Cut")).toBe(true);
  expect(disabled("Delete")).toBe(true);
  expect(disabled("Split clip")).toBe(true);
  expect(disabled("Copy")).toBe(false);
  await shot("locked-track-menu-dark");
  await click("Close menu");
  await click("Unlock Video 1");
  expect(byLabel("Lock Video 1")).not.toBeNull();
  expect(current.tracks[0]!.locked).toBeUndefined();
});

test("a stale panel that tries to edit a locked track gets the server rejection explained", async () => {
  await mount();
  // The track was locked elsewhere (an agent) after the panel last refreshed.
  current = {
    ...current,
    tracks: current.tracks.map((track) => (track.id === "A1" ? { ...track, locked: true } : track)),
  };
  await click("Clip theme.mp3", { button: "right" });
  await click("Delete");
  expect(rejected.at(-1)).toBe("VIDEO_EDITOR_TRACK_LOCKED");
  expect(container!.textContent).toContain("That track is locked. Unlock it to change its clips.");
  await shot("locked-track-error-dark");
});

test("the lane menu closes gaps and the light theme and compact layout still render", async () => {
  await mount({ dark: false });
  await click("Track menu Video 1");
  await click("Close all gaps");
  expect(applied.at(-1)).toEqual({ type: "close_gap", trackId: "V1" });
  expect(current.clips.find((clip) => clip.id === "c5")!.start).toBe(10);
  await click("Track menu Video 1");
  await shot("track-menu-light");
});

test("compact layout keeps the track controls reachable", async () => {
  const errors = await mount({ dark: true, compact: true });
  expect(errors).toEqual([]);
  expect(byLabel("Lock Video 1")).not.toBeNull();
  await click("Track menu Video 1");
  expect(byLabel("Add video track")).not.toBeNull();
  await shot("track-menu-compact-dark");
});
