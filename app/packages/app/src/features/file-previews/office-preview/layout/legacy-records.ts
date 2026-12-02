import {
  legacyBound,
  legacyInvalid,
  legacyRange,
  legacyView,
  type LegacyBudget,
} from "./legacy-container";
import { OfficeReadError } from "../model";
export interface LegacyRecord {
  type: number;
  instance: number;
  version: number;
  offset: number;
  body: Uint8Array;
  children: LegacyRecord[];
}
/** MS-PPT 2.3.1 / MS-ODRAW 2.2.1: bounded typed records, never printable-byte scanning. */
export function legacyRecord(
  bytes: Uint8Array,
  offset: number,
  budget: LegacyBudget,
  depth = 0,
): LegacyRecord {
  budget.record();
  legacyBound(depth, 100);
  const header = legacyView(legacyRange(bytes, offset, 8));
  const flags = header.getUint16(0, true),
    length = header.getUint32(4, true);
  const body = legacyRange(bytes, offset + 8, length);
  const record = {
    type: header.getUint16(2, true),
    instance: flags >>> 4,
    version: flags & 15,
    offset,
    body,
    children: [] as LegacyRecord[],
  };
  if (record.type === 0x2f14) throw new OfficeReadError("OFFICE_ENCRYPTED");
  if (record.version === 15) record.children = legacyRecords(body, budget, depth + 1);
  return record;
}
export function legacyRecords(bytes: Uint8Array, budget: LegacyBudget, depth = 0): LegacyRecord[] {
  const records: LegacyRecord[] = [];
  for (let offset = 0; offset < bytes.length; ) {
    const record = legacyRecord(bytes, offset, budget, depth);
    records.push(record);
    offset += record.body.length + 8;
  }
  return records;
}
export function descendants(records: readonly LegacyRecord[], type: number): LegacyRecord[] {
  const found: LegacyRecord[] = [];
  for (const record of records) {
    if (record.type === type) found.push(record);
    for (const child of descendants(record.children, type)) found.push(child);
  }
  return found;
}
/** MS-PPT ClientAnchorData / SmallRectStruct / RectStruct: TOP,LEFT,RIGHT,BOTTOM. */
export function pptAnchor(bytes: Uint8Array) {
  if (bytes.length !== 8 && bytes.length !== 16) legacyInvalid();
  const view = legacyView(bytes),
    stride = bytes.length / 4;
  const read = (index: number) =>
    stride === 2 ? view.getInt16(index * 2, true) : view.getInt32(index * 4, true);
  const top = read(0),
    left = read(1),
    right = read(2),
    bottom = read(3);
  if (right < left || bottom < top) legacyInvalid();
  for (const n of [left, top, right, bottom]) legacyBound(Math.abs(n), 6_000_000);
  return { x: left / 6, y: top / 6, width: (right - left) / 6, height: (bottom - top) / 6 };
}
