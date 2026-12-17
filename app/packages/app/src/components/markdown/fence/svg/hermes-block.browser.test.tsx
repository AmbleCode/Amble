// Test cases ported from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// test/svgBlock.test.ts at 400e2399, plus the rendered-height case from
// github.com/kaishi00/hermes-conduit, ConduitTests/SVGDiagramTests.swift at ac64adba.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: run against Amble's fence in Chromium; a remount stands for a settling reply.
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { SvgFence } from "./index";
import { rememberSvgView, svgView } from "./view-memory";

void i18n;

vi.mock("react-native-unistyles", async () => {
  const { lightTheme: theme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      create: (factory: unknown) =>
        typeof factory === "function" ? (factory as (t: unknown) => unknown)(theme) : factory,
    },
    withUnistyles:
      (Component: React.ElementType, mapping?: (theme: unknown) => object) =>
      ({ uniProps, ...props }: { uniProps?: (theme: unknown) => object }) => (
        <Component {...mapping?.(theme)} {...uniProps?.(theme)} {...props} />
      ),
    useUnistyles: () => ({ theme, rt: {} }),
    UnistylesRuntime: { themeName: "light", getTheme: () => theme },
  };
});
vi.mock("@/components/highlighted-code-block", () => ({
  HighlightedCodeBlock: ({ code }: { code: string }) => <pre>{code}</pre>,
}));

const svg = (n: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><title>Chart ${n}</title><rect width="${n}" height="10"/></svg>`;

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  container.style.width = "340px";
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const render = (source: string, key = "a") =>
  act(() => root.render(<SvgFence key={key} code={source} />));
const image = () => container.querySelector<HTMLImageElement>('[data-testid="svg-picture"]');
const code = () => container.querySelector("pre");
const toggle = () => container.querySelector<HTMLElement>('[data-testid="svg-fence-toggle"]');
const fail = () =>
  act(() => {
    image()!.dispatchEvent(new Event("error"));
  });

test("toggles the picture and its source both ways", () => {
  render(svg(1));
  expect(image()?.alt).toBe("Chart 1");
  expect(code()).toBeNull();
  act(() => toggle()!.click());
  expect(image()).toBeNull();
  expect(code()?.textContent).toContain("<rect");
  expect(toggle()?.textContent).toBe("View diagram");
  act(() => toggle()!.click());
  expect(image()).not.toBeNull();
  expect(code()).toBeNull();
  expect(toggle()?.textContent).toBe("View source");
});

test("shows a new source as its own block, not in the view the old one was left in", () => {
  render(svg(7));
  fail();
  expect(image()).toBeNull();
  render(svg(8));
  expect(image()?.alt).toBe("Chart 8");
  expect(toggle()?.textContent).toBe("View source");
});

test("falls back to the code when the picture fails to load, and offers no toggle", () => {
  render(svg(2));
  fail();
  expect(image()).toBeNull();
  expect(code()?.textContent).toContain("<rect");
  expect(toggle()).toBeNull();
});

test("keeps View source across a remount", () => {
  render(svg(3));
  act(() => toggle()!.click());
  render(svg(3), "b");
  expect(image()).toBeNull();
  expect(code()?.textContent).toContain("<rect");
  act(() => toggle()!.click());
  render(svg(3), "c");
  expect(image()).not.toBeNull();
});

test("keeps a failed picture as code across a remount without trying it again", () => {
  render(svg(4));
  fail();
  render(svg(4), "b");
  expect(image()).toBeNull();
  expect(code()).not.toBeNull();
});

test("remembers at most 200 blocks, the least recently set going first", () => {
  for (let i = 0; i < 201; i++) rememberSvgView(`k${i}`, "source");
  expect(svgView("k0")).toBeUndefined();
  expect(svgView("k1")).toBe("source");
  expect(svgView("k200")).toBe("source");
  rememberSvgView("k1", undefined);
  expect(svgView("k1")).toBeUndefined();
});

test("a viewBox-only drawing renders with a visible height", async () => {
  render(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 60"><rect x="5" y="20" width="40" height="10" rx="4" fill="#888"/><text x="60" y="30">label</text></svg>',
  );
  await image()!.decode();
  expect(image()!.getBoundingClientRect().height).toBeGreaterThan(10);
});
