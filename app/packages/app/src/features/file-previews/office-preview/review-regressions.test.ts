import { afterEach, describe, expect, it, vi } from "vitest";
import { CFB } from "xlsx";
import { strToU8 } from "fflate";
import { readOfficeDocument } from "./read";
import { OFFICE_LIMITS } from "./model";
import { legacyPptFixture, oleFixture, packageFixture } from "./fixtures";

afterEach(() => vi.restoreAllMocks());
function oleDirectory(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer),
    size = 2 ** view.getUint16(30, true);
  const fat = (id: number) => {
    const fatId = view.getUint32(76 + Math.floor(id / (size / 4)) * 4, true);
    return (fatId + 1) * size + (id % (size / 4)) * 4;
  };
  const entries = new Map<string, number>();
  const unused: number[] = [];
  for (let id = view.getInt32(48, true); id >= 0; id = view.getInt32(fat(id), true)) {
    for (let offset = (id + 1) * size; offset < (id + 2) * size; offset += 128) {
      if (!view.getUint8(offset + 66)) {
        unused.push(offset);
        continue;
      }
      const codes = Array.from(
        { length: Math.max(0, view.getUint16(offset + 64, true) / 2 - 1) },
        (_, i) => view.getUint16(offset + i * 2, true),
      );
      entries.set(String.fromCharCode(...codes), offset);
    }
  }
  return { view, size, entries, unused, fat };
}
async function deniedBeforeCfb(bytes: Uint8Array, code = "OFFICE_INVALID") {
  const read = vi.spyOn(CFB, "read");
  await expect(readOfficeDocument(bytes, "attack.doc")).rejects.toMatchObject({
    code,
  });
  expect(read).not.toHaveBeenCalled();
}
const binaryOle = () => oleFixture({ Alpha: new Uint8Array(65536), Beta: new Uint8Array(4096) });
const wordPackage = (body: string) =>
  packageFixture({
    "word/document.xml": `<w:document><w:body>${body}</w:body></w:document>`,
  });
const p = (text: string) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;
function presentation(slides: string[], duplicate: "id" | "target" | null = null) {
  return packageFixture({
    "ppt/presentation.xml": `<p:presentation>${slides.map((_, i) => `<p:sldId r:id="r${duplicate === "id" ? 0 : i}"/>`).join("")}</p:presentation>`,
    "ppt/_rels/presentation.xml.rels": `<Relationships>${slides.map((_, i) => `<Relationship Id="r${i}" Target="slides/slide${duplicate === "target" ? 0 : i}.xml"/>`).join("")}</Relationships>`,
    ...Object.fromEntries(
      slides.map((text, i) => [`ppt/slides/slide${i}.xml`, `<p:sld>${text}</p:sld>`]),
    ),
  });
}
describe("independent review resource denials", () => {
  it("rejects overlong ordinary stream chains before CFB allocation", async () => {
    const bytes = binaryOle(),
      { view, entries } = oleDirectory(bytes);
    view.setUint32(entries.get("Alpha")! + 120, 4096, true);
    await deniedBeforeCfb(bytes);
  });
  it.each([false, true])(
    "rejects duplicate/suffix ordinary ownership, suffix=%s",
    async (suffix) => {
      const bytes = binaryOle(),
        { view, entries, fat } = oleDirectory(bytes);
      let start = view.getInt32(entries.get("Alpha")! + 116, true);
      if (suffix) for (let i = 0; i < 120; i++) start = view.getInt32(fat(start), true);
      view.setInt32(entries.get("Beta")! + 116, start, true);
      await deniedBeforeCfb(bytes);
    },
  );
  it("rejects a type-0 allocation entry instead of letting CFB process it", async () => {
    const bytes = oleFixture({ Alpha: new Uint8Array(4096) }),
      { view, entries, unused } = oleDirectory(bytes);
    expect(unused.length).toBeGreaterThan(0);
    view.setInt32(unused[0] + 116, view.getInt32(entries.get("Alpha")! + 116, true), true);
    view.setUint32(unused[0] + 120, 4096, true);
    await deniedBeforeCfb(bytes);
  });
  it("rejects shared mini-sectors and metadata/root overlap", async () => {
    const bytes = oleFixture({
        Alpha: new Uint8Array(64),
        Beta: new Uint8Array(64),
      }),
      { view, entries } = oleDirectory(bytes);
    view.setInt32(
      entries.get("Beta")! + 116,
      view.getInt32(entries.get("Alpha")! + 116, true),
      true,
    );
    await deniedBeforeCfb(bytes);
    vi.restoreAllMocks();
    const rootOverlap = oleFixture({ Alpha: new Uint8Array(64) }),
      dir = oleDirectory(rootOverlap);
    const root = [...dir.entries.values()][0];
    dir.view.setInt32(root + 116, dir.view.getInt32(48, true), true);
    await deniedBeforeCfb(rootOverlap);
  });
  it("bounds CFB's real buffer traversal for an exact but descending data chain", async () => {
    const bytes = oleFixture({ Alpha: new Uint8Array(1024 * 1024) }),
      { view, entries, fat } = oleDirectory(bytes);
    const entry = entries.get("Alpha")!,
      ids: number[] = [];
    for (let at = view.getInt32(entry + 116, true); at >= 0; at = view.getInt32(fat(at), true))
      ids.push(at);
    for (let i = 0; i < ids.length; i++) view.setInt32(fat(ids[i]), i ? ids[i - 1] : -2, true);
    view.setInt32(entry + 116, ids[ids.length - 1], true);
    expect(bytes.length).toBeLessThan(OFFICE_LIMITS.compressedBytes);
    await deniedBeforeCfb(bytes, "OFFICE_LIMIT");
  });
  it("denies a large-attribute/trailing-whitespace tag before unbounded work", async () => {
    const attributes = Array.from({ length: 5000 }, (_, i) => ` a${i}="x"`).join("");
    const source = `<w:document${attributes}${" ".repeat(6 * 1024 * 1024)}/>`;
    expect(strToU8(source).length).toBeLessThan(OFFICE_LIMITS.memberBytes);
    await expect(
      readOfficeDocument(packageFixture({ "word/document.xml": source }), "attrs.docx"),
    ).rejects.toMatchObject({ code: "OFFICE_LIMIT" });
  });
  it("denies attribute count above the cap even in a small tag", async () => {
    const source = `<w:document${Array.from({ length: OFFICE_LIMITS.attributesPerTag + 1 }, (_, i) => ` a${i}="x"`).join("")}/>`;
    await expect(
      readOfficeDocument(packageFixture({ "word/document.xml": source }), "attrs.docx"),
    ).rejects.toMatchObject({ code: "OFFICE_LIMIT" });
  });
  it.each(["id", "target"] as const)(
    "denies repeated PPTX %s references instead of repeating output",
    async (duplicate) => {
      const slide = "<p:sp><a:p><a:r><a:t>Once</a:t></a:r></a:p></p:sp>";
      await expect(
        readOfficeDocument(presentation([slide, slide], duplicate), "repeat.pptx"),
      ).rejects.toMatchObject({ code: "OFFICE_INVALID" });
    },
  );
  it("applies XML/text budgets across unique slides", async () => {
    const slide = `<p:sp><a:p><a:r><a:t>${"x".repeat(500001)}</a:t></a:r></a:p></p:sp>`;
    await expect(
      readOfficeDocument(presentation([slide, slide, "<unclosed>"]), "unique.pptx"),
    ).rejects.toMatchObject({ code: "OFFICE_LIMIT" });
  });
  it.each(["blocks", "cells", "nodes"])(
    "denies aggregate %s before parsing later slides",
    async (kind) => {
      let slide = "<p:sp>" + "<a:r/>".repeat(50000) + "</p:sp>";
      if (kind === "blocks")
        slide = `<p:sp>${"<a:p><a:r><a:t>X</a:t></a:r></a:p>".repeat(6000)}</p:sp>`;
      else if (kind === "cells") slide = `<a:tbl><a:tr>${"<a:tc/>".repeat(10001)}</a:tr></a:tbl>`;
      await expect(
        readOfficeDocument(presentation([slide, slide, "<unclosed>"]), "pressure.pptx"),
      ).rejects.toMatchObject({ code: "OFFICE_LIMIT" });
    },
  );
  it("bounds generated ODF spacing across pages while producing output", async () => {
    const body = `<text:p>X${'<text:s text:c="100"/>'.repeat(5001)}Y</text:p>`;
    await expect(
      readOfficeDocument(
        packageFixture({
          "content.xml": `<office:document><draw:page>${body}</draw:page><draw:page>${body}</draw:page></office:document>`,
        }),
        "spacing.odp",
      ),
    ).rejects.toMatchObject({ code: "OFFICE_LIMIT" });
  });
});
describe("independent review content fidelity", () => {
  it("decodes PPT TextBytesAtom as low UTF-16 bytes instead of CP1252", async () => {
    const bytes = legacyPptFixture(new Uint8Array([0x80, 0x91, 0x9f]));
    expect((await readOfficeDocument(bytes, "narrow.ppt")).pages[0].blocks).toEqual([
      { kind: "paragraph", text: String.fromCharCode(0x80, 0x91, 0x9f) },
    ]);
  });
  it("uses Word filtering in cells, nested tables and deleted paragraphs", async () => {
    const hidden =
      "<w:del><w:r><w:delText>Removed</w:delText></w:r></w:del><w:r><w:instrText>INCLUDETEXT private-target</w:instrText><w:t>Saved result</w:t></w:r><w:drawing><w:t>Drawing hidden</w:t></w:drawing><w:object><w:t>Object hidden</w:t></w:object>";
    const bytes = wordPackage(
      `<w:del>${p("Deleted paragraph")}</w:del><w:tbl><w:tr><w:tc><w:p>${hidden}</w:p><w:tbl><w:tr><w:tc><w:p>${hidden}</w:p></w:tc></w:tr></w:tbl></w:tc></w:tr></w:tbl>`,
    );
    expect((await readOfficeDocument(bytes, "cells.docx")).pages[0].blocks).toEqual([
      { kind: "table", rows: [["Saved result\nSaved result"]] },
    ]);
  });
  it.each([
    ["{\\rtf1\\uc1{\\*\\unknown\\u945}X}", "X"],
    ["{\\rtf1\\uc1\\u945{\\*\\unknown hidden}X}", "αX"],
    ["{\\rtf1\\uc1\\u945\\tab X}", "αX"],
    ["{\\rtf1\\uc2\\u945\\'61\\'62X}", "αX"],
  ])("scopes skipped RTF fallback for %s", async (source, text) => {
    expect((await readOfficeDocument(strToU8(source), "unicode.rtf")).pages[0].blocks).toEqual([
      { kind: "paragraph", text },
    ]);
  });
  it("preserves PPTX run breaks and cell paragraph boundaries", async () => {
    const paragraph = "<a:p><a:r><a:t>First</a:t></a:r><a:br/><a:r><a:t>Second</a:t></a:r></a:p>";
    const bytes = presentation([
      `<p:sp>${paragraph}</p:sp><a:tbl><a:tr><a:tc>${paragraph}<a:p><a:r><a:t>Third</a:t></a:r></a:p></a:tc></a:tr></a:tbl>`,
    ]);
    expect((await readOfficeDocument(bytes, "breaks.pptx")).pages[0].blocks).toEqual([
      { kind: "paragraph", text: "First\nSecond" },
      { kind: "table", rows: [["First\nSecond\nThird"]] },
    ]);
  });
  it.each(["&notDeclared;", "&#0;", "&#xD800;", "&#x110000;", "bad\x00", "<!-- bad--comment -->"])(
    "denies malformed XML characters/references/comments %s",
    async (text) => {
      await expect(
        readOfficeDocument(wordPackage(p(text)), "malformed.docx"),
      ).rejects.toMatchObject({ code: "OFFICE_INVALID" });
    },
  );
  it("accepts literal references in CDATA and valid supplementary Unicode", async () => {
    expect(
      (
        await readOfficeDocument(
          wordPackage(p("<![CDATA[&notDeclared;]]> &#x1F642;")),
          "valid.docx",
        )
      ).pages[0].blocks,
    ).toEqual([{ kind: "paragraph", text: "&notDeclared; 🙂" }]);
  });
});
