import { createElement, StrictMode, type ElementType } from "react";
import { cleanup } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { ReaderPreferencesProvider } from "@/features/file-previews/reader-chrome";
import type { ViewportSnapshot } from "@/features/file-previews/office-preview/surfaces/index";
import type { Theme } from "@/styles/theme";
import { EbookPreview } from "../preview";
import { ebookFixture } from "../fixtures";

interface SurfaceProps {
  body: string;
  width: number;
  enabled: boolean;
  sourceId: string;
  viewport: ViewportSnapshot;
  onChange(viewport: ViewportSnapshot, scale: number): void;
}
const fixture = vi.hoisted(() => ({
  surface: null as SurfaceProps | null,
  style: { minHeight: 200, width: "100%" },
}));
// Exercise the real EPUB producer and adapter against the public surface contract. Root owns the real bridge tests.
vi.mock("@/features/file-previews/office-preview/surfaces/index", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("@/features/file-previews/office-preview/surfaces/index")>();
  return {
    ...original,
    ViewportSurface: (props: SurfaceProps) => {
      fixture.surface = props;
      return props.enabled ? <div data-testid="book-surface" style={fixture.style} /> : null;
    },
    LayoutZoomControls: ({
      onOut,
      onIn,
      onFit,
    }: {
      onOut(): void;
      onIn(): void;
      onFit(): void;
    }) => (
      <>
        <button type="button" onClick={onOut}>
          Zoom out document
        </button>
        <button type="button" onClick={onFit}>
          Fit width
        </button>
        <button type="button" onClick={onIn}>
          Zoom in document
        </button>
      </>
    ),
  };
});
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: { breakpoint: "lg" } }),
    UnistylesRuntime: { getTheme: () => lightTheme, themeName: "light" },
    withUnistyles: (Component: ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(lightTheme),
          ...uniProps?.(lightTheme),
        });
      },
    StyleSheet: {
      create: (styles: object | ((theme: Theme) => object)) =>
        typeof styles === "function" ? styles(lightTheme) : styles,
    },
  };
});
beforeEach(async () => {
  await i18n.changeLanguage("en");
  fixture.surface = null;
});
afterEach(cleanup);
const pane = { width: "100%", height: "100vh", display: "flex" } as const;
const book = (bytes: Uint8Array, enabled = true) => (
  <div style={pane}>
    <ReaderPreferencesProvider>
      <EbookPreview bytes={bytes} fileName="retention.epub" enabled={enabled} />
    </ReaderPreferencesProvider>
  </div>
);
const position: ViewportSnapshot = {
  zoom: null,
  x: 20,
  y: 120,
  media: [{ index: 0, time: 12.5, paused: true, volume: 0.7, muted: false, rate: 1 }],
};

test("default authored layout and retained viewport/media/zoom across Find, modes and hide", async () => {
  await page.viewport(1200, 800);
  const bytes = ebookFixture({
    "OPS/first.xhtml":
      '<html lang="en"><head><style>body{color:#a00}.t{font-weight:bold}</style></head><body style="padding:12px"><h1 class="t">Authored chapter</h1><p>Findable text</p></body></html>',
  });
  const view = render(book(bytes));
  await expect.element(page.getByTestId("book-surface")).toBeVisible();
  expect(fixture.surface?.body).toContain("color:#a00");
  expect(fixture.surface?.body).toContain('style="padding:12px"');
  fixture.surface!.onChange(position, 0.8);
  await page.getByRole("button", { name: "Zoom in document", exact: true }).click();
  await expect.poll(() => fixture.surface?.viewport.zoom).toBeCloseTo(0.9);
  const savedId = fixture.surface!.sourceId;
  await page.getByTestId("reader-find-toggle").click();
  await expect
    .element(page.getByRole("heading", { name: "Authored chapter", exact: true }))
    .toBeVisible();
  await page.getByRole("textbox", { name: "Find in document", exact: true }).fill("Findable");
  await page.getByRole("button", { name: "Close find", exact: true }).click();
  await expect.element(page.getByTestId("book-surface")).toBeVisible();
  expect(fixture.surface?.sourceId).toBe(savedId);
  expect(fixture.surface?.viewport).toMatchObject({
    zoom: 0.9,
    x: 20,
    y: 120,
    media: position.media,
  });
  await page.getByRole("radio", { name: "Reading", exact: true }).click();
  await expect
    .element(page.getByRole("heading", { name: "Authored chapter", exact: true }))
    .toBeVisible();
  await page.getByRole("radio", { name: "Layout", exact: true }).click();
  await expect.element(page.getByTestId("book-surface")).toBeVisible();
  view.rerender(book(bytes, false));
  await expect.element(page.getByTestId("book-surface")).not.toBeInTheDocument();
  await expect
    .element(page.getByRole("heading", { name: "Authored chapter", exact: true }))
    .not.toBeInTheDocument();
  view.rerender(book(bytes.slice()));
  await expect.element(page.getByTestId("book-surface")).toBeVisible();
  expect(fixture.surface?.viewport).toMatchObject({
    zoom: 0.9,
    x: 20,
    y: 120,
    media: position.media,
  });
});

test("source replacement fences old viewport callbacks and StrictMode completes preparation", async () => {
  const view = render(<StrictMode>{book(ebookFixture())}</StrictMode>);
  await expect.element(page.getByTestId("book-surface")).toBeVisible();
  const old = fixture.surface!;
  view.rerender(
    <StrictMode>
      {book(
        ebookFixture({
          "OPS/first.xhtml": "<html><body><h1>Replacement chapter</h1></body></html>",
        }),
      )}
    </StrictMode>,
  );
  old.onChange(position, 0.8);
  await expect.poll(() => fixture.surface?.body.includes("Replacement chapter")).toBe(true);
  expect(fixture.surface?.sourceId).not.toBe(old.sourceId);
  expect(fixture.surface?.viewport).toMatchObject({ zoom: null, x: 0, y: 0, media: [] });
});
