/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AmbleStartupMark } from "./startup-mark";

const native = vi.hoisted(() => ({
  dark: true,
  stops: [] as { stopColor?: string; stopOpacity?: number }[][],
  masks: [] as { style?: { maskType?: string } }[],
}));
vi.mock("react-native-unistyles", async () => {
  const themes = await import("@/styles/theme");
  return {
    withUnistyles:
      (
        Component: React.ElementType,
        map: (theme: typeof themes.darkTheme | typeof themes.lightTheme) => object,
      ) =>
      (props: object) =>
        React.createElement(Component, {
          ...props,
          ...map(native.dark ? themes.darkTheme : themes.lightTheme),
        }),
  };
});
vi.mock("./logo", () => ({
  AmbleLogo: () => <span>Ribbon</span>,
  AMBLE_SYMBOL_URI: "/amble-symbol.png",
}));
vi.mock("react-native-svg", () => ({
  default: ({ children }: React.PropsWithChildren) => <svg>{children}</svg>,
  Rect: () => null,
  Image: () => null,
  Stop: () => null,
  Defs: ({ children }: React.PropsWithChildren) => children,
  Mask: ({ children, ...props }: React.PropsWithChildren<{ style?: { maskType?: string } }>) => {
    native.masks.push(props);
    return children;
  },
  LinearGradient: ({ children }: React.PropsWithChildren) => {
    native.stops.push(
      React.Children.toArray(children).map(
        (child) =>
          (child as React.ReactElement<{ stopColor?: string; stopOpacity?: number }>).props,
      ),
    );
    return null;
  },
}));
vi.mock("react-native-reanimated", () => ({
  createAnimatedComponent: (Component: React.ElementType) => Component,
  Easing: { linear: "linear" },
  useReducedMotion: () => false,
  useSharedValue: () => React.useState(() => ({ value: 0 }))[0],
  useAnimatedProps: () => ({}),
  withTiming: () => 0,
  withRepeat: () => 0,
  cancelAnimation: () => {},
}));
beforeEach(() => {
  vi.stubGlobal("React", React);
  native.stops = [];
  native.masks = [];
});
afterEach(cleanup);
it.each([true, false])("passes silver colors directly to native stops, dark=%s", (dark) => {
  native.dark = dark;
  render(<AmbleStartupMark />);
  expect(native.stops).toHaveLength(1);
  expect(native.stops[0].map((stop) => stop.stopColor)).toEqual(
    Array(3).fill(dark ? "#fafafa" : "#121214"),
  );
  expect(native.stops[0].map((stop) => stop.stopOpacity)).toEqual([0, 0.65, 0]);
});
it.each([true, false])("uses an alpha mask for native artwork, dark=%s", (dark) => {
  native.dark = dark;
  render(<AmbleStartupMark />);
  expect(native.masks).toHaveLength(1);
  expect(native.masks[0].style?.maskType).toBe("alpha");
});
