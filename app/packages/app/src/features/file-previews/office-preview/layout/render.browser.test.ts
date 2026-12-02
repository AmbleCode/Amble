import { afterEach, beforeEach, expect, test } from "vitest";
import { page, commands } from "vitest/browser";
import { renderOfficeLayout } from "./render.web";
import { layoutHtml, sanitizeLayout } from "./markup";
import { richDocxFixture, richPptxFixture } from "./fixtures";
import { zipSync } from "fflate";
import { content, styles, pageLayout, odfFiles, PNG_1X1 } from "./odf-fixtures";
import { nativeLayoutDocument } from "./native-document";
import { richLegacyDoc, richLegacyPpt } from "./legacy-fixtures";

const frames: HTMLIFrameElement[] = [];
beforeEach(async () => {
  await page.viewport(1200, 900);
});
afterEach(() => {
  frames.splice(0).forEach((frame) => frame.remove());
});
async function swatch() {
  const response = await fetch(
    new URL(
      "../../../../../../../../examples/file-readers/archive-members/swatch.png",
      import.meta.url,
    ),
  );
  expect(response.ok).toBe(true);
  return new Uint8Array(await response.arrayBuffer());
}
async function mount(body: string, width: number) {
  const frame = document.createElement("iframe");
  frame.dataset.testid = "layout-test";
  frame.title = "Document layout";
  frame.sandbox.value = "";
  frame.srcdoc = layoutHtml(body, 1, width);
  frame.style.cssText = "width:1100px;height:850px;border:0";
  document.body.append(frame);
  frames.push(frame);
  await expect
    .poll(() => commands.officeLayoutFrameState("layout-test"))
    .toMatchObject({ parentAccess: false });
}
test("renders real DOCX page geometry, authored typography, header and embedded image", async () => {
  const layout = await renderOfficeLayout(richDocxFixture(await swatch()), "DOCX", 0);
  expect(layout.pages).toBe(2);
  await mount(layout.body, layout.width);
  await expect
    .poll(() => commands.officeLayoutFrameState("layout-test"))
    .toMatchObject({ imageWidth: 64 });
  const proof = await commands.officeLayoutFrameState("layout-test");
  expect(proof.text).toContain("Project studio");
  expect(proof.text).toContain("Second page content");
  expect(proof.pages).toBe(2);
  expect(proof.width).toBe("816px");
  expect(proof.headingColor).toBe("rgb(23, 74, 122)");
  expect(proof.links).toBe(0);
  expect(proof.network).toEqual([]);
  await page.screenshot({
    path: "../../../../../../../../output/file-layout-20261008/docx-layout-browser.png",
  });
});
test("renders legacy Word authored page geometry, typography and embedded picture", async () => {
  const layout = await renderOfficeLayout(richLegacyDoc(), "DOC", 0);
  await mount(layout.body, layout.width);
  await expect
    .poll(() => commands.officeLayoutFrameState("layout-test", "Legacy authored title"))
    .toMatchObject({
      pages: 2,
      imageWidth: 1,
      width: "816px",
      headingSize: "32px",
      headingColor: "rgb(23, 74, 122)",
      parentAccess: false,
      network: [],
    });
  await page.screenshot({
    path: "../../../../../../../../output/file-layout-20261008/legacy-doc-layout-browser.png",
  });
});
test("renders current legacy PowerPoint saved slide order and local picture through the sanitizer", async () => {
  const first = await renderOfficeLayout(richLegacyPpt({ rotation: 45 }), "PPT", 0);
  expect(first.pages).toBe(2);
  expect(first.body).not.toContain("Obsolete A");
  expect(first.body).toContain("transform:rotate(45deg)");
  await mount(first.body, first.width);
  await expect
    .poll(() => commands.officeLayoutFrameState("layout-test"))
    .toMatchObject({ imageWidth: 1, parentAccess: false, network: [] });
  expect((await commands.officeLayoutFrameState("layout-test")).text).toContain(
    "Current B comes first",
  );
  const second = await renderOfficeLayout(richLegacyPpt(), "PPT", 1);
  expect(second.body).toContain("Current styled A");
  expect(second.body).not.toContain("Obsolete A");
  await page.screenshot({
    path: "../../../../../../../../output/file-layout-20261008/legacy-ppt-layout-browser.png",
  });
});
test("renders PPTX authored placement, picture, colors and column chart, following slide order", async () => {
  const bytes = await richPptxFixture(await swatch());
  const first = await renderOfficeLayout(bytes, "PPTX", 0);
  expect(first.pages).toBe(2);
  expect(first.body).toContain("Positioned slide with chart");
  expect(first.body).toContain("Q1");
  expect(first.body).toContain("Q2");
  expect(first.partial).toBe(0);
  await mount(first.body, first.width);
  expect((await commands.officeLayoutFrameState("layout-test")).images).toBeGreaterThan(0);
  await page.screenshot({
    path: "../../../../../../../../output/file-layout-20261008/pptx-layout-browser.png",
  });
  expect((await renderOfficeLayout(bytes, "PPTX", 1)).body).toContain("The second authored slide");
});
test("removes executable markup and navigation while retaining document styling and local images", async () => {
  const container = document.createElement("div");
  container.innerHTML =
    '<style>@import "https://example.invalid/font";p{color:red;background:url(https://example.invalid/pixel)}</style><script>parent.__documentExecuted=true</script><p onclick="parent.__documentExecuted=true">Safe text</p><a href="https://example.invalid/link">Link</a><svg><set attributeName="href" to="https://example.invalid/secret"/></svg>';
  const safe = sanitizeLayout(container);
  expect(safe).not.toContain("example.invalid");
  expect(safe).not.toContain("onclick");
  expect(safe).not.toContain("<script");
  expect(safe).not.toContain("<set");
  await mount(safe, 816);
  expect((await commands.officeLayoutFrameState("layout-test")).text).toContain("Safe text");
});
test("CSS raw text cannot create a refresh, script or frame when sanitized output is serialized again", async () => {
  const container = document.createElement("div");
  const style = document.createElement("style");
  style.textContent =
    'p{font-family:"</style><meta http-equiv=refresh content=0;url=https://example.invalid/leak><script>parent.__executed=true</script><style>"}';
  container.append(style, document.createElement("p"));
  container.lastElementChild!.textContent = "Still safe";
  const body = sanitizeLayout(container);
  expect(body).not.toContain("</style><meta");
  await mount(body, 816);
  const proof = await commands.officeLayoutFrameState("layout-test");
  expect(proof.text).toContain("Still safe");
  expect(proof.network).toEqual([]);
  expect(proof.parentAccess).toBe(false);
});
test("renders ODT authored styles, page geometry and picture through the common guarded frame", async () => {
  const files = odfFiles({
    content: content(
      '<text:p text:style-name="P">Styled OpenDocument</text:p><text:p><draw:frame svg:width="2cm" svg:height="2cm"><draw:image xlink:href="Pictures/photo.png"/></draw:frame></text:p>',
      '<style:style style:name="P" style:family="paragraph"><style:text-properties fo:font-size="24pt" fo:font-weight="bold" fo:color="#174A7A"/></style:style>',
    ),
    styles: styles({
      automatic: pageLayout("paper"),
      master: '<style:master-page style:name="Standard" style:page-layout-name="paper"/>',
    }),
    extra: { "Pictures/photo.png": PNG_1X1 },
  });
  const layout = await renderOfficeLayout(zipSync(Object.fromEntries(files)), "ODT", 0);
  await mount(layout.body, layout.width);
  await expect
    .poll(() => commands.officeLayoutFrameState("layout-test"))
    .toMatchObject({ images: 1, imageWidth: 1 });
  expect((await commands.officeLayoutFrameState("layout-test")).text).toContain(
    "Styled OpenDocument",
  );
  await page.screenshot({
    path: "../../../../../../../../output/file-layout-20261008/odt-layout-browser.png",
  });
});
test("runs the exact native local runtime under its hash CSP without giving the document parent access", async () => {
  const frame = document.createElement("iframe");
  frame.dataset.testid = "native-layout-test";
  frame.sandbox.value = "allow-scripts";
  frame.srcdoc = nativeLayoutDocument(
    richDocxFixture(await swatch()),
    "DOCX",
    0,
    null,
    "test-native",
  );
  frame.style.cssText = "width:900px;height:850px;border:0";
  document.body.append(frame);
  frames.push(frame);
  await expect
    .poll(() => commands.officeLayoutFrameState("native-layout-test"), { timeout: 20000 })
    .toMatchObject({ nativeReady: true, imageWidth: 64, parentAccess: false, network: [] });
});

test("RTF renders authored page, font size, color and complete embedded picture through the opaque frame", async () => {
  const picture = await swatch();
  const hex = [...picture].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const source = `{\\rtf1\\ansi{\\fonttbl{\\f0\\fswiss Arial;}}{\\colortbl;\\red0\\green51\\blue204;}\\paperw12240\\paperh15840\\f0\\fs48\\cf1 Styled document with image\\par{\\pict\\pngblip\\picwgoal960\\pichgoal720 ${hex}}\\par Body text}`;
  const layout = await renderOfficeLayout(new TextEncoder().encode(source), "RTF", 0);
  await mount(layout.body, layout.width);
  await expect
    .poll(() => commands.officeLayoutFrameState("layout-test"))
    .toMatchObject({
      pages: 1,
      imageWidth: 64,
      headingColor: "rgb(0, 51, 204)",
      headingSize: "32px",
      parentAccess: false,
      network: [],
    });
  await page.screenshot({
    path: "../../../../../../../../output/file-layout-20261008/rtf-layout-browser.png",
  });
});
