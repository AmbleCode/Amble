import { readSheetDrawings } from "./layout-media";
import {
  packageRelationships,
  checkLayoutCurrent,
  type LayoutPackage,
  type RenderNode,
} from "./layout-xml";
import type { SavedWorkbookLayout } from "./layout-types";
interface RecordData {
  type: number;
  body: Uint8Array;
}
/** MS-XLSB record headers: one/two-byte type, one/four-byte length; no printable-string scan. */
export function xlsbRecords(bytes: Uint8Array): RecordData[] {
  const records: RecordData[] = [];
  let position = 0;
  while (position < bytes.length) {
    if (records.length >= 100000) throw new Error("SPREADSHEET_LAYOUT_LIMIT");
    const first = bytes[position++];
    let type = first & 127;
    if (first & 128) {
      const second = bytes[position++];
      if (second === undefined || second & 128) throw new Error("SPREADSHEET_LAYOUT_INVALID");
      type |= second << 7;
    }
    let length = 0,
      complete = false;
    for (let index = 0; index < 4; index++) {
      const byte = bytes[position++];
      if (byte === undefined) throw new Error("SPREADSHEET_LAYOUT_INVALID");
      length += (byte & 127) * 2 ** (index * 7);
      if (!(byte & 128)) {
        complete = true;
        break;
      }
    }
    if (!complete || length > bytes.length - position)
      throw new Error("SPREADSHEET_LAYOUT_INVALID");
    records.push({ type, body: bytes.subarray(position, position + length) });
    position += length;
  }
  return records;
}
function wideString(bytes: Uint8Array, cursor: { position: number }, maximum: number) {
  if (cursor.position + 4 > bytes.length) throw new Error("SPREADSHEET_LAYOUT_INVALID");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    length = view.getUint32(cursor.position, true);
  cursor.position += 4;
  if (length === 0xffffffff) return "";
  if (length > maximum) throw new Error("SPREADSHEET_LAYOUT_LIMIT");
  if (length * 2 > bytes.length - cursor.position) throw new Error("SPREADSHEET_LAYOUT_INVALID");
  const value = new TextDecoder("utf-16le", { fatal: true }).decode(
    bytes.subarray(cursor.position, cursor.position + length * 2),
  );
  cursor.position += length * 2;
  return value;
}
export async function readXlsbDrawings(pkg: LayoutPackage, layout: SavedWorkbookLayout) {
  const bytes = pkg.files.get("xl/workbook.bin");
  if (!bytes) return;
  const relationships = await packageRelationships(pkg, "xl/workbook.bin"),
    names = new Set<string>();
  for (const record of xlsbRecords(bytes)) {
    checkLayoutCurrent(pkg);
    if (record.type !== 0x009c) continue; // BrtBundleSh
    const cursor = { position: 8 },
      id = wideString(record.body, cursor, 512),
      name = wideString(record.body, cursor, 31);
    if (cursor.position !== record.body.length || names.has(name))
      throw new Error("SPREADSHEET_LAYOUT_INVALID");
    names.add(name);
    const sheet = layout.sheets.get(name),
      relation = relationships.get(id);
    if (!sheet) continue;
    if (!relation?.target || relation.external) {
      sheet.notices.add("SPREADSHEET_EXTERNAL_MEDIA_BLOCKED");
      continue;
    }
    const source = pkg.files.get(relation.target);
    if (!source) {
      sheet.notices.add("SPREADSHEET_MEDIA_MISSING");
      continue;
    }
    const drawings: RenderNode[] = [];
    for (const item of xlsbRecords(source)) {
      checkLayoutCurrent(pkg);
      if (item.type !== 0x0226) continue; // BrtDrawing: RelID, not an XML worksheet.
      const at = { position: 0 },
        reference = wideString(item.body, at, 512);
      if (!reference || at.position !== item.body.length)
        throw new Error("SPREADSHEET_LAYOUT_INVALID");
      drawings.push({ name: "drawing", attributes: { "r:id": reference }, text: "", children: [] });
    }
    const tree: RenderNode = { name: "worksheet", attributes: {}, text: "", children: drawings };
    await readSheetDrawings(pkg, relation.target, tree, sheet);
    // BIFF cell formatting still comes from the admitted SheetJS model; drawing XML uses existing guards.
  }
}
