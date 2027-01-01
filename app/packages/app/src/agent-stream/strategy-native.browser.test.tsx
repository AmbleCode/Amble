// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import React, { act, createRef, Profiler, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { View } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { KeyboardShiftProvider } from "@/keyboard/shift";
import { MobilePanelsProvider } from "@/mobile-panels/provider";
import { ShellLayoutProvider, type ShellIntent } from "@/shell-layout";
import { ViewportProvider } from "@/shell-layout/viewport-provider";
import { DEFAULT_CONTENT_MAX_WIDTH } from "@/styles/theme";
import type { StreamItem } from "@/types/stream";
import { useIsNearBottom, useNearBottom } from "./near-bottom";
import type { StreamRenderInput, StreamViewportHandle } from "./strategy";
import { createNativeStreamStrategy } from "./strategy-native";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// The real frame scheduler, with a note of each time it widens the draw distance.
const expansions = vi.hoisted(() => ({
  rows: [] as number[],
  countRows: (): number => 0,
}));
vi.mock("./initial-draw-distance", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./initial-draw-distance")>();
  return {
    createInitialDrawDistanceExpansion: (
      ...[frames, expand]: Parameters<typeof actual.createInitialDrawDistanceExpansion>
    ) =>
      actual.createInitialDrawDistanceExpansion(frames, () => {
        expansions.rows.push(expansions.countRows());
        expand();
      }),
  };
});

const ROW_HEIGHT = 200;
const ROW_COUNT = 200;
const VIEWPORT_WIDTH = 390;
const VIEWPORT_HEIGHT = 400;
const FILL = { flex: 1 };
const ROW_STYLE = { height: ROW_HEIGHT };

const INTENT: ShellIntent = {
  chromeEnabled: true,
  focusMode: false,
  leadingWantedDocked: false,
  leadingPreferredWidth: 280,
  trailingWantedOpen: false,
  trailingPreferredWidth: 320,
  trailingMinWidth: 240,
  centerMinWidth: 0,
  activeOverlay: "none",
  floatingHeaderEligible: false,
  hasTopLeftWindowControls: false,
  leadingUsageItemShown: false,
};

function makeRows(count: number): StreamItem[] {
  return Array.from({ length: count }, (_, index) => ({
    kind: "user_message" as const,
    id: `msg-${index}`,
    text: `Message ${index}`,
    timestamp: new Date(`2026-04-20T00:00:${String(index % 60).padStart(2, "0")}.000Z`),
  }));
}

/** A timeline whose rows are all mounted history, with the boundary flags that say so. */
function mountedHistory(rows: StreamItem[]): Pick<StreamRenderInput, "segments" | "boundary"> {
  return {
    segments: { historyVirtualized: [], historyMounted: rows, liveHead: [] },
    boundary: { hasVirtualizedHistory: false, hasMountedHistory: true, hasLiveHead: false },
  };
}

let root: Root;
let host: HTMLDivElement;

beforeEach(async () => {
  await page.viewport(VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
  host = document.createElement("div");
  host.style.cssText = `display:flex;flex-direction:column;width:${VIEWPORT_WIDTH}px;height:${VIEWPORT_HEIGHT}px`;
  document.body.appendChild(host);
  root = createRoot(host);
  expansions.rows = [];
  expansions.countRows = countRenderedRows;
});

afterEach(() => {
  vi.useRealTimers();
  act(() => root.unmount());
  host.remove();
});

function countRenderedRows(): number {
  return host.querySelectorAll('[data-testid^="native-row-"]').length;
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <ViewportProvider>
      <ShellLayoutProvider intent={INTENT} reconcileOverlayStore={false}>
        <KeyboardShiftProvider>
          <MobilePanelsProvider>
            <RetainedPanelActivity active>{children}</RetainedPanelActivity>
          </MobilePanelsProvider>
        </KeyboardShiftProvider>
      </ShellLayoutProvider>
    </ViewportProvider>
  );
}

// Forty short rows fit inside the draw distance, so scrolling them mounts and unmounts nothing.
const SHORT_ROW_COUNT = 40;
const SHORT_ROW_STYLE = { height: 40 };
const SHORT_VIEWPORT_STYLE = { height: 100 };

function renderShortRow(item: StreamItem) {
  return <View testID={`native-row-${item.id}`} style={SHORT_ROW_STYLE} />;
}

let commits = 0;
function countCommit() {
  commits += 1;
}

async function loadNoHistory() {
  return true;
}

function nextFrame() {
  return new Promise<number>((resolve) => requestAnimationFrame(resolve));
}

// The list places itself and widens its draw distance over several frames. Counting in frames lets
// a loaded machine take as long as it needs.
async function waitForCommitsToStop() {
  let seen = -1;
  while (seen !== commits) {
    seen = commits;
    await act(async () => {
      for (let frame = 0; frame < 10; frame += 1) await nextFrame();
    });
  }
}

describe("NativeStreamViewport", () => {
  it("shows a partial window first, widens it once after placing, and reports visibility once", async () => {
    const strategy = createNativeStreamStrategy();
    const rows = makeRows(ROW_COUNT);
    const viewportRef = createRef<StreamViewportHandle | null>();
    const visibilityEvents: boolean[] = [];
    const nearBottomEvents: boolean[] = [];
    let rowsAtFirstVisibility: number | null = null;
    let nearBottomAtFirstVisibility: boolean[] = [];

    await act(async () => {
      root.render(
        <Shell>
          <View style={FILL}>
            {strategy.render({
              agentId: "agent-1",
              ...mountedHistory(rows),
              renderers: {
                renderHistoryVirtualizedRow: () => null,
                renderHistoryMountedRow: (item) => (
                  <View testID={`native-row-${item.id}`} style={ROW_STYLE} />
                ),
                renderLiveHeadRow: (item) => (
                  <View testID={`native-row-${item.id}`} style={ROW_STYLE} />
                ),
                renderLiveAuxiliary: () => null,
              },
              listEmptyComponent: null,
              viewportRef,
              routeBottomAnchorRequest: null,
              isAuthoritativeHistoryReady: true,
              isInitialHistoryLoading: false,
              revealInitialHistory: true,
              onInitialHistoryVisibilityChange: (visible) => {
                visibilityEvents.push(visible);
                if (visible && rowsAtFirstVisibility === null) {
                  rowsAtFirstVisibility = countRenderedRows();
                  nearBottomAtFirstVisibility = [...nearBottomEvents];
                }
              },
              onNearBottomChange: (value) => nearBottomEvents.push(value),
              onNearHistoryStart: async () => false,
              isLoadingOlderHistory: false,
              hasOlderHistory: false,
              olderHistoryProgressKey: null,
              scrollEnabled: true,
              listStyle: FILL,
              baseListContentContainerStyle: undefined,
              forwardListContentContainerStyle: undefined,
              contentMaxWidth: undefined,
            })}
          </View>
        </Shell>,
      );
    });

    // The first paint mounts a window of the history, not all of it.
    await expect.poll(() => rowsAtFirstVisibility).not.toBeNull();
    expect(rowsAtFirstVisibility).toBeGreaterThan(0);
    expect(rowsAtFirstVisibility).toBeLessThan(ROW_COUNT / 2);
    // Placing the list at its end must not report that the reader left it.
    expect(nearBottomAtFirstVisibility).not.toContain(false);

    // Then, a frame later, the full draw distance, once.
    await expect.poll(() => expansions.rows.length).toBe(1);
    // Check the full event sequence after expansion so late duplicates fail.
    await act(async () => {
      for (let frame = 0; frame < 10; frame += 1) await nextFrame();
    });
    expect(expansions.rows).toHaveLength(1);
    expect(visibilityEvents).toEqual([false, true]);
  });

  it("commits nothing while a reader scrolls between the thresholds", async () => {
    const strategy = createNativeStreamStrategy();
    const rows = makeRows(SHORT_ROW_COUNT);
    const viewportRef = createRef<StreamViewportHandle | null>();
    const renderers: StreamRenderInput["renderers"] = {
      renderHistoryVirtualizedRow: () => null,
      renderHistoryMountedRow: renderShortRow,
      renderLiveHeadRow: renderShortRow,
      renderLiveAuxiliary: () => null,
    };
    const visibility: boolean[] = [];
    commits = 0;

    // The stream with the one subscriber `onNearBottomChange` has in the app: the button.
    function Timeline() {
      const nearBottom = useNearBottom("agent");
      const isNearBottom = useIsNearBottom(nearBottom);
      return (
        <View style={SHORT_VIEWPORT_STYLE}>
          {strategy.render({
            agentId: "agent",
            ...mountedHistory(rows),
            renderers,
            listEmptyComponent: null,
            viewportRef,
            routeBottomAnchorRequest: null,
            isAuthoritativeHistoryReady: true,
            onInitialHistoryVisibilityChange: (visible) => visibility.push(visible),
            onNearBottomChange: nearBottom.set,
            onNearHistoryStart: loadNoHistory,
            isLoadingOlderHistory: false,
            hasOlderHistory: true,
            olderHistoryProgressKey: "page-1",
            scrollEnabled: true,
            listStyle: FILL,
            baseListContentContainerStyle: undefined,
            forwardListContentContainerStyle: undefined,
            contentMaxWidth: DEFAULT_CONTENT_MAX_WIDTH,
          })}
          {isNearBottom ? null : <View testID="scroll-to-bottom" />}
        </View>
      );
    }

    await act(async () => {
      root.render(
        <Shell>
          <Profiler id="timeline" onRender={countCommit}>
            <Timeline />
          </Profiler>
        </Shell>,
      );
    });
    const scroller = host.querySelector<HTMLElement>('[data-testid="agent-chat-scroll"]');
    if (!scroller) throw new Error("Expected agent chat scroll container");
    const end = () => scroller.scrollHeight - scroller.clientHeight;
    // react-native-web hands the viewport the first event of a scroll, then another after 100ms of
    // quiet. Running that timer by hand makes every offset its own scroll on any machine.
    const scrollTo = (top: number) =>
      act(async () => {
        const dispatched = new Promise((resolve) =>
          scroller.addEventListener("scroll", resolve, { once: true }),
        );
        scroller.scrollTop = top;
        await dispatched;
        vi.advanceTimersByTime(100);
      });
    const button = () => host.querySelector('[data-testid="scroll-to-bottom"]');
    await expect.poll(countRenderedRows).toBe(SHORT_ROW_COUNT);
    await expect.poll(() => visibility.at(-1)).toBe(true);
    await expect.poll(() => end() - scroller.scrollTop).toBeLessThanOrEqual(1);
    await waitForCommitsToStop();
    expect(button()).toBeNull();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    // Leaving the end flips following and shows the button.
    const commitsAtEnd = commits;
    await scrollTo(end() - 400);
    expect(button()).not.toBeNull();
    expect(commits).toBeGreaterThan(commitsAtEnd);
    await waitForCommitsToStop();

    const settledCommits = commits;
    for (const offset of [420, 460, 520, 600, 700, 640, 560, 500]) {
      await scrollTo(end() - offset);
    }
    expect(commits - settledCommits).toBe(0);

    // Returning to the end hides the button, so the viewport was reporting throughout.
    await scrollTo(end());
    expect(button()).toBeNull();
  });
});
