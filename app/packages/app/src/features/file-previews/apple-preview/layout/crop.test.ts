import { expect, test } from "vitest";
import { PagesDocument, ImageModel } from "cupertino-files";
import { AppleDrawing } from "./draw";
import { appleImagePlacement } from "./styles";
import { renderAppleLayout } from "./render";

const picture = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
    "base64",
  ),
);
function cropped() {
  const document = PagesDocument.blank();
  document.body.setText("Before\nAfter\n");
  const inserted = document.insertInlineImage(7, picture, {
    fileName: "crop.png",
    width: 100,
    height: 100,
  });
  const image = new ImageModel(document.store, document.object(inserted.imageId)!);
  image.setGeometry({ x: 100, y: 60, width: 100, height: 100 });
  image.setCrop({ x: 25, y: 0, width: 50, height: 50 });
  return { document, image };
}
test("actual nonzero rectangular crop uses visible placement and clipping with full-image offset inside", async () => {
  const { document, image } = cropped();
  const drawing = new AppleDrawing(document);
  await drawing.loadImages();
  const html = drawing.render(image);
  expect(html).toContain("position:absolute;left:166.66666666666666px;top:80px");
  expect(html).toContain(
    "width:66.66666666666667px;height:66.66666666666667px;box-sizing:border-box;overflow:hidden",
  );
  expect(html).toContain(
    "left:-33.333333333333336px;top:0px;width:133.33333333333334px;height:133.33333333333334px",
  );
  expect(drawing.partial).toBe(0);
});
test("inline crop uses its flow origin, not absolute parent coordinates, without exposing the original extent", async () => {
  const { document, image } = cropped();
  const drawing = new AppleDrawing(document);
  await drawing.loadImages();
  const html = drawing.render(image, true);
  expect(html).toContain("position:relative;display:inline-block;vertical-align:middle");
  expect(html).not.toContain("left:166.66666666666666px");
  expect(html).toContain("width:66.66666666666667px;height:66.66666666666667px");
  expect(html).toContain("left:-33.333333333333336px");
  const result = await renderAppleLayout(document.save(), "cropped.pages");
  expect(result.pages[0].body).toContain("width:66.66666666666667px;height:66.66666666666667px");
});
test("cropped rotations are truthfully counted unsupported rather than presented as reproduced crops", async () => {
  const { document, image } = cropped();
  image.setGeometry({ angle: Math.PI / 4 });
  const drawing = new AppleDrawing(document);
  await drawing.loadImages();
  const html = drawing.render(image);
  expect(drawing.partial).toBe(1);
  expect(html).toContain("width:133.33333333333334px;height:133.33333333333334px");
  expect(html).not.toContain("left:-33.333333333333336px");
});
test("invalid crop geometry denies before it is emitted into a surface", () => {
  const geometry = { x: 0, y: 0, width: 100, height: 100, angle: 0, flags: 0 };
  const crop = {
    full: { x: 0, y: 0, width: 100, height: 100 },
    visible: { x: 25, y: 0, width: 50, height: 50 },
    window: { x: 25, y: 0, width: 50, height: 50 },
    isRectangular: true,
  };
  expect(appleImagePlacement(geometry, crop).frame).toEqual(crop.visible);
  expect(() =>
    appleImagePlacement(geometry, {
      ...crop,
      visible: { ...crop.visible, width: Number.POSITIVE_INFINITY },
    }),
  ).toThrowError(expect.objectContaining({ code: "APPLE_TOO_LARGE" }));
  expect(() =>
    appleImagePlacement(geometry, { ...crop, window: { ...crop.window, x: 80 } }),
  ).toThrowError(expect.objectContaining({ code: "APPLE_LOAD_FAILED" }));
});
