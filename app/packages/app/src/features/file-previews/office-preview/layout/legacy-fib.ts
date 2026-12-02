import { OfficeReadError, OFFICE_LIMITS } from "../model";
import { decodeSingleByte, decodeUtf16 } from "../text-codecs";
import {
  legacyBound,
  legacyFont,
  legacyInvalid,
  legacyRange,
  legacyUnicode,
  legacyView,
  type LegacyBudget,
} from "./legacy-container";
import { readSprms, type LegacyProperties } from "./legacy-sprm";
export interface WordPiece {
  start: number;
  end: number;
  fc: number;
  stride: number;
  text: string;
}
export interface WordFormatting {
  start: number;
  end: number;
  properties: LegacyProperties;
  style?: number;
}
function fkpProperties(
  page: Uint8Array,
  at: number,
  headerEnd: number,
  paragraph: boolean,
  budget: LegacyBudget,
) {
  let data: Uint8Array = new Uint8Array(),
    style;
  if (at) {
    if (at < headerEnd || at >= 511) legacyInvalid();
    let length = page[at++];
    if (paragraph) length = length ? length * 2 - 1 : page[at++] * 2;
    if (!length || at + length > 511) legacyInvalid();
    data = legacyRange(page, at, length);
    if (paragraph) {
      style = legacyView(legacyRange(data, 0, 2)).getUint16(0, true);
      data = data.subarray(2);
    }
  }
  return { properties: readSprms(data, budget), style };
}
export function wordFib(word: Uint8Array) {
  const view = legacyView(legacyRange(word, 0, 160));
  if (view.getUint16(0, true) !== 0xa5ec || view.getUint16(2, true) < 0xc1)
    throw new OfficeReadError("OFFICE_UNSUPPORTED");
  const flags = view.getUint16(10, true);
  if (flags & 0x8100) throw new OfficeReadError("OFFICE_ENCRYPTED");
  let offset = 32;
  offset += 2 + view.getUint16(offset, true) * 2;
  const count = legacyView(legacyRange(word, offset, 2)).getUint16(0, true);
  const longs = legacyView(legacyRange(word, offset + 2, count * 4));
  if (count < 4) legacyInvalid();
  const length = longs.getUint32(12, true);
  legacyBound(length, OFFICE_LIMITS.text);
  offset += 2 + count * 4;
  const entries = legacyView(legacyRange(word, offset, 2)).getUint16(0, true);
  if (entries < 34) legacyInvalid();
  const pairs = legacyView(legacyRange(word, offset + 2, entries * 8));
  return {
    flags,
    length,
    pair(index: number, table: Uint8Array) {
      if (index >= entries) legacyInvalid();
      const size = pairs.getUint32(index * 8 + 4, true);
      return size ? legacyRange(table, pairs.getUint32(index * 8, true), size) : new Uint8Array();
    },
  };
}
export function wordPieces(
  word: Uint8Array,
  clx: Uint8Array,
  mainLength: number,
  budget: LegacyBudget,
): WordPiece[] {
  const view = legacyView(clx);
  let offset = 0;
  while (clx[offset] === 1) {
    budget.record();
    offset += 3 + legacyView(legacyRange(clx, offset + 1, 2)).getUint16(0, true);
    if (offset > clx.length) legacyInvalid();
    budget.unsupported("piece-property-modifiers");
  }
  if (legacyRange(clx, offset, 1)[0] !== 2) legacyInvalid();
  const length = legacyView(legacyRange(clx, offset + 1, 4)).getUint32(0, true);
  offset += 5;
  legacyRange(clx, offset, length);
  if (offset + length !== clx.length || length < 4 || (length - 4) % 12) legacyInvalid();
  const count = (length - 4) / 12;
  legacyBound(count, OFFICE_LIMITS.blocks);
  const result: WordPiece[] = [];
  let expected = 0;
  for (let index = 0; index < count; index++) {
    budget.record();
    const start = view.getUint32(offset + index * 4, true),
      end = view.getUint32(offset + (index + 1) * 4, true);
    if (start !== expected || end <= start) legacyInvalid();
    expected = end;
    const descriptor = offset + (count + 1) * 4 + index * 8;
    const raw = view.getUint32(descriptor + 2, true),
      compressed = !!(raw & 0x40000000);
    if (raw & 0x80000000) legacyInvalid();
    const stride = compressed ? 1 : 2,
      fc = (raw & 0x3fffffff) / (compressed ? 2 : 1);
    const data = legacyRange(word, fc, (end - start) * stride);
    const used = Math.max(0, Math.min(end, mainLength) - start);
    const text = compressed
      ? decodeSingleByte(data.subarray(0, used), true)
      : decodeUtf16(data.subarray(0, used * 2));
    if (view.getUint16(descriptor + 6, true)) budget.unsupported("piece-property-modifiers");
    if (used) result.push({ start, end: start + used, fc, stride, text });
  }
  if (expected < mainLength) legacyInvalid();
  budget.characters(mainLength);
  return result;
}
/** MS-DOC 2.9.33/174: 512-byte FKP pages referenced by PlcBte; PAPX BxPap is 13 bytes. */
export function wordFormatting(
  word: Uint8Array,
  plc: Uint8Array,
  paragraph: boolean,
  budget: LegacyBudget,
): WordFormatting[] {
  if (!plc.length) return [];
  if (plc.length < 12 || (plc.length - 4) % 8) legacyInvalid();
  const count = (plc.length - 4) / 8,
    view = legacyView(plc),
    result: WordFormatting[] = [];
  legacyBound(count, 10000);
  const seen = new Set<number>();
  for (let index = 0; index < count; index++) {
    const first = view.getUint32(index * 4, true),
      last = view.getUint32((index + 1) * 4, true);
    if (last <= first) legacyInvalid();
    const pageNumber = view.getUint32((count + 1) * 4 + index * 4, true) & 0x3fffff;
    if (seen.has(pageNumber)) legacyInvalid();
    seen.add(pageNumber);
    const page = legacyRange(word, pageNumber * 512, 512),
      table = legacyView(page),
      runs = page[511],
      stride = paragraph ? 13 : 1;
    if (!runs || runs > (paragraph ? 29 : 101)) legacyInvalid();
    const headerEnd = 4 * (runs + 1) + runs * stride;
    for (let run = 0; run < runs; run++) {
      budget.record();
      const start = table.getUint32(run * 4, true),
        end = table.getUint32((run + 1) * 4, true);
      if (end <= start || start < first || end > last) legacyInvalid();
      const at = page[4 * (runs + 1) + run * stride] * 2;
      result.push({ start, end, ...fkpProperties(page, at, headerEnd, paragraph, budget) });
    }
  }
  result.sort((a, b) => a.start - b.start);
  for (let index = 1; index < result.length; index++)
    if (result[index].start < result[index - 1].end) legacyInvalid();
  return result;
}
export function wordFonts(data: Uint8Array, budget: LegacyBudget): string[] {
  if (!data.length) return [];
  const view = legacyView(legacyRange(data, 0, 4)),
    count = view.getUint16(0, true);
  if (view.getUint16(2, true) !== 0) legacyInvalid();
  legacyBound(count, 1024);
  const fonts: string[] = [];
  let offset = 4;
  for (let index = 0; index < count; index++) {
    budget.record();
    const length = legacyRange(data, offset++, 1)[0];
    const ffn = legacyRange(data, offset, length);
    if (length < 41 || (length - 39) % 2) legacyInvalid();
    const decoded = legacyUnicode(decodeUtf16(ffn.subarray(39)));
    if (!decoded.includes("\0")) legacyInvalid();
    const name = decoded.split("\0")[0];
    fonts.push(legacyFont(name));
    offset += length;
  }
  if (offset !== data.length) legacyInvalid();
  return fonts;
}
/** FibRgFcLcb97 pair 6 / PlcfSed / Sed / Sepx; CP array followed by 12-byte SEDs. */
export function wordSections(
  word: Uint8Array,
  plc: Uint8Array,
  mainLength: number,
  budget: LegacyBudget,
) {
  if (!plc.length) return [{ start: 0, end: mainLength, properties: {} as LegacyProperties }];
  if (plc.length < 20 || (plc.length - 4) % 16) legacyInvalid();
  const count = (plc.length - 4) / 16,
    view = legacyView(plc);
  legacyBound(count, 200);
  const result: WordFormatting[] = [];
  for (let index = 0; index < count; index++) {
    budget.record();
    const start = view.getUint32(index * 4, true),
      end = view.getUint32((index + 1) * 4, true);
    if (end <= start || (index === 0 && start !== 0) || end > mainLength) legacyInvalid();
    const offset = view.getInt32((count + 1) * 4 + index * 12 + 2, true);
    let properties: LegacyProperties = {};
    if (offset !== -1) {
      const length = legacyView(legacyRange(word, offset, 2)).getUint16(0, true);
      properties = readSprms(legacyRange(word, offset + 2, length), budget);
    }
    result.push({ start, end, properties });
  }
  return result;
}
