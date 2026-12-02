import { utils } from "xlsx";
import { SPREADSHEET_MAX_COLUMNS, SPREADSHEET_MAX_ROWS } from "./model";
import { cellXml, type CellEdit } from "./edit-cell";
import {
  children,
  fail,
  isSelfClosing,
  localName,
  one,
  prefix,
  replaceXml,
  tag,
  updateAttributes,
  xmlNodes,
  type Replacement,
  type XmlNode,
} from "./workbook-xml";

function inRange(address: string, reference: string) {
  const p = utils.decode_cell(address),
    range = utils.decode_range(reference);
  return p.r >= range.s.r && p.r <= range.e.r && p.c >= range.s.c && p.c <= range.e.c;
}
function validateEdits(root: XmlNode, rows: XmlNode[], edits: CellEdit[]) {
  if (
    edits.length &&
    children(root, "sheetProtection").some(
      (node) => !["0", "false"].includes(node.attributes.sheet),
    )
  )
    fail("SPREADSHEET_PROTECTED");
  const merges = root.children.find((node) => localName(node.name) === "mergeCells");
  const blocked = rows.flatMap((row) =>
    children(row, "c").flatMap((cell) =>
      children(cell, "f")
        .filter((formula) => ["array", "shared", "dataTable"].includes(formula.attributes.t))
        .map((formula) => formula.attributes.ref ?? cell.attributes.r),
    ),
  );
  for (const edit of edits) {
    if (!/^[A-Z]+[1-9]\d*$/.test(edit.address)) fail("SPREADSHEET_CELL_INVALID");
    const p = utils.decode_cell(edit.address);
    if (p.r >= SPREADSHEET_MAX_ROWS || p.c >= SPREADSHEET_MAX_COLUMNS)
      fail("SPREADSHEET_CELL_INVALID");
    if (blocked.some((reference) => inRange(edit.address, reference))) fail();
    for (const merge of merges?.children ?? []) {
      if (
        inRange(edit.address, merge.attributes.ref) &&
        utils.encode_cell(utils.decode_range(merge.attributes.ref).s) !== edit.address
      )
        fail("SPREADSHEET_MERGED_CELL");
    }
  }
}
function clearFormulaCaches(rows: XmlNode[], changed: Set<string>) {
  const changes: Replacement[] = [];
  for (const row of rows)
    for (const cell of children(row, "c")) {
      if (!changed.has(cell.attributes.r) && children(cell, "f").length)
        for (const value of children(cell, "v"))
          changes.push({ start: value.start, end: value.end, text: "" });
    }
  return changes;
}
function insertCells(row: XmlNode, edits: CellEdit[], namespace: string): Replacement[] {
  return edits.map((edit) => {
    const column = utils.decode_cell(edit.address).c;
    const after = children(row, "c").find(
      (node) => utils.decode_cell(node.attributes.r).c > column,
    );
    const point = after?.start ?? row.closeStart;
    return { start: point, end: point, text: cellXml(edit, undefined, namespace) };
  });
}
function insertRow(
  xml: string,
  data: XmlNode,
  rows: XmlNode[],
  r: number,
  edits: CellEdit[],
  namespace: string,
): Replacement[] {
  const row = rows.find((node) => Number(node.attributes.r) === r + 1);
  edits.sort((a, b) => utils.decode_cell(a.address).c - utils.decode_cell(b.address).c);
  if (row && !isSelfClosing(xml, row)) return insertCells(row, edits, namespace);
  const opening = row ? tag(row) : `<${namespace}row r="${r + 1}">`;
  const text = `${opening}${edits.map((edit) => cellXml(edit, undefined, namespace)).join("")}</${namespace}row>`;
  if (row) return [{ start: row.start, end: row.end, text }];
  const after = rows.find((node) => Number(node.attributes.r) > r + 1);
  const point = after?.start ?? data.closeStart;
  return [{ start: point, end: point, text }];
}
function cellReplacements(
  xml: string,
  data: XmlNode,
  rows: XmlNode[],
  edits: CellEdit[],
  namespace: string,
): Replacement[] {
  const changes: Replacement[] = [],
    insertions = new Map<number, CellEdit[]>();
  for (const edit of edits) {
    const r = utils.decode_cell(edit.address).r;
    const row = rows.find((node) => Number(node.attributes.r) === r + 1);
    const cell = row && children(row, "c").find((node) => node.attributes.r === edit.address);
    if (cell)
      changes.push({ start: cell.start, end: cell.end, text: cellXml(edit, cell, namespace) });
    else {
      const group = insertions.get(r) ?? [];
      group.push(edit);
      insertions.set(r, group);
    }
  }
  for (const [r, group] of [...insertions].sort(([a], [b]) => a - b))
    changes.push(...insertRow(xml, data, rows, r, group, namespace));
  return changes;
}
function dimensionChange(xml: string, root: XmlNode, edits: CellEdit[]): Replacement[] {
  const dimension = root.children.find((node) => localName(node.name) === "dimension");
  if (!dimension || !edits.length) return [];
  const range = utils.decode_range(dimension.attributes.ref ?? "A1");
  for (const edit of edits) {
    const p = utils.decode_cell(edit.address);
    range.s.r = Math.min(range.s.r, p.r);
    range.s.c = Math.min(range.s.c, p.c);
    range.e.r = Math.max(range.e.r, p.r);
    range.e.c = Math.max(range.e.c, p.c);
  }
  return [updateAttributes(xml, dimension, { ref: utils.encode_range(range) })];
}
export function patchSheet(xml: string, edits: CellEdit[]): string {
  const root = one(xmlNodes(xml), "worksheet"),
    data = one(root.children, "sheetData"),
    rows = children(data, "row");
  validateEdits(root, rows, edits);
  const changes = [
    ...clearFormulaCaches(rows, new Set(edits.map((edit) => edit.address))),
    ...cellReplacements(xml, data, rows, edits, prefix(root)),
    ...dimensionChange(xml, root, edits),
  ];
  if (edits.length && isSelfClosing(xml, data)) {
    const body = changes
      .filter((change) => change.start === data.closeStart)
      .map((change) => change.text)
      .join("");
    return replaceXml(xml, [
      { start: data.start, end: data.end, text: `${tag(data)}${body}</${data.name}>` },
      ...changes.filter((change) => change.start !== data.closeStart),
    ]);
  }
  return replaceXml(xml, changes);
}
