/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AmbleStartupMark } from "./startup-mark";

const motion = vi.hoisted(() => ({
  reduced: false,
  repeat: vi.fn(),
  timing: vi.fn(),
  cancel: vi.fn(),
  remove: vi.fn(),
  subscribe: vi.fn(),
  time: 0,
}));
vi.mock("react-native", async (original) => ({
  ...(await original<object>()),
  AppState: { currentState: "active", addEventListener: motion.subscribe },
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  return {
    withUnistyles:
      (Component: React.ElementType, mapping?: (theme: typeof darkTheme) => object) =>
      (props: object) =>
        React.createElement(Component, { ...props, ...mapping?.(darkTheme) }),
  };
});
vi.mock("./logo", () => ({
  AmbleLogo: () => <span aria-label="Amble">Silver ribbon</span>,
  AMBLE_SYMBOL_URI: "/amble-symbol.png",
}));
vi.mock("react-native-svg", () => ({
  default: ({ children }: React.PropsWithChildren) => <svg>{children}</svg>,
  Rect: (props: React.SVGProps<SVGRectElement>) => <rect {...props} />,
  Image: ({ href, ...props }: React.SVGProps<SVGImageElement>) => <image href={href} {...props} />,
  Mask: (props: React.SVGProps<SVGMaskElement>) => <mask {...props} />,
  Defs: (props: React.SVGProps<SVGDefsElement>) => <defs {...props} />,
  LinearGradient: (props: React.SVGProps<SVGLinearGradientElement>) => (
    <linearGradient {...props} />
  ),
  Stop: (props: React.SVGProps<SVGStopElement>) => <stop {...props} />,
}));
vi.mock("react-native-reanimated", () => ({
  createAnimatedComponent:
    (Component: React.ElementType) =>
    ({ animatedProps, ...props }: { animatedProps: object }) => (
      <Component {...props} {...animatedProps} />
    ),
  Easing: { linear: "linear" },
  useReducedMotion: () => motion.reduced,
  useSharedValue: () => React.useState(() => ({ value: motion.time }))[0],
  useAnimatedProps: (callback: () => object) => callback(),
  withTiming: motion.timing,
  withRepeat: motion.repeat,
  cancelAnimation: motion.cancel,
}));
beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  motion.reduced = false;
  motion.time = 0;
  motion.repeat.mockReset().mockReturnValue(0);
  motion.timing.mockReset().mockImplementation((value: number) => value);
  motion.cancel.mockReset();
  motion.remove.mockReset();
  motion.subscribe.mockReset().mockReturnValue({ remove: motion.remove });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("clips a single silver sweep to the same artwork as the visible logo", () => {
  const view = render(<AmbleStartupMark />);
  const rect = view.container.querySelector("rect")!;
  const mask = view.container.querySelector("mask")!;
  expect(rect.getAttribute("mask")).toBe(`url(#${mask.id})`);
  expect(mask.style.maskType).toBe("alpha");
  expect(mask.querySelector("image")?.getAttribute("href")).toBe("/amble-symbol.png");
  const gradient = view.container.querySelector("linearGradient")!;
  expect(rect.getAttribute("fill")).toBe(`url(#${gradient.id})`);
  expect([...gradient.children].map((stop) => stop.getAttribute("stop-color"))).toEqual([
    "#fafafa",
    "#fafafa",
    "#fafafa",
  ]);
  expect(motion.repeat).toHaveBeenCalledWith(1, -1, false);
  view.unmount();
  expect(motion.cancel).toHaveBeenCalledTimes(2);
  expect(motion.remove).toHaveBeenCalledOnce();
});

it("shows the complete static mark without a sweep for reduced motion", () => {
  motion.reduced = true;
  const view = render(<AmbleStartupMark />);
  expect(view.getByLabelText("Amble")).toBeTruthy();
  expect(view.container.querySelector("svg")).toBeNull();
  expect(motion.repeat).not.toHaveBeenCalled();
  expect(motion.timing).not.toHaveBeenCalled();
});

it.each([
  [0, -50],
  [1 / 6, 50],
  [1 / 3, 150],
  [0.8, 150],
])("moves across the mark, then rests outside it at progress %s", (time, x) => {
  motion.time = time;
  const view = render(<AmbleStartupMark />);
  expect(Number(view.container.querySelector("rect")?.getAttribute("x"))).toBeCloseTo(x);
});

it("uses separate gradient and mask ids for simultaneous marks", () => {
  const view = render(
    <>
      <AmbleStartupMark />
      <AmbleStartupMark />
    </>,
  );
  const ids = [...view.container.querySelectorAll("[id]")].map((node) => node.id);
  expect(new Set(ids).size).toBe(ids.length);
});

it("pauses hidden-page work and resumes when the page becomes visible", () => {
  const view = render(<AmbleStartupMark />);
  motion.repeat.mockClear();
  vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  document.dispatchEvent(new Event("visibilitychange"));
  expect(motion.repeat).not.toHaveBeenCalled();
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  document.dispatchEvent(new Event("visibilitychange"));
  expect(motion.repeat).toHaveBeenCalledOnce();
  view.unmount();
  motion.repeat.mockClear();
  document.dispatchEvent(new Event("visibilitychange"));
  expect(motion.repeat).not.toHaveBeenCalled();
});
