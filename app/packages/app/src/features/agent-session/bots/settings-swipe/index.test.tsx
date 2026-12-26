/** @vitest-environment jsdom */
import React, { type ReactNode } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMobilePanelMotionState } from "@/mobile-panels/model";
import { BotSettingsSwipeSurface } from "./index";

const mocks = vi.hoisted(() => {
  type PanHandler = (...args: unknown[]) => unknown;
  interface RecordedPan {
    isEnabled: boolean;
    isManual: boolean;
    refArg: unknown;
    simultaneousArgs: unknown[];
    blockedArgs: unknown[];
    handlers: Record<string, PanHandler>;
  }
  return {
    isWeb: false,
    windowWidth: 390,
    runtime: null as {
      windowWidth: number;
      leftOpenGestureRef: { current: undefined };
      chromeGestureHosts: { value: { owner: number; ref: unknown }[] };
      openGesturesBlocked: { value: boolean };
      motionState: { value: ReturnType<typeof createMobilePanelMotionState> };
      position: { value: number };
      beginGesture: ReturnType<typeof vi.fn>;
      finishGesture: ReturnType<typeof vi.fn>;
    } | null,
    measuredBounds: new Map<
      unknown,
      { pageX: number; pageY: number; width: number; height: number }
    >(),
    panelRevision: 1,
    lastPan: null as RecordedPan | null,
    touchAction: undefined as string | undefined,
  };
});

vi.mock("react-native", () => ({
  Keyboard: { dismiss: vi.fn() },
  StyleSheet: {
    absoluteFill: {},
    create: <T extends Record<string, unknown>>(styles: T) => styles,
  },
  View: ({ children }: { children?: ReactNode }) => <div data-testid="swipe-view">{children}</div>,
  useWindowDimensions: () => ({ width: mocks.windowWidth, height: 844 }),
}));

vi.mock("react-native-gesture-handler", () => ({
  GestureDetector: ({
    children,
    touchAction,
  }: {
    children?: ReactNode;
    gesture: unknown;
    touchAction?: string;
  }) => {
    mocks.touchAction = touchAction;
    return <div data-testid="gesture-detector">{children}</div>;
  },
  Gesture: {
    Pan: () => {
      const pan = {
        isEnabled: true,
        isManual: false,
        refArg: undefined as unknown,
        simultaneousArgs: [] as unknown[],
        blockedArgs: [] as unknown[],
        handlers: {} as Record<string, (...args: unknown[]) => unknown>,
      };
      mocks.lastPan = pan;
      const builder = {
        withRef(ref: unknown) {
          pan.refArg = ref;
          return builder;
        },
        enabled(value: boolean) {
          pan.isEnabled = value;
          return builder;
        },
        manualActivation(value: boolean) {
          pan.isManual = value;
          return builder;
        },
        simultaneousWithExternalGesture(...refs: unknown[]) {
          pan.simultaneousArgs.push(...refs);
          return builder;
        },
        onTouchesDown(fn: (...args: unknown[]) => unknown) {
          pan.handlers.onTouchesDown = fn;
          return builder;
        },
        onTouchesMove(fn: (...args: unknown[]) => unknown) {
          pan.handlers.onTouchesMove = fn;
          return builder;
        },
        blocksExternalGesture(...refs: unknown[]) {
          pan.blockedArgs.push(...refs);
          return builder;
        },
        onUpdate(fn: (...args: unknown[]) => unknown) {
          pan.handlers.onUpdate = fn;
          return builder;
        },
        onStart(fn: (...args: unknown[]) => unknown) {
          pan.handlers.onStart = fn;
          return builder;
        },
        onEnd(fn: (...args: unknown[]) => unknown) {
          pan.handlers.onEnd = fn;
          return builder;
        },
        onFinalize(fn: (...args: unknown[]) => unknown) {
          pan.handlers.onFinalize = fn;
          return builder;
        },
      };
      return builder;
    },
  },
}));

vi.mock("react-native-reanimated", async () => {
  const { useState } = await import("react");
  return {
    default: {
      View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
    },
    cancelAnimation: () => undefined,
    Easing: { bezier: () => undefined },
    useAnimatedStyle: (style: () => unknown) => style(),
    // Animations land at once, so each move's end state can be read straight away.
    withTiming: (value: number, _config: unknown, done?: (finished: boolean) => void) => {
      done?.(true);
      return value;
    },
    useSharedValue: <T,>(initial: T) => useState(() => ({ value: initial }))[0],
    measure: (ref: unknown) => mocks.measuredBounds.get(ref) ?? null,
  };
});

vi.mock("@/contexts/horizontal-scroll-context", () => ({
  useHorizontalScrollOptional: () => null,
}));

vi.mock("@/keyboard", () => ({ hasSoftwareKeyboard: false }));

vi.mock("react-native-worklets", () => ({
  scheduleOnRN: <Args extends unknown[]>(fn: (...args: Args) => void, ...args: Args) => {
    fn(...args);
  },
}));

vi.mock("@/constants/platform", () => ({
  get isWeb() {
    return mocks.isWeb;
  },
}));

vi.mock("@/mobile-panels/provider", () => ({
  useMobilePanelsRuntimeOptional: () => mocks.runtime,
}));

vi.mock("@/stores/panel-store", () => ({
  usePanelStore: {
    getState: () => ({ mobilePanel: { revision: mocks.panelRevision } }),
  },
}));

function createStateManager() {
  return { activate: vi.fn(), fail: vi.fn() };
}

function touchEvent(x: number, y = 200, numberOfTouches = 1) {
  return { changedTouches: [{ absoluteX: x, absoluteY: y }], numberOfTouches };
}

const closed = { open: false, panel: <span>settings</span>, onClose: () => undefined };

describe("BotSettingsSwipeSurface", () => {
  beforeEach(() => {
    mocks.isWeb = false;
    mocks.windowWidth = 390;
    mocks.panelRevision = 1;
    mocks.measuredBounds.clear();
    mocks.lastPan = null;
    mocks.touchAction = undefined;
    mocks.runtime = {
      windowWidth: 390,
      leftOpenGestureRef: { current: undefined },
      chromeGestureHosts: { value: [] },
      openGesturesBlocked: { value: false },
      motionState: {
        value: createMobilePanelMotionState({ target: "agent", revision: 1 }),
      },
      position: { value: 0 },
      beginGesture: vi.fn(() => {
        mocks.runtime!.motionState.value = {
          ...mocks.runtime!.motionState.value,
          gesture: { startedRevision: 1 },
        };
        return 1;
      }),
      finishGesture: vi.fn(() => {
        mocks.runtime!.motionState.value = {
          ...mocks.runtime!.motionState.value,
          gesture: null,
        };
        return null;
      }),
    };
  });

  afterEach(cleanup);

  it("opens Bot settings on a right-to-left pull without claiming rightOpenGestureRef", () => {
    const onOpen = vi.fn();
    render(
      <BotSettingsSwipeSurface {...closed} enabled onOpen={onOpen}>
        <span>chat</span>
      </BotSettingsSwipeSurface>,
    );

    const pan = mocks.lastPan!;
    expect(pan.isEnabled).toBe(true);
    expect(pan.isManual).toBe(true);
    expect(pan.refArg).toBeUndefined();
    expect(pan.simultaneousArgs).toEqual([mocks.runtime!.leftOpenGestureRef]);
    expect(mocks.touchAction).toBe("pan-y");

    const sm = createStateManager();
    pan.handlers.onTouchesDown(touchEvent(250), sm);
    pan.handlers.onTouchesMove(touchEvent(220), sm);
    expect(sm.activate).toHaveBeenCalledTimes(1);
    expect(sm.fail).not.toHaveBeenCalled();

    pan.handlers.onStart();
    pan.handlers.onEnd({ translationX: -160, velocityX: -200 }, true);
    pan.handlers.onFinalize();

    expect(mocks.runtime!.finishGesture).toHaveBeenCalledWith({
      startedRevision: 1,
      target: "agent",
      success: true,
    });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("respects disabled, blocked, reserved chrome origins, and stale revisions", () => {
    const onOpen = vi.fn();
    const view = render(
      <BotSettingsSwipeSurface {...closed} enabled={false} onOpen={onOpen}>
        <span>chat</span>
      </BotSettingsSwipeSurface>,
    );
    const disabledSm = createStateManager();
    mocks.lastPan!.handlers.onTouchesDown(touchEvent(300), disabledSm);
    mocks.lastPan!.handlers.onTouchesMove(touchEvent(260), disabledSm);
    expect(disabledSm.fail).toHaveBeenCalledTimes(1);
    mocks.lastPan!.handlers.onFinalize();

    view.rerender(
      <BotSettingsSwipeSurface {...closed} enabled onOpen={onOpen}>
        <span>chat</span>
      </BotSettingsSwipeSurface>,
    );

    // Blocked by another surface (e.g. text selection)
    mocks.runtime!.openGesturesBlocked.value = true;
    const blockedSm = createStateManager();
    mocks.lastPan!.handlers.onTouchesDown(touchEvent(300), blockedSm);
    mocks.lastPan!.handlers.onTouchesMove(touchEvent(260), blockedSm);
    expect(blockedSm.fail).toHaveBeenCalledTimes(1);
    expect(blockedSm.activate).not.toHaveBeenCalled();
    mocks.lastPan!.handlers.onFinalize();
    mocks.runtime!.openGesturesBlocked.value = false;

    // Reserved chrome host (e.g. ViewSwitchGesture)
    const chromeRef = { tag: 99 };
    mocks.measuredBounds.set(chromeRef, { pageX: 0, pageY: 0, width: 390, height: 60 });
    mocks.runtime!.chromeGestureHosts.value = [{ owner: 1, ref: chromeRef }];
    const chromeSm = createStateManager();
    mocks.lastPan!.handlers.onTouchesDown(touchEvent(200, 30), chromeSm);
    expect(chromeSm.fail).toHaveBeenCalledTimes(1);
    mocks.lastPan!.handlers.onFinalize();
    mocks.runtime!.chromeGestureHosts.value = [];

    // Stale revision prevents commit
    const staleSm = createStateManager();
    mocks.lastPan!.handlers.onTouchesDown(touchEvent(250), staleSm);
    mocks.lastPan!.handlers.onTouchesMove(touchEvent(220), staleSm);
    mocks.lastPan!.handlers.onStart();
    mocks.panelRevision = 2;
    mocks.lastPan!.handlers.onEnd({ translationX: -200, velocityX: -600 }, true);
    mocks.lastPan!.handlers.onFinalize();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("requires right-edge start on web and still works standalone without MobilePanelsProvider", () => {
    mocks.isWeb = true;
    mocks.runtime = null;
    const onOpen = vi.fn();
    render(
      <BotSettingsSwipeSurface {...closed} enabled onOpen={onOpen}>
        <span>chat</span>
      </BotSettingsSwipeSurface>,
    );
    expect(mocks.touchAction).toBe("auto");

    const interiorSm = createStateManager();
    mocks.lastPan!.handlers.onTouchesDown(touchEvent(200), interiorSm);
    mocks.lastPan!.handlers.onTouchesMove(touchEvent(170), interiorSm);
    expect(interiorSm.fail).toHaveBeenCalledTimes(1);
    mocks.lastPan!.handlers.onFinalize();

    const edgeSm = createStateManager();
    mocks.lastPan!.handlers.onTouchesDown(touchEvent(380), edgeSm);
    mocks.lastPan!.handlers.onTouchesMove(touchEvent(350), edgeSm);
    expect(edgeSm.activate).toHaveBeenCalledTimes(1);
    mocks.lastPan!.handlers.onStart();
    mocks.lastPan!.handlers.onEnd({ translationX: -80, velocityX: -600 }, true);
    mocks.lastPan!.handlers.onFinalize();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("draws the settings during a pull and drops them when it is let go early", () => {
    const onOpen = vi.fn();
    const view = render(
      <BotSettingsSwipeSurface {...closed} enabled onOpen={onOpen}>
        <span>chat</span>
      </BotSettingsSwipeSurface>,
    );
    expect(view.queryByText("settings")).toBeNull();

    const pan = mocks.lastPan!;
    act(() => {
      pan.handlers.onStart();
    });
    expect(view.queryByText("settings")).not.toBeNull();

    act(() => {
      pan.handlers.onUpdate({ translationX: -40 });
      pan.handlers.onEnd({ translationX: -40, velocityX: 0 }, true);
    });
    expect(view.queryByText("settings")).toBeNull();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("closes on a left-to-right push and keeps the sidebar from opening with it", () => {
    const onClose = vi.fn();
    const view = render(
      <BotSettingsSwipeSurface {...closed} open enabled onOpen={vi.fn()} onClose={onClose}>
        <span>chat</span>
      </BotSettingsSwipeSurface>,
    );
    expect(view.queryByText("settings")).not.toBeNull();

    const pan = mocks.lastPan!;
    expect(pan.blockedArgs).toEqual([mocks.runtime!.leftOpenGestureRef]);
    const sm = createStateManager();
    act(() => {
      pan.handlers.onTouchesDown(touchEvent(100), sm);
      pan.handlers.onTouchesMove(touchEvent(130), sm);
      pan.handlers.onStart();
      pan.handlers.onEnd({ translationX: 200, velocityX: 100 }, true);
    });
    expect(sm.activate).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
