/** @vitest-environment jsdom */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
const fixture = vi.hoisted(() => ({
  handlers: {} as Record<string, (...args: unknown[]) => unknown>,
}));
vi.mock("react-native", () => ({
  View: ({ children }: { children: unknown }) => children,
  PanResponder: {
    create: (handlers: typeof fixture.handlers) => {
      fixture.handlers = handlers;
      return { panHandlers: {} };
    },
  },
}));
import { ViewSwitchGesture } from "./view-switch";
const state = (dx: number, dy = 0, touches = 1) => ({ dx, dy, numberActiveTouches: touches });
function invoke(name: string, dx: number, dy = 0, touches = 1) {
  return fixture.handlers[name]?.({}, state(dx, dy, touches));
}
afterEach(cleanup);

test("begin captures direction before PanResponder resets its grant coordinates", () => {
  const right = vi.fn();
  render(
    <ViewSwitchGesture scopeKey="host:workspace:agent" onSwipeRight={right}>
      chrome
    </ViewSwitchGesture>,
  );
  expect(invoke("onMoveShouldSetPanResponder", 20)).toBe(true);
  invoke("onPanResponderGrant", 0);
  act(() => invoke("onPanResponderRelease", 80, 2, 0));
  expect(right).toHaveBeenCalledOnce();
});

test.each(["multi-touch", "vertical", "terminated", "short"])(
  "%s chrome drag cannot switch views",
  (kind) => {
    const left = vi.fn();
    render(
      <ViewSwitchGesture scopeKey="view" onSwipeLeft={left}>
        chrome
      </ViewSwitchGesture>,
    );
    expect(invoke("onMoveShouldSetPanResponder", -20)).toBe(true);
    invoke("onPanResponderGrant", 0);
    if (kind === "multi-touch") invoke("onPanResponderMove", -30, 0, 2);
    if (kind === "vertical") invoke("onPanResponderMove", -30, 50);
    if (kind === "terminated") invoke("onPanResponderTerminate", -30);
    act(() => invoke("onPanResponderRelease", kind === "short" ? -30 : -100, 0, 0));
    expect(left).not.toHaveBeenCalled();
  },
);

test("new workspace or hidden navigation retires an in-flight gesture", () => {
  const right = vi.fn();
  const view = render(
    <ViewSwitchGesture scopeKey="old" onSwipeRight={right}>
      chrome
    </ViewSwitchGesture>,
  );
  invoke("onMoveShouldSetPanResponder", 20);
  invoke("onPanResponderGrant", 0);
  view.rerender(
    <ViewSwitchGesture scopeKey="new" onSwipeRight={right}>
      chrome
    </ViewSwitchGesture>,
  );
  act(() => invoke("onPanResponderRelease", 100, 0, 0));
  expect(right).not.toHaveBeenCalled();
  invoke("onMoveShouldSetPanResponder", 20);
  invoke("onPanResponderGrant", 0);
  view.rerender(
    <ViewSwitchGesture scopeKey="new" enabled={false} onSwipeRight={right}>
      chrome
    </ViewSwitchGesture>,
  );
  // Returning to the same destination cannot resurrect its canceled gesture.
  view.rerender(
    <ViewSwitchGesture scopeKey="new" onSwipeRight={right}>
      chrome
    </ViewSwitchGesture>,
  );
  act(() => invoke("onPanResponderRelease", 100, 0, 0));
  expect(right).not.toHaveBeenCalled();
});

test("unsupported direction and incidental vertical motion stay with existing controls", () => {
  const right = vi.fn();
  render(
    <ViewSwitchGesture scopeKey="view" onSwipeRight={right}>
      chrome
    </ViewSwitchGesture>,
  );
  expect(invoke("onMoveShouldSetPanResponder", -100)).toBe(false);
  expect(invoke("onMoveShouldSetPanResponder", 10, 50)).toBe(false);
});

test.each(["multi-touch", "vertical"])(
  "%s intent before capture cannot later become a swipe",
  (kind) => {
    const right = vi.fn();
    render(
      <ViewSwitchGesture scopeKey="view" onSwipeRight={right}>
        chrome
      </ViewSwitchGesture>,
    );
    invoke("onStartShouldSetPanResponderCapture", 0);
    expect(
      invoke(
        "onMoveShouldSetPanResponder",
        kind === "vertical" ? 10 : 30,
        kind === "vertical" ? 60 : 0,
        kind === "multi-touch" ? 2 : 1,
      ),
    ).toBe(false);
    expect(invoke("onMoveShouldSetPanResponder", 90)).toBe(false);
    act(() => invoke("onPanResponderRelease", 100, 0, 0));
    expect(right).not.toHaveBeenCalled();
  },
);
