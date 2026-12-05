import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { readOfficeDocument } from "./read";
import { OFFICE_LIMITS } from "./model";
import { docxFixture, legacyDocFixture, legacyPptFixture, oleFixture } from "./fixtures";
function zip(files: Record<string, string>) {
  return zipSync(
    Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])),
  );
}
const docx = (body: string) =>
  zip({
    "word/document.xml": `<w:document xmlns:w="word"><w:body>${body}</w:body></w:document>`,
  });
const odf = (body: string) =>
  zip({
    "content.xml": `<office:document xmlns:office="office" xmlns:text="text" xmlns:table="table" xmlns:draw="draw"><office:body>${body}</office:body></office:document>`,
  });
const paragraph = (text: string) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;

describe("inert structured Office readers", () => {
  it("omits tracked-deleted table rows including nested rows, retaining current values", async () => {
    const cell = (text: string) => `<w:tc><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:tc>`;
    const deleted = `<w:tr><w:trPr><w:del/></w:trPr>${cell("Deleted row")}</w:tr>`;
    const nested = `<w:tbl>${deleted}<w:tr>${cell("Nested current")}</w:tr></w:tbl>`;
    const wrapped = `<w:del><w:tr>${cell("Wrapped deleted row")}</w:tr></w:del>`;
    const bytes = docx(
      `<w:tbl>${deleted}${wrapped}<w:tr><w:tc><w:p><w:r><w:t>Current row</w:t></w:r></w:p>${nested}</w:tc></w:tr></w:tbl>`,
    );
    expect((await readOfficeDocument(bytes, "current.docx")).pages[0].blocks).toEqual([
      { kind: "table", rows: [["Current row\nNested current"]] },
    ]);
  });
  it("decodes the exact compact browser DOCX fixture, including its table and heading", async () => {
    const result = await readOfficeDocument(docxFixture(), "plan.docx");
    expect(result.pages[0].blocks).toEqual([
      { kind: "heading", text: "Quarterly project plan", level: 1 },
      {
        kind: "paragraph",
        text: "Readable content on every device. Links stay inactive.",
      },
      { kind: "list-item", text: "Review the upcoming milestones" },
      {
        kind: "table",
        rows: [
          ["Milestone", "Owner"],
          ["First usable delivery", "Design team"],
        ],
      },
    ]);
  });
  it("reads real DOC piece-table ordering and mixed compressed/Unicode pieces", async () => {
    const result = await readOfficeDocument(legacyDocFixture(), "legacy.doc");
    expect(result.pages[0].blocks).toEqual([
      { kind: "paragraph", text: "First paragraph" },
      { kind: "paragraph", text: "Unicode α and Ω" },
    ]);
    expect(result.limitations).toContain("Legacy Word text preview");
  });
  it("reads typed PPT text records and groups SlidePersistAtom text sections", async () => {
    const result = await readOfficeDocument(legacyPptFixture(), "legacy.ppt");
    expect(result.pages.map((p) => p.blocks)).toEqual([
      [
        { kind: "paragraph", text: "First slide" },
        { kind: "paragraph", text: "Body" },
      ],
      [{ kind: "paragraph", text: "Second slide Ω" }],
    ]);
    expect(result.limitations).toContain("saved revisions may differ");
  });
  it("rejects encrypted and forged OLE inputs before extracting text", async () => {
    await expect(readOfficeDocument(legacyDocFixture(true), "locked.doc")).rejects.toMatchObject({
      code: "OFFICE_ENCRYPTED",
    });
    const bytes = legacyDocFixture(),
      view = new DataView(bytes.buffer);
    view.setUint32(72, 100000, true);
    await expect(readOfficeDocument(bytes, "bad.doc")).rejects.toMatchObject({
      code: "OFFICE_LIMIT",
    });
    await expect(
      readOfficeDocument(
        oleFixture({ "PowerPoint Document": new Uint8Array([1, 2, 3]) }),
        "bad.ppt",
      ),
    ).rejects.toMatchObject({ code: "OFFICE_INVALID" });
  });
  it("reads DOCX headings, lists, paragraphs and tables without field instructions/deletions", async () => {
    const bytes = docx(
      `<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Project plan</w:t></w:r></w:p><w:p><w:pPr><w:numPr/></w:pPr><w:r><w:t>First task</w:t></w:r></w:p>${paragraph("Visible &amp; safe")}<w:p><w:del><w:r><w:t>Deleted</w:t></w:r></w:del><w:r><w:instrText>dangerous field</w:instrText><w:t>Saved result</w:t></w:r></w:p><w:tbl><w:tr><w:tc>${paragraph("Name")}</w:tc><w:tc>${paragraph("Value")}</w:tc></w:tr></w:tbl>`,
    );
    expect((await readOfficeDocument(bytes, "plan.docx")).pages[0].blocks).toEqual([
      { kind: "heading", level: 2, text: "Project plan" },
      { kind: "list-item", text: "First task" },
      { kind: "paragraph", text: "Visible & safe" },
      { kind: "paragraph", text: "Saved result" },
      { kind: "table", rows: [["Name", "Value"]] },
    ]);
  });
  it("reads ODT semantic content with inline whitespace and lists", async () => {
    const bytes = odf(
      `<office:text><text:h text:outline-level="1">Overview</text:h><text:p>Hello<text:s text:c="2"/>world<text:line-break/>again</text:p><text:list><text:list-item><text:p>Item</text:p></text:list-item></text:list><table:table><table:table-row><table:table-cell><text:p>Cell</text:p></table:table-cell></table:table-row></table:table></office:text>`,
    );
    expect((await readOfficeDocument(bytes, "report.odt")).pages[0].blocks).toEqual([
      { kind: "heading", text: "Overview", level: 1 },
      { kind: "paragraph", text: "Hello  world\nagain" },
      { kind: "list-item", text: "Item" },
      { kind: "table", rows: [["Cell"]] },
    ]);
  });
  it("uses PPTX presentation relationship order and retains headings and tables", async () => {
    const slide = (text: string) =>
      `<p:sld xmlns:p="p" xmlns:a="a"><p:sp><p:nvSpPr><p:ph type="title"/></p:nvSpPr><p:txBody><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp><a:tbl><a:tr><a:tc><a:p><a:r><a:t>Cell</a:t></a:r></a:p></a:tc></a:tr></a:tbl></p:sld>`;
    const bytes = zip({
      "ppt/presentation.xml":
        '<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst><p:sldId r:id="second"/><p:sldId r:id="first"/></p:sldIdLst></p:presentation>',
      "ppt/_rels/presentation.xml.rels":
        '<Relationships><Relationship Id="first" Target="slides/slide1.xml"/><Relationship Id="second" Target="slides/slide2.xml"/></Relationships>',
      "ppt/slides/slide1.xml": slide("First"),
      "ppt/slides/slide2.xml": slide("Second"),
    });
    const result = await readOfficeDocument(bytes, "talk.pptx");
    expect(result.presentation).toBe(true);
    expect(result.pages.map((p) => p.blocks[0])).toEqual([
      { kind: "heading", text: "Second" },
      { kind: "heading", text: "First" },
    ]);
    expect(result.pages[0].blocks[1]).toEqual({
      kind: "table",
      rows: [["Cell"]],
    });
  });
  it("reads ODP named slides in order", async () => {
    const bytes = odf(
      '<office:presentation><draw:page draw:name="Opening"><text:h>Hello</text:h></draw:page><draw:page draw:name="Next"><text:p>World</text:p></draw:page></office:presentation>',
    );
    const result = await readOfficeDocument(bytes, "talk.odp");
    expect(result.pages.map((p) => p.title)).toEqual(["Opening", "Next"]);
    expect(result.pages[1].blocks[0]).toEqual({
      kind: "paragraph",
      text: "World",
    });
  });
  it("reads RTF escaped characters, Unicode, hex, bullets and skips objects/instructions", async () => {
    const source =
      "{\\rtf1\\ansi{\\fonttbl hidden}Hello \\u945? \\'e9\\par\\bullet Task{\\object unsafe}{\\*\\unknown ignored}{\\field{\\*\\fldinst INCLUDEPICTURE secret}{\\fldrslt visible}}\\par Escaped \\{brace\\}}";
    expect((await readOfficeDocument(strToU8(source), "note.rtf")).pages[0].blocks).toEqual([
      { kind: "paragraph", text: "Hello α é" },
      { kind: "list-item", text: "Taskvisible" },
      { kind: "paragraph", text: "Escaped {brace}" },
    ]);
  });
  it.each([
    "<!DOCTYPE w:document [<!ENTITY x SYSTEM 'https://example.com'>]><w:document/>",
    "<w:document><w:body>",
    "<w:document><w:body></w:document>",
  ])("rejects unsafe/malformed XML %s", async (source) => {
    await expect(
      readOfficeDocument(zip({ "word/document.xml": source }), "bad.docx"),
    ).rejects.toMatchObject({ code: "OFFICE_INVALID" });
  });
  it("rejects unsafe archive member paths even when not selected", async () => {
    await expect(
      readOfficeDocument(
        zip({ "../../bad": "x", "word/document.xml": "<w:document/>" }),
        "bad.docx",
      ),
    ).rejects.toMatchObject({ code: "OFFICE_INVALID" });
  });
  it("rejects CRC tampering", async () => {
    const bytes = docx(paragraph("safe"));
    const view = new DataView(bytes.buffer);
    for (let i = 0; i < bytes.length - 46; i++)
      if (view.getUint32(i, true) === 0x02014b50) {
        view.setUint32(i + 16, 0, true);
        break;
      }
    await expect(readOfficeDocument(bytes, "bad.docx")).rejects.toMatchObject({
      code: "OFFICE_INVALID",
    });
  });
  it("rejects encrypted ZIP and ODF encryption manifests", async () => {
    const bytes = docx(paragraph("safe"));
    const view = new DataView(bytes.buffer);
    for (let i = 0; i < bytes.length - 46; i++)
      if (view.getUint32(i, true) === 0x02014b50) {
        view.setUint16(i + 8, 1, true);
        break;
      }
    await expect(readOfficeDocument(bytes, "locked.docx")).rejects.toMatchObject({
      code: "OFFICE_ENCRYPTED",
    });
    await expect(
      readOfficeDocument(
        zip({
          "META-INF/manifest.xml":
            "<manifest:manifest><manifest:encryption-data/></manifest:manifest>",
          "content.xml": "<office:document/>",
        }),
        "locked.odt",
      ),
    ).rejects.toMatchObject({ code: "OFFICE_ENCRYPTED" });
  });
  it("rejects input/member/node/depth limits and unsupported files honestly", async () => {
    await expect(
      readOfficeDocument(new Uint8Array(OFFICE_LIMITS.compressedBytes + 1), "big.docx"),
    ).rejects.toMatchObject({ code: "OFFICE_LIMIT" });
    await expect(
      readOfficeDocument(docx("<x>".repeat(102) + "</x>".repeat(102)), "deep.docx"),
    ).rejects.toMatchObject({ code: "OFFICE_LIMIT" });
    await expect(readOfficeDocument(new Uint8Array([1, 2, 3]), "old.doc")).rejects.toMatchObject({
      code: "OFFICE_INVALID",
    });
    await expect(readOfficeDocument(strToU8("{\\rtf1 {open}"), "bad.rtf")).rejects.toMatchObject({
      code: "OFFICE_INVALID",
    });
  });
  it("does not follow external slide relationships", async () => {
    await expect(
      readOfficeDocument(
        zip({
          "ppt/presentation.xml": '<p:presentation><p:sldId r:id="x"/></p:presentation>',
          "ppt/_rels/presentation.xml.rels":
            '<Relationships><Relationship Id="x" Target="https://example.com/x" TargetMode="External"/></Relationships>',
        }),
        "remote.pptx",
      ),
    ).rejects.toMatchObject({ code: "OFFICE_INVALID" });
  });
  it("rejects expanded member, XML node/text and slide-count pressure", async () => {
    await expect(
      readOfficeDocument(
        zip({ "word/document.xml": "x".repeat(OFFICE_LIMITS.memberBytes + 1) }),
        "bomb.docx",
      ),
    ).rejects.toMatchObject({ code: "OFFICE_LIMIT" });
    await expect(
      readOfficeDocument(docx("<x/>".repeat(OFFICE_LIMITS.nodes + 1)), "nodes.docx"),
    ).rejects.toMatchObject({ code: "OFFICE_LIMIT" });
    await expect(
      readOfficeDocument(docx(paragraph("x".repeat(OFFICE_LIMITS.text + 1))), "text.docx"),
    ).rejects.toMatchObject({ code: "OFFICE_LIMIT" });
    await expect(
      readOfficeDocument(
        odf(
          `<office:presentation>${"<draw:page/>".repeat(OFFICE_LIMITS.slides + 1)}</office:presentation>`,
        ),
        "many.odp",
      ),
    ).rejects.toMatchObject({ code: "OFFICE_LIMIT" });
  });
  it.each([
    "<w:document x=unquoted/>",
    '<w:document x="1" x="2"/>',
    "<w:document></unknown></w:document>",
  ])("rejects malformed XML attributes and unknown closes %s", async (source) => {
    await expect(
      readOfficeDocument(zip({ "word/document.xml": source }), "bad.docx"),
    ).rejects.toMatchObject({ code: "OFFICE_INVALID" });
  });
  it("rejects RTF trailing content and unsupported legacy code pages", async () => {
    await expect(
      readOfficeDocument(strToU8("{\\rtf1 safe}trailing"), "bad.rtf"),
    ).rejects.toMatchObject({ code: "OFFICE_INVALID" });
    await expect(
      readOfficeDocument(strToU8("{\\rtf1\\ansicpg932 text}"), "other.rtf"),
    ).rejects.toMatchObject({ code: "OFFICE_UNSUPPORTED" });
  });
});
