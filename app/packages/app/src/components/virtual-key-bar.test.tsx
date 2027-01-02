/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { VirtualKeyButton } from "./virtual-key-bar";

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderArrow() {
  const onPress = vi.fn();
  const repeat = vi.fn();
  const onHold = vi.fn(() => repeat);
  const view = (disabled: boolean) => (
    <VirtualKeyButton
      label="↑"
      accessibilityLabel="↑"
      testID="key"
      disabled={disabled}
      onPress={onPress}
      onHold={onHold}
    />
  );
  const screen = render(view(false));
  return {
    onPress,
    onHold,
    repeat,
    key: screen.getByTestId("key"),
    disable: () => screen.rerender(view(true)),
    unmount: screen.unmount,
  };
}

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("virtual key hold", () => {
  it("sends a tap once", () => {
    const { key, onPress, onHold } = renderArrow();
    fireEvent.mouseDown(key);
    wait(100);
    fireEvent.mouseUp(key);
    fireEvent.click(key);
    wait(1000);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onHold).not.toHaveBeenCalled();
  });

  it("repeats while held and stops on release without sending a tap", () => {
    const { key, onPress, onHold, repeat } = renderArrow();
    fireEvent.mouseDown(key);
    wait(1000);
    fireEvent.mouseUp(key);
    fireEvent.click(key);
    const sent = repeat.mock.calls.length;
    expect(onHold).toHaveBeenCalledTimes(1);
    expect(sent).toBeGreaterThan(5);
    wait(1000);
    expect(repeat).toHaveBeenCalledTimes(sent);
    expect(onPress).not.toHaveBeenCalled();
  });

  it.each(["disable", "unmount"] as const)("stops on %s, which gets no release", (how) => {
    const arrow = renderArrow();
    fireEvent.mouseDown(arrow.key);
    wait(1000);
    act(() => arrow[how]());
    const sent = arrow.repeat.mock.calls.length;
    wait(1000);
    expect(arrow.repeat).toHaveBeenCalledTimes(sent);
  });
});
