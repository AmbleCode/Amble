import { expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { PagesDocument, KeynoteDocument } from "cupertino-files";
import { zipSync, strToU8 } from "fflate";
import { renderAppleLayout } from "./render";
import { openAppleLayout } from "./read";
import { AppleDrawing } from "./draw";

const picture = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
    "base64",
  ),
);
test("renders Pages saved page geometry, fonts, colored text and an anchored complete image", async () => {
  const doc = PagesDocument.blank();
  doc.body.setText("Rich document\nA second paragraph\n");
  doc.setPageSetup({ pageWidth: 612, pageHeight: 792, leftMargin: 54 });
  doc.applyCharacterFormatting(0, 13, {
    bold: true,
    fontSize: 28,
    fontColor: { r: 0, g: 0.2, b: 0.8 },
  });
  doc.insertInlineImage(14, picture, { fileName: "picture.png", width: 64, height: 48 });
  const bytes = doc.save(),
    before = bytes.slice();
  const layout = await renderAppleLayout(bytes, "rich.pages");
  expect(bytes).toEqual(before);
  expect(layout.pages[0]).toMatchObject({ width: 816, height: 1056 });
  expect(layout.pages[0].body).toContain("Rich document");
  expect(layout.pages[0].body).toContain("font-weight:bold");
  expect(layout.pages[0].body).toContain("rgba(0,51,204,1)");
  expect(layout.pages[0].body).toContain("data:image/png;base64,");
  expect(layout.pages[0].body).toContain("width:85.33333333333333px");
});
test("keeps Keynote authored slide order and actual text box geometry", async () => {
  const bytes = readFileSync(
    new URL("../../../../../../../../examples/file-readers/presentation.key", import.meta.url),
  );
  const doc = KeynoteDocument.load(bytes);
  const layout = await renderAppleLayout(bytes, "presentation.key");
  expect(layout.pages).toHaveLength(doc.slides().length);
  expect(layout.pages[0].body).toContain(doc.slides()[0].title!);
  expect(layout.pages[0].body).toContain("left:73.33333333333333px");
  expect(layout.pages[0].width).toBeCloseTo((1024 * 4) / 3);
  expect(layout.pages[0].body).not.toMatch(/<script|<iframe|https:\/\//);
});
test("denies invalid packages, legacy XML pretending to be modern and cancelled rendering", async () => {
  expect(() => openAppleLayout(new Uint8Array([1, 2]), "bad.pages")).toThrow();
  expect(() =>
    openAppleLayout(zipSync({ "index.xml": strToU8("<document/>") }), "old.pages"),
  ).toThrowError(expect.objectContaining({ code: "APPLE_UNSUPPORTED" }));
  const controller = new AbortController();
  controller.abort();
  await expect(
    renderAppleLayout(PagesDocument.blank().save(), "notes.pages", controller.signal),
  ).rejects.toMatchObject({ name: "AbortError" });
});
test("refuses excessive authored page geometry before building any live surface", async () => {
  const doc = PagesDocument.blank();
  doc.setPageSetup({ pageWidth: 20000, pageHeight: 792 });
  await expect(renderAppleLayout(doc.save(), "oversized.pages")).rejects.toMatchObject({
    code: "APPLE_TOO_LARGE",
  });
});
test("Apple charges SVG viewport area and nested raster bytes to one aggregate before returning image output", async () => {
  const doc = PagesDocument.blank();
  doc.body.setText("Pictures\n");
  const vector = strToU8(
    '<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="4000"><rect width="4000" height="4000" fill="blue"/></svg>',
  );
  for (let i = 0; i < 3; i++)
    doc.insertInlineImage(0, vector, { fileName: `vector-${i}.svg`, width: 64, height: 64 });
  await expect(new AppleDrawing(doc).loadImages()).rejects.toMatchObject({
    code: "APPLE_TOO_LARGE",
  });
  const mixed = PagesDocument.blank();
  mixed.body.setText("Mixed\n");
  const nested = strToU8(
    `<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="4000"><image href="data:image/png;base64,${Buffer.from(picture).toString("base64")}"/></svg>`,
  );
  mixed.insertInlineImage(0, vector, { fileName: "a.svg", width: 64, height: 64 });
  mixed.insertInlineImage(0, nested, { fileName: "b.svg", width: 64, height: 64 });
  await expect(new AppleDrawing(mixed).loadImages()).rejects.toMatchObject({
    code: "APPLE_TOO_LARGE",
  });
});
