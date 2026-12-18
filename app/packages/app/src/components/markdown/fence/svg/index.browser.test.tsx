import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { SvgFence } from "./index";

// Loads the catalogs so the control renders its translated label.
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
  HighlightedCodeBlock: ({ code }: { code: string }) => <pre data-testid="code">{code}</pre>,
}));

const DRAWING = `<svg viewBox="0 0 120 60">
  <script>window.parent.svgFenceRan = true</script>
  <image href="https://svg-fence.invalid/pixel.png" width="10" height="10"/>
  <style>@import url(https://svg-fence.invalid/a.css);</style>
  <rect width="120" height="60" fill="#0a0" onload="window.svgFenceRan = true"/>
</svg>`;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  container.style.width = "400px";
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const render = (code: string) => act(() => root.render(<SvgFence code={code} />));
const picture = () => container.querySelector<HTMLImageElement>('[data-testid="svg-picture"]');

test("draws a hostile drawing as an image that runs and loads nothing", async () => {
  render(DRAWING);
  const image = picture()!;
  await image.decode();
  expect(image.naturalWidth).toBeGreaterThan(0);
  expect(image.src).toMatch(/^data:image\/svg\+xml/);
  expect(decodeURIComponent(image.src)).not.toMatch(/script|onload|svg-fence\.invalid/);
  // Nothing from the drawing is markup in the page.
  expect(container.querySelector("svg, script, style")).toBeNull();
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect((window as { svgFenceRan?: boolean }).svgFenceRan).toBeUndefined();
  expect(
    performance.getEntriesByType("resource").filter((e) => e.name.includes("svg-fence.invalid")),
  ).toEqual([]);
});

test("copies as the fence that was written", () => {
  render(DRAWING);
  const box = picture()!.parentElement!;
  expect(box.getAttribute("data-paseo-markdown-language")).toBe("svg");
  expect(box.getAttribute("data-paseo-markdown-fence-source")).toBe(DRAWING);
});

test("shows the code and goes back to the picture", () => {
  render(DRAWING);
  const toggle = () => container.querySelector<HTMLElement>('[data-testid="svg-fence-toggle"]')!;
  expect(toggle().textContent).toBe("View source");
  act(() => toggle().click());
  expect(picture()).toBeNull();
  expect(container.querySelector('[data-testid="code"]')?.textContent).toBe(DRAWING);
  expect(toggle().textContent).toBe("View diagram");
  act(() => toggle().click());
  expect(picture()).not.toBeNull();
});

test("is code while it streams in and a picture once it is whole", () => {
  render('<svg viewBox="0 0 10 10"><rect width="5"');
  expect(picture()).toBeNull();
  expect(container.querySelector('[data-testid="code"]')).not.toBeNull();
  render('<svg viewBox="0 0 10 10"><rect width="5"/></svg>');
  expect(picture()).not.toBeNull();
});

test("falls back to the code when the browser cannot draw it", () => {
  render(DRAWING);
  act(() => {
    picture()!.dispatchEvent(new Event("error"));
  });
  expect(picture()).toBeNull();
  expect(container.querySelector('[data-testid="code"]')).not.toBeNull();
});
