import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";
import { readSpreadsheet } from "./model";
import { SPREADSHEET_MAX_BYTES } from "./formats";
import { patchSheet } from "./edit-sheet";
import type { CellEdit } from "./edit-cell";
import {
  children,
  fail,
  localName,
  one,
  prefix,
  replaceXml,
  SpreadsheetEditError,
  updateAttributes,
  xmlNodes,
  type XmlNode,
} from "./workbook-xml";
export { cellFromInput, type CellEdit } from "./edit-cell";
export { SpreadsheetEditError } from "./workbook-xml";

function memberPath(rel: XmlNode): string {
  const target = rel.attributes.Target;
  if (
    !target ||
    target.includes("..") ||
    target.includes("\\") ||
    rel.attributes.TargetMode === "External"
  )
    fail();
  return target.startsWith("/") ? target.slice(1) : `xl/${target}`;
}
function groupEdits(book: XmlNode, rels: XmlNode, edits: CellEdit[]): Map<string, CellEdit[]> {
  const sheets = children(one(book.children, "sheets"), "sheet"),
    byPath = new Map<string, CellEdit[]>();
  for (const edit of edits) {
    const sheet = sheets.find((node) => node.attributes.name === edit.sheet) ?? fail();
    const rel =
      rels.children.find((node) => node.attributes.Id === sheet.attributes["r:id"]) ?? fail();
    if (!rel.attributes.Type.endsWith("/worksheet")) fail();
    const path = memberPath(rel),
      group = byPath.get(path) ?? [];
    group.push(edit);
    byPath.set(path, group);
  }
  return byPath;
}
function recalculateOnOpen(xml: string, book: XmlNode): string {
  const calc = book.children.find((node) => localName(node.name) === "calcPr");
  if (calc)
    return replaceXml(xml, [
      updateAttributes(xml, calc, { calcMode: "auto", fullCalcOnLoad: "1", forceFullCalc: "1" }),
    ]);
  const afterCalc = book.children.find((node) =>
    [
      "oleSize",
      "customWorkbookViews",
      "pivotCaches",
      "smartTagPr",
      "smartTagTypes",
      "webPublishing",
      "fileRecoveryPr",
      "webPublishObjects",
      "extLst",
    ].includes(localName(node.name) ?? ""),
  );
  const point = afterCalc?.start ?? book.closeStart;
  return replaceXml(xml, [
    {
      start: point,
      end: point,
      text: `<${prefix(book)}calcPr calcMode="auto" fullCalcOnLoad="1" forceFullCalc="1"/>`,
    },
  ]);
}
function removeCalculationChain(
  archive: Record<string, Uint8Array>,
  relXml: string,
  rels: XmlNode,
) {
  const chains = rels.children.filter((node) => node.attributes.Type?.endsWith("/calcChain"));
  for (const rel of chains) delete archive[memberPath(rel)];
  archive["xl/_rels/workbook.xml.rels"] = strToU8(
    replaceXml(
      relXml,
      chains.map((node) => ({ start: node.start, end: node.end, text: "" })),
    ),
  );
  const xml = strFromU8(archive["[Content_Types].xml"] ?? fail()),
    types = one(xmlNodes(xml), "Types");
  archive["[Content_Types].xml"] = strToU8(
    replaceXml(
      xml,
      types.children
        .filter((node) => node.attributes.ContentType?.endsWith(".calcChain+xml"))
        .map((node) => ({ start: node.start, end: node.end, text: "" })),
    ),
  );
}

/** Edit original OOXML members instead of re-exporting a lossy preview workbook. */
export function editWorkbook(bytes: Uint8Array, filename: string, edits: CellEdit[]): Uint8Array {
  if (!/\.xlsx$/i.test(filename)) fail();
  if (!edits.length) return bytes;
  readSpreadsheet(bytes, filename); // Existing expansion/member limits precede inflation.
  try {
    const archive = unzipSync(bytes);
    if (Object.keys(archive).some((path) => path.startsWith("_xmlsignatures/"))) fail();
    const xml = strFromU8(archive["xl/workbook.xml"] ?? fail()),
      book = one(xmlNodes(xml), "workbook");
    const relXml = strFromU8(archive["xl/_rels/workbook.xml.rels"] ?? fail()),
      rels = one(xmlNodes(relXml), "Relationships");
    const byPath = groupEdits(book, rels, edits);
    // Clear stale results on every worksheet, including content outside preview bounds.
    for (const rel of rels.children.filter((node) =>
      node.attributes.Type?.endsWith("/worksheet"),
    )) {
      const path = memberPath(rel);
      archive[path] = strToU8(
        patchSheet(strFromU8(archive[path] ?? fail()), byPath.get(path) ?? []),
      );
    }
    archive["xl/workbook.xml"] = strToU8(recalculateOnOpen(xml, book));
    removeCalculationChain(archive, relXml, rels);
    const result = zipSync(archive, { level: 6 });
    if (result.byteLength > SPREADSHEET_MAX_BYTES) fail("SPREADSHEET_TOO_LARGE");
    readSpreadsheet(result, filename);
    return result;
  } catch (error) {
    if (error instanceof SpreadsheetEditError) throw error;
    fail();
  }
}
