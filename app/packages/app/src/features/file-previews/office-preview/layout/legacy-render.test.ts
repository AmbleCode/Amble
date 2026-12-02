import { expect, test, vi } from "vitest";
import { CFB } from "xlsx";
import { renderLegacyOfficeLayout } from "./legacy-render";
import { LegacyBudget, legacyUnicode } from "./legacy-container";
import { richLegacyDoc, richLegacyPpt } from "./legacy-fixtures";
import { readFileSync } from "node:fs";
import { LegacyImages } from "./legacy-media";
import { legacyRecord } from "./legacy-records";
import { legacyAtom, LEGACY_PNG } from "./legacy-fixtures";

test("invalid OLE is denied before the CFB parser runs", async () => {
  const read = vi.spyOn(CFB, "read");
  try {
    await expect(renderLegacyOfficeLayout(new Uint8Array(512), "DOC", 0)).rejects.toMatchObject({
      code: "OFFICE_INVALID",
    });
    expect(read).not.toHaveBeenCalled();
  } finally {
    read.mockRestore();
  }
});
test("inactive or aborted sources never enter parsing or return layout", async () => {
  const controller = new AbortController();
  controller.abort();
  await expect(
    renderLegacyOfficeLayout(richLegacyDoc(), "DOC", 0, { signal: controller.signal }),
  ).rejects.toMatchObject({ name: "AbortError" });
  await expect(
    renderLegacyOfficeLayout(richLegacyPpt(), "PPT", 0, { isActive: () => false }),
  ).rejects.toMatchObject({ name: "AbortError" });
});
test("work/output/UTF limits fail before retention grows without a bound", () => {
  const budget = new LegacyBudget();
  expect(() => budget.step(2_000_001)).toThrow();
  expect(() => new LegacyBudget().append("x".repeat(24 * 1024 * 1024 + 1))).toThrow();
  expect(() => legacyUnicode("\udc00")).toThrow();
  expect(legacyUnicode("A😀Ω")).toBe("A😀Ω");
});
test("original typed text demos remain immutable and are not misrepresented as positioned PPT layout", async () => {
  const path = new URL(
    "../../../../../../../../examples/file-readers/legacy-slides.ppt",
    import.meta.url,
  );
  const bytes = new Uint8Array(readFileSync(path));
  await expect(renderLegacyOfficeLayout(bytes, "PPT", 0)).rejects.toMatchObject({
    code: "OFFICE_UNSUPPORTED",
  });
  const word = new Uint8Array(
    readFileSync(
      new URL("../../../../../../../../examples/file-readers/legacy-unicode.doc", import.meta.url),
    ),
  );
  expect((await renderLegacyOfficeLayout(word, "DOC", 0)).body).toContain("Legacy Unicode memo");
});
test("BLIP signatures cannot be mislabeled or sent beyond pixel limits", () => {
  const budget = new LegacyBudget(),
    images = new LegacyImages(budget);
  const png = LEGACY_PNG.slice();
  new DataView(png.buffer).setUint32(16, 12001);
  const payload = new Uint8Array(17 + png.length);
  payload[16] = 255;
  payload.set(png, 17);
  expect(() =>
    images.blip(legacyRecord(legacyAtom(0xf01e, payload, 0, 0x6e0), 0, budget)),
  ).toThrow();
  const fake = new Uint8Array(17 + 8);
  fake.set(new TextEncoder().encode("<svg/>"), 17);
  expect(() => images.blip(legacyRecord(legacyAtom(0xf01e, fake, 0, 0x6e0), 0, budget))).toThrow();
});
