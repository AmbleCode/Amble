/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { BotsPersonaMascot } from "./persona-mascot";

const motion = vi.hoisted(() => ({ reduced: false, repeat: vi.fn(), cancel: vi.fn() }));
vi.mock("../mascot", () => ({
  DotMascot: ({ identity, size }: { identity: string; size?: number }) => (
    <span data-size={size}>{identity}</span>
  ),
}));
vi.mock("react-native-reanimated", () => ({
  createAnimatedComponent: (Component: React.ElementType) => Component,
  Easing: { sin: "sin", inOut: (value: string) => value },
  useReducedMotion: () => motion.reduced,
  useSharedValue: (initial: number) => React.useState(() => ({ value: initial }))[0],
  useAnimatedStyle: (value: () => object) => value(),
  withTiming: (value: number) => value,
  withSequence: (...values: number[]) => values[0],
  withRepeat: motion.repeat,
  cancelAnimation: motion.cancel,
}));
beforeEach(() => {
  motion.reduced = false;
  motion.repeat.mockReset().mockReturnValue(0);
  motion.cancel.mockReset();
});
afterEach(cleanup);

test("working motion stops on pause and keeps the exact mascot identity", () => {
  const view = render(<BotsPersonaMascot dotId="researcher" state="working" small active />);
  expect(motion.repeat).toHaveBeenCalledOnce();
  view.rerender(<BotsPersonaMascot dotId="researcher" state="paused" small active />);
  expect(view.getByText("researcher")).toBeTruthy();
  expect(view.getByTestId("song-persona-mascot").style.opacity).toBe("0.65");
  expect(motion.repeat).toHaveBeenCalledOnce();
  expect(motion.cancel.mock.calls.length).toBeGreaterThan(1);
  view.unmount();
  expect(motion.cancel.mock.calls.length).toBeGreaterThan(2);
});

test("reduced motion and hidden personas never start an animation", () => {
  motion.reduced = true;
  const view = render(<BotsPersonaMascot dotId="researcher" state="working" small active />);
  expect(motion.repeat).not.toHaveBeenCalled();
  motion.reduced = false;
  view.rerender(<BotsPersonaMascot dotId="researcher" state="working" small active={false} />);
  expect(motion.repeat).not.toHaveBeenCalled();
});

test("the in-chat strip draws the mascot large, and a slot with its own height can size it", () => {
  const strip = render(<BotsPersonaMascot dotId="researcher" state="idle" small active />);
  expect(strip.getByText("researcher").getAttribute("data-size")).toBe("96");
  strip.unmount();
  // The 56px mobile header passes 40 so the mascot sits inside the bar instead of overflowing it.
  const header = render(
    <BotsPersonaMascot dotId="researcher" state="idle" small size={40} active />,
  );
  expect(header.getByText("researcher").getAttribute("data-size")).toBe("40");
});
