import { createElement, type ElementType } from "react";
import { cleanup } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, expect, test, vi } from "vitest";
import { page, commands } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { ReaderPreferencesProvider } from "@/features/file-previews/reader-chrome";
import { EbookPreview } from "../preview";
import { ebookFixture } from "../fixtures";
import { LayoutFrame } from "./viewport-frame";
import { createViewportState } from "@/features/file-previews/office-preview/surfaces/index";
import type { LayoutDocument } from "./render";
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: { breakpoint: "lg" } }),
    UnistylesRuntime: { themeName: "light", getTheme: () => lightTheme },
    withUnistyles: (Component: ElementType) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof lightTheme) => object }) {
        return createElement(Component, { ...props, ...uniProps?.(lightTheme) });
      },
    StyleSheet: {
      create: (input: object | ((theme: typeof lightTheme) => object)) =>
        typeof input === "function" ? input(lightTheme) : input,
      absoluteFillObject: { position: "absolute", inset: 0 },
    },
  };
});
afterEach(cleanup);
const style = { display: "flex", height: "100vh" };
const compactFrameStyle = { display: "flex", width: 390, height: 600 };
const hiddenFrameStyle = { display: "flex", width: 0, height: 0, overflow: "hidden" };
const currentSource = () => true;
const retainedFlowDocument: LayoutDocument = {
  srcdoc: "",
  body: "<h1>Retained chapter</h1>",
  rendition: "reflowable",
  unsupported: {},
  removed: {},
  denied: {},
  styled: false,
};
test("flow remeasures when its retained parent becomes visible without changing frame props", async () => {
  await page.viewport(460, 800);
  const positions = createViewportState();
  const surface = (visible: boolean) => (
    <div style={visible ? compactFrameStyle : hiddenFrameStyle}>
      <LayoutFrame
        document={retainedFlowDocument}
        width={200}
        title="Retained layout"
        testID="retained-book"
        enabled
        sourceId="retained-chapter"
        positions={positions}
        isCurrent={currentSource}
      />
    </div>
  );
  const view = render(surface(false));
  // A hidden parent has no usable flow geometry. Do not publish a synthetic
  // 200px document while its actual width is still unknown.
  expect(view.container.querySelector("iframe")).toBeNull();
  view.rerender(surface(true));
  await expect
    .poll(() => commands.officeLayoutFrameState("office-layout", "Retained chapter"))
    .toMatchObject({ layoutWidth: "390px", viewportWidth: 390, parentAccess: false, network: [] });
});
test("real reflow surface uses its available pane width while fixed pages keep authored geometry", async () => {
  await i18n.changeLanguage("en");
  await page.viewport(460, 800);
  const flowDocument: LayoutDocument = {
    srcdoc: "",
    body: "<h1>Measured chapter</h1>",
    rendition: "reflowable",
    unsupported: {},
    removed: {},
    denied: {},
    styled: false,
  };
  const positions = createViewportState();
  const surface = (contentDocument: LayoutDocument) => (
    <div style={compactFrameStyle}>
      <LayoutFrame
        document={contentDocument}
        width={200}
        title="Measured layout"
        testID="measured-book"
        enabled
        sourceId="measured-chapter"
        positions={positions}
        isCurrent={currentSource}
      />
    </div>
  );
  const view = render(surface(flowDocument));
  await expect
    .poll(() => commands.officeLayoutFrameState("office-layout", "Measured chapter"))
    .toMatchObject({ layoutWidth: "390px", viewportWidth: 390, parentAccess: false, network: [] });
  view.rerender(
    surface({ ...flowDocument, rendition: "pre-paginated", size: { width: 600, height: 800 } }),
  );
  await expect
    .poll(() => commands.officeLayoutFrameState("office-layout", "Measured chapter"))
    .toMatchObject({ layoutWidth: "600px", viewportWidth: 390, parentAccess: false, network: [] });
});
test("real opaque EPUB surface renders authored font, color, picture and playable local audio", async () => {
  await i18n.changeLanguage("en");
  await page.viewport(1100, 900);
  const asset = async (url: string) => {
    const response = await fetch(url);
    expect(response.ok).toBe(true);
    return new Uint8Array(await response.arrayBuffer());
  };
  const picture = await asset(
    new URL(
      "../../../../../../../../examples/file-readers/archive-members/swatch.png",
      import.meta.url,
    ).href,
  );
  const font = await asset("/fonts/source-sans-3.woff2");
  const audio = await asset(
    new URL("../../../../../assets/audio/thinking-tone.wav", import.meta.url).href,
  );
  const bytes = ebookFixture({
    "OPS/book.opf":
      '<package version="3.0"><metadata><dc:title xmlns:dc="urn:dc">Rich book</dc:title></metadata><manifest><item id="page" href="first.xhtml" media-type="application/xhtml+xml"/><item id="picture" href="picture.png" media-type="image/png"/><item id="font" href="font.woff2" media-type="font/woff2"/><item id="audio" href="tone.wav" media-type="audio/wav"/></manifest><spine><itemref idref="page"/></spine></package>',
    "OPS/first.xhtml":
      '<html><head><style>@font-face{font-family:EPUBSaved;src:url(font.woff2)}body{font-family:EPUBSaved}h1{font-size:30px;color:#174a7a}</style></head><body><h1>Authored chapter</h1><img src="picture.png"/><audio controls="controls" preload="none"><source src="tone.wav" type="audio/wav"/></audio><p>Local media and text</p></body></html>',
    "OPS/picture.png": picture,
    "OPS/font.woff2": font,
    "OPS/tone.wav": audio,
  });
  const surface = (enabled = true) => (
    <div style={style}>
      <ReaderPreferencesProvider>
        <EbookPreview bytes={bytes} fileName="rich.epub" enabled={enabled} />
      </ReaderPreferencesProvider>
    </div>
  );
  const view = render(surface());
  await expect
    .poll(() => commands.officeLayoutFrameState("office-layout", "Authored chapter"))
    .toMatchObject({
      imageWidth: 64,
      headingColor: "rgb(23, 74, 122)",
      headingSize: "30px",
      parentAccess: false,
      network: [],
    });
  const proof = await commands.officeLayoutFrameState("office-layout", "Authored chapter");
  expect(proof.headingFamily).toContain("EPUBSaved");
  expect(
    proof.fonts.some(
      (fontFace: { family: string; status: string }) =>
        fontFace.family.includes("EPUBSaved") && fontFace.status === "loaded",
    ),
  ).toBe(true);
  const played = await commands.officeLayoutPlayAudio();
  expect(played.ready).toBeGreaterThanOrEqual(2);
  expect(played.duration).toBeGreaterThan(0);
  expect(played.time).toBeGreaterThan(0);
  view.rerender(surface(false));
  await expect
    .poll(() => document.querySelectorAll('[data-testid="office-layout"]').length)
    .toBe(0);
  view.rerender(surface());
  await expect
    .poll(async () => (await commands.officeLayoutFrameState()).audioTime)
    .toBeGreaterThan(0);
  await page.screenshot({
    path: "../../../../../../../../output/file-layout-20261008/epub-authored-browser.png",
  });
});
