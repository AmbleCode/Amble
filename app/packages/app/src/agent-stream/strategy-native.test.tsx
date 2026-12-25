/** @vitest-environment jsdom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { StreamItem } from "@/types/stream";
import type { StreamRenderInput } from "./strategy";

const diagnostic = vi.hoisted(() => ({
  trace: vi.fn(),
  measure: vi.fn(),
}));
const legend = vi.hoisted(() => ({
  onReady: null as (() => void) | null,
  onLayout: null as ((event: unknown) => void) | null,
  onContentSizeChange: null as ((width: number, height: number) => void) | null,
}));
vi.mock("@/performance/native-trace", () => ({
  nativePerformanceTrace: { isEnabled: () => true },
  traceInstant: diagnostic.trace,
}));
vi.mock("react-native", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const ReactModule = await import("react");
  return {
    ...actual,
    FlatList: ReactModule.forwardRef((props: { data: Array<{ text: string }> }, ref) => {
      ReactModule.useImperativeHandle(ref, () => ({
        getScrollResponder: () => ({ getInnerViewNode: () => 17 }),
      }));
      return ReactModule.createElement("div", {}, props.data.map((item) => item.text).join(""));
    }),
    Platform: {
      OS: "android",
      select: (values: Record<string, unknown>) => values.android ?? values.default,
    },
    Text: "span",
    UIManager: { measure: diagnostic.measure },
    View: "div",
  };
});
vi.mock("@legendapp/list/react-native", async () => {
  const ReactModule = await import("react");
  return {
    LegendList: ReactModule.forwardRef(
      (
        props: {
          data?: Array<{ text?: string }>;
          onReady?: () => void;
          onLayout?: (event: unknown) => void;
          onContentSizeChange?: (width: number, height: number) => void;
        },
        ref,
      ) => {
        ReactModule.useImperativeHandle(ref, () => ({
          getScrollResponder: () => ({ getInnerViewNode: () => 17 }),
          getNativeScrollRef: () => null,
          cancelScroll: () => undefined,
          scrollToEnd: () => undefined,
          scrollToBottom: () => undefined,
          scrollToIndex: () => undefined,
        }));
        legend.onReady = props.onReady ?? null;
        legend.onLayout = props.onLayout ?? null;
        legend.onContentSizeChange = props.onContentSizeChange ?? null;
        return ReactModule.createElement(
          "div",
          {},
          (props.data ?? []).map((item) => item.text ?? "").join(""),
        );
      },
    ),
    useSyncLayout: () => ({}),
  };
});
vi.mock("react-native-unistyles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-native-unistyles")>()),
  withUnistyles: (component: unknown) => component,
}));
vi.mock("@/components/ui/loading-spinner", () => ({ LoadingSpinner: () => null }));
vi.mock("@/components/ui/button", () => ({ Button: () => null }));
vi.mock("@/keyboard/shift", () => ({
  useKeyboardShift: () => ({ shift: { value: 0 } }),
  useKeyboardStreamInset: () => ({ contentInset: null, contentContainerPaddingBottom: 0 }),
}));
vi.mock("./scroll-keyboard-dismiss/use-scroll-keyboard-dismiss", () => ({
  useScrollKeyboardDismiss: () => ({}),
}));
vi.mock("./bottom-anchor-controller", () => ({
  useBottomAnchorController: () => ({
    mode: "detached",
    prepareForStickyContentChange: () => undefined,
    prepareForStickyViewportChange: () => undefined,
    handleViewportMetricsChange: () => undefined,
    handleContentSizeChange: () => undefined,
  }),
}));

import {
  beginConnectBudget,
  disposeConnectBudget,
  endConnectStage,
  startConnectStage,
} from "@/performance/connect-budget";
import { createNativeStreamStrategy } from "./strategy-native";

let root: Root | null;
let container: HTMLDivElement;
let frames: Array<FrameRequestCallback>;

beforeEach(() => {
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  diagnostic.trace.mockReset();
  diagnostic.measure.mockReset();
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.push(callback);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
  container = document.createElement("div");
  root = createRoot(container);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.unstubAllGlobals();
});

function input(text: string): StreamRenderInput {
  const row = { kind: "user_message", id: "row", text, timestamp: new Date() } as StreamItem;
  return {
    contentMaxWidth: 820,
    agentId: "private-chat",
    segments: { historyVirtualized: [], historyMounted: [row], liveHead: [] },
    boundary: { hasMountedHistory: true, hasVirtualizedHistory: false, hasLiveHead: false },
    renderers: {
      renderHistoryMountedRow: () => null,
      renderHistoryVirtualizedRow: () => null,
      renderLiveHeadRow: () => null,
      renderLiveAuxiliary: () => null,
    },
    listEmptyComponent: null,
    viewportRef: { current: null },
    routeBottomAnchorRequest: null,
    isAuthoritativeHistoryReady: true,
    onNearBottomChange: () => undefined,
    onNearHistoryStart: async () => false,
    isLoadingOlderHistory: false,
    hasOlderHistory: false,
    olderHistoryProgressKey: null,
    scrollEnabled: true,
    listStyle: {},
    baseListContentContainerStyle: {},
    forwardListContentContainerStyle: {},
  } as StreamRenderInput;
}

test("cached A and same-size B render only after B commits, and the placed list measures its content", () => {
  const budget = beginConnectBudget("private-host");
  startConnectStage(budget, "history_catchup", "private-chat");
  const strategy = createNativeStreamStrategy();
  act(() => root?.render(strategy.render(input("AAAA"))));
  expect(container.textContent).toContain("AAAA");
  act(() => {
    root?.render(strategy.render(input("BBBB")));
    endConnectStage(budget, "history_catchup", "success", "private-chat");
  });
  expect(container.textContent).toContain("BBBB");
  expect(container.textContent).not.toContain("AAAA");
  // LegendList places its rows before content height counts; a content size delivered first is
  // not a placed viewport either, and neither path marks the attempt before both are known.
  const marked = () =>
    diagnostic.trace.mock.calls.filter(([name]) => name === "amble.connect.content_layout_ready");
  act(() => legend.onContentSizeChange?.(800, 800));
  expect(marked()).toHaveLength(0);
  act(() => legend.onLayout?.({ nativeEvent: { layout: { width: 800, height: 600 } } }));
  act(() => legend.onReady?.());
  act(() => frames.splice(0).forEach((callback) => callback(0)));
  expect(marked()).toHaveLength(0);
  act(() => legend.onContentSizeChange?.(800, 800));
  expect(container.textContent).toContain("BBBB");
  expect(marked()).toHaveLength(1);
  disposeConnectBudget(budget);
});

test("unmounted viewport cannot act on an outstanding native content callback", () => {
  const budget = beginConnectBudget("private-host");
  const strategy = createNativeStreamStrategy();
  act(() => root?.render(strategy.render(input("AAAA"))));
  act(() => endConnectStage(budget, "history_catchup", "no_fetch", "private-chat"));
  act(() => legend.onLayout?.({ nativeEvent: { layout: { width: 800, height: 600 } } }));
  act(() => legend.onReady?.());
  act(() => frames.splice(0).forEach((callback) => callback(0)));
  const callback = legend.onContentSizeChange;
  act(() => root?.unmount());
  root = null;
  expect(() => act(() => callback?.(800, 800))).not.toThrow();
  expect(
    diagnostic.trace.mock.calls.some(([name]) => name === "amble.connect.content_layout_ready"),
  ).toBe(false);
  disposeConnectBudget(budget);
});
