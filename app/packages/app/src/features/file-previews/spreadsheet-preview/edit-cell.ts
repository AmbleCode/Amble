import type { CellObject } from "xlsx";
import { escapeXml, fail, localName, tag, type XmlNode } from "./workbook-xml";

export interface CellEdit {
  sheet: string;
  address: string;
  input: string;
}
export function cellFromInput(input: string): CellObject {
  const invalid = Array.from(input).some((character) => {
    const code = character.codePointAt(0)!;
    return (
      (code < 32 && ![9, 10, 13].includes(code)) ||
      (code >= 0xd800 && code <= 0xdfff) ||
      code === 0xfffe ||
      code === 0xffff
    );
  });
  if (input.length > 32767 || invalid) fail("SPREADSHEET_CELL_INVALID");
  if (input.startsWith("=")) {
    if (!input.slice(1).trim()) fail("SPREADSHEET_CELL_INVALID");
    return { t: "n", f: input.slice(1) };
  }
  if (input.startsWith("'")) return { t: "s", v: input.slice(1) };
  if (/^(true|false)$/i.test(input)) return { t: "b", v: input.toLowerCase() === "true" };
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(input) && Number.isFinite(Number(input)))
    return { t: "n", v: Number(input) };
  return { t: "s", v: input };
}
function inlineText(value: string) {
  return escapeXml(
    value
      .replace(/_x[\da-f]{4}_/gi, (match) => "_x005F_" + match.slice(1))
      .replace(/\r/g, "_x000D_"),
  );
}
function cellValueXml(cell: CellObject, namespace: string): string {
  if (cell.f) return `<${namespace}f>${escapeXml(cell.f)}</${namespace}f>`;
  if (cell.t === "s")
    return `<${namespace}is><${namespace}t xml:space="preserve">${inlineText(String(cell.v ?? ""))}</${namespace}t></${namespace}is>`;
  let value = String(cell.v);
  if (cell.t === "b") value = cell.v ? "1" : "0";
  return `<${namespace}v>${value}</${namespace}v>`;
}
export function cellXml(edit: CellEdit, original: XmlNode | undefined, namespace: string): string {
  const cell = cellFromInput(edit.input);
  let type = cell.t;
  if (cell.f) type = "n";
  const attributes = {
    ...original?.attributes,
    r: edit.address,
    t: cell.t === "s" ? "inlineStr" : type,
  };
  // Preserve unfamiliar cell extensions by refusing edits to those cells.
  if (original?.children.some((node) => !["f", "v", "is"].includes(localName(node.name) ?? "")))
    fail();
  return `${tag({ name: `${namespace}c`, attributes })}${cellValueXml(cell, namespace)}</${namespace}c>`;
}
