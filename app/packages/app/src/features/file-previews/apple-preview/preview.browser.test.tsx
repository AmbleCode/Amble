import { createElement, type ElementType, type ReactNode } from "react";
import { cleanup } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, expect, test, vi } from "vitest";
import { page, commands } from "vitest/browser";
import { PagesDocument, ImageModel } from "cupertino-files";
import { zipSync, strToU8 } from "fflate";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
import { ApplePreview } from "./preview";
const pagesUrl = new URL("./fixtures/simple.pages", import.meta.url).href;
const keynoteUrl = new URL("./fixtures/simple.key", import.meta.url).href;

const fixture = vi.hoisted(() => ({ dark: false, enlarged: false }));
// Use real Amble tokens and real RN Web controls; only the native Unistyles
// runtime bridge is replaced, matching existing file-reader browser fixtures.
vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  const theme = () => {
    const current = fixture.dark ? darkTheme : lightTheme;
    return fixture.enlarged
      ? { ...current, fontSize: { ...current.fontSize, base: 24, sm: 20, content: 26 } }
      : current;
  };
  return {
    useUnistyles: () => ({ theme: theme(), rt: { breakpoint: "lg" } }),
    UnistylesRuntime: { themeName: "light", getTheme: theme },
    withUnistyles: (Component: ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: object | ((theme: Theme) => object)) => {
        if (typeof styles !== "function") return styles;
        const result = {};
        for (const key of Object.keys(styles(theme())))
          Object.defineProperty(result, key, {
            enumerable: true,
            get: () => (styles(theme()) as Record<string, unknown>)[key],
          });
        return result;
      },
    },
  };
});
afterEach(() => {
  void i18n;
  cleanup();
  fixture.dark = false;
  fixture.enlarged = false;
});
const bytesFrom = async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer());
const frameStyle = { height: "100vh", display: "flex", margin: 0 } as const;
const frame = (children: ReactNode) => <div style={frameStyle}>{children}</div>;
const mount = (bytes: Uint8Array, fileName: string, enabled = true) =>
  render(frame(<ApplePreview bytes={bytes} fileName={fileName} enabled={enabled} />));

const findInput = () => page.getByRole("textbox", { name: "Find in document", exact: true });
const openFind = async () => page.getByRole("button", { name: "Find", exact: true }).click();
const reading = async () => page.getByRole("button", { name: "Reading", exact: true }).click();

test("Apple retains its text page on authorized hide/show", async () => {
  const bytes = await bytesFrom(keynoteUrl);
  const view = mount(bytes, "presentation.key");
  await reading();
  await expect
    .element(page.getByRole("button", { name: "Previous text blocks", exact: true }))
    .toBeDisabled();
  await page.getByRole("button", { name: "Next text blocks", exact: true }).click();
  await expect.element(page.getByText("Blocks 21–40 of 40", { exact: true })).toBeVisible();
  view.rerender(
    frame(<ApplePreview bytes={bytes.slice()} fileName="presentation.key" enabled={false} />),
  );
  expect(view.container.textContent).toBe("");
  view.rerender(frame(<ApplePreview bytes={bytes.slice()} fileName="presentation.key" />));
  await expect.element(page.getByText("Blocks 21–40 of 40", { exact: true })).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Next text blocks", exact: true }))
    .toBeDisabled();
});
test("desktop Pages retains actual text and exposes detailed fidelity", async () => {
  await page.viewport(1200, 900);
  mount(await bytesFrom(pagesUrl), "report.pages");
  await reading();
  await expect.element(page.getByText(/hello pages/)).toBeVisible();
  await page.getByRole("button", { name: "Text only: preview details", exact: true }).click();
  await expect.element(page.getByText(/May include notes and template text/)).toBeVisible();
});
test("compact enlarged Keynote finds actual text beyond templates and highlights it", async () => {
  fixture.dark = true;
  fixture.enlarged = true;
  await page.viewport(390, 844);
  mount(await bytesFrom(keynoteUrl), "presentation.key");
  await reading();
  await expect.element(page.getByText("40 text blocks", { exact: true })).toBeVisible();
  await openFind();
  await findInput().fill("HELLO KEYNOTE");
  await expect.element(page.getByText(/hello keynote/)).toBeVisible();
  await expect.element(page.getByText("1 of 1", { exact: true }).first()).toBeVisible();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  await findInput().fill("no such document text");
  await expect.element(page.getByText("No matches", { exact: true }).first()).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Next match", exact: true }))
    .toBeDisabled();
});
test("authorized hide/show retains find but renders no document DOM; source change resets", async () => {
  await page.viewport(390, 844);
  const bytes = await bytesFrom(keynoteUrl);
  const view = mount(bytes, "presentation.key");
  await reading();
  await expect.element(page.getByText("40 text blocks", { exact: true })).toBeVisible();
  await openFind();
  await findInput().fill("hello keynote");
  await expect.element(page.getByText(/hello keynote/)).toBeVisible();
  view.rerender(
    frame(<ApplePreview bytes={bytes.slice()} fileName="presentation.key" enabled={false} />),
  );
  expect(view.container.textContent).toBe("");
  expect(view.queryByTestId("apple-text-scroll")).toBeNull();
  view.rerender(frame(<ApplePreview bytes={bytes.slice()} fileName="presentation.key" />));
  await expect.element(findInput()).toHaveValue("hello keynote");
  await expect.element(page.getByText(/hello keynote/)).toBeVisible();
  view.rerender(frame(<ApplePreview bytes={await bytesFrom(pagesUrl)} fileName="report.pages" />));
  await reading();
  await expect.element(page.getByText(/hello pages/)).toBeVisible();
  expect(findInput().elements()).toHaveLength(0);
  await openFind();
  await expect.element(findInput()).toHaveValue("");
});
test("duplicate text is preserved by default and only hidden on explicit request", async () => {
  const bytes = zipSync({
    "index.xml": strToU8(
      '<sl:document xmlns:sl="urn:sl" xmlns:sf="urn:sf"><sf:p>Repeated</sf:p><sf:p>Repeated</sf:p><sf:p>Actual content</sf:p></sl:document>',
    ),
  });
  mount(bytes, "repeat.pages");
  await reading();
  await expect.element(page.getByText("3 text blocks", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "More actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Hide duplicate text", exact: true }).click();
  await expect.element(page.getByText(/1 duplicate text blocks hidden/)).toBeVisible();
  await page.getByRole("button", { name: "More actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Show duplicate text", exact: true }).click();
  await expect.element(page.getByText("3 text blocks", { exact: true })).toBeVisible();
});
test("replacement and parent disconnect dispose old text and keep exact diagnostic guidance", async () => {
  const bytes = await bytesFrom(pagesUrl);
  const view = mount(bytes, "report.pages");
  await reading();
  await expect.element(page.getByText(/hello pages/)).toBeVisible();
  view.rerender(frame(<div>Disconnected</div>));
  expect(page.getByText(/hello pages/).elements()).toHaveLength(0);
  const unsupported = zipSync({ "Metadata/Properties.plist": strToU8("metadata") });
  view.rerender(frame(<ApplePreview bytes={unsupported} fileName="unsupported.pages" />));
  await expect.element(page.getByText(/Export a PDF from Pages or Keynote/)).toBeVisible();
  await page.getByRole("button", { name: "Details", exact: true }).click();
  await expect.element(page.getByText("APPLE_UNSUPPORTED", { exact: true })).toBeVisible();
});

test("Pages defaults to actual styled layout and retains its view through Find and hide/show", async () => {
  await page.viewport(1200, 900);
  const doc = PagesDocument.blank();
  doc.body.setText("Rich document\nA searchable second paragraph\n");
  doc.applyCharacterFormatting(0, 13, {
    bold: true,
    fontSize: 28,
    fontColor: { r: 0, g: 0.2, b: 0.8 },
  });
  const response = await fetch(
    new URL(
      "../../../../../../../examples/file-readers/archive-members/swatch.png",
      import.meta.url,
    ),
  );
  expect(response.ok).toBe(true);
  doc.insertInlineImage(14, new Uint8Array(await response.arrayBuffer()), {
    fileName: "picture.png",
    width: 64,
    height: 48,
  });
  const bytes = doc.save(),
    view = mount(bytes, "rich.pages");
  await expect
    .poll(() => commands.officeLayoutFrameState("office-layout", "Rich document"))
    .toMatchObject({
      pages: 1,
      images: 1,
      imageWidth: 64,
      parentAccess: false,
      network: [],
      headingColor: "rgb(0, 51, 204)",
    });
  await page.getByRole("button", { name: "Zoom in document", exact: true }).click();
  await expect.element(page.getByRole("button", { name: /Fit width.*110%/ })).toBeVisible();
  await openFind();
  await findInput().fill("searchable");
  await expect.element(page.getByText("1 of 1", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Close find", exact: true }).click();
  await expect.element(page.getByRole("button", { name: /Fit width.*110%/ })).toBeVisible();
  await expect
    .poll(() => commands.officeLayoutFrameState("office-layout", "Rich document"))
    .toMatchObject({ imageWidth: 64 });
  view.rerender(
    frame(<ApplePreview bytes={bytes.slice()} fileName="rich.pages" enabled={false} />),
  );
  await expect.poll(() => view.queryByTestId("office-layout")).toBeNull();
  view.rerender(frame(<ApplePreview bytes={bytes.slice()} fileName="rich.pages" />));
  await expect.element(page.getByRole("button", { name: /Fit width.*110%/ })).toBeVisible();
  await page.screenshot({
    path: "../../../../../../../output/file-layout-20261008/apple-pages-layout-browser.png",
  });
});

test("Pages renders a saved nonzero crop with its visible clipping extent", async () => {
  await page.viewport(1200, 900);
  const doc = PagesDocument.blank();
  doc.body.setText("Cropped image\nAfter\n");
  const response = await fetch(
    new URL(
      "../../../../../../../examples/file-readers/archive-members/swatch.png",
      import.meta.url,
    ),
  );
  const inserted = doc.insertInlineImage(14, new Uint8Array(await response.arrayBuffer()), {
    fileName: "cropped.png",
    width: 100,
    height: 100,
  });
  const image = new ImageModel(doc.store, doc.object(inserted.imageId)!);
  image.setCrop({ x: 25, y: 0, width: 50, height: 50 });
  mount(doc.save(), "cropped.pages");
  await expect
    .poll(() => commands.officeLayoutFrameState("office-layout", "Cropped image"))
    .toMatchObject({
      imageWidth: 64,
      imageLeft: "-33.3333px",
      parentAccess: false,
      network: [],
    });
  const cropped = await commands.officeLayoutFrameState("office-layout", "Cropped image");
  // Chromium lays out to 1/64 CSS-pixel units; source geometry remains exact in pure tests.
  expect(Number.parseFloat(cropped.imageFrameWidth!)).toBeCloseTo((50 * 4) / 3, 1);
  expect(Number.parseFloat(cropped.imageFrameHeight!)).toBeCloseTo((50 * 4) / 3, 1);
  await page.screenshot({
    path: "../../../../../../../output/file-layout-20261008/apple-crop-layout-browser.png",
  });
});
