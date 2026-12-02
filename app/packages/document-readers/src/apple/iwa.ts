import { APPLE_MAX_TEXT, ApplePreviewError } from "./errors.js";
import { fields, take, uint, uintByte } from "./iwa-wire.js";
import type { Cursor } from "./iwa-wire.js";
import { snappy } from "./snappy.js";
interface IwaState {
  text: string[];
  characters: number;
  records: number;
  tables: number;
  cells: number;
  wireFields: number;
}
function validatePayload(bytes: Uint8Array, state: IwaState) {
  const cursor = { bytes, offset: 0 };
  while (cursor.offset < bytes.length) {
    if (++state.wireFields > 1_000_000) throw new ApplePreviewError("APPLE_TOO_LARGE");
    const key = uint(cursor),
      wire = key % 8;
    if (!Math.floor(key / 8) || Math.floor(key / 8) > 0x1fffffff)
      throw new ApplePreviewError("APPLE_LOAD_FAILED");
    if (wire === 0) {
      let done = false;
      for (let i = 0; i < 10; i++)
        if (!(uintByte(cursor) & 128)) {
          done = true;
          break;
        }
      if (!done) throw new ApplePreviewError("APPLE_LOAD_FAILED");
    } else if (wire === 2) take(cursor, uint(cursor));
    else if (wire === 1 || wire === 5) take(cursor, wire === 1 ? 8 : 4);
    else throw new ApplePreviewError("APPLE_LOAD_FAILED");
  }
}
function decompressIwa(bytes: Uint8Array, budget: { expanded: number }) {
  const input = { bytes, offset: 0 },
    chunks: Uint8Array[] = [];
  let size = 0;
  while (input.offset < bytes.length) {
    if (uintByte(input) !== 0) throw new ApplePreviewError("APPLE_UNSUPPORTED");
    const length = uintByte(input) + uintByte(input) * 256 + uintByte(input) * 65536;
    const chunk = snappy(take(input, length), budget);
    size += chunk.length;
    chunks.push(chunk);
  }
  const stream = new Uint8Array(size);
  let position = 0;
  for (const chunk of chunks) {
    stream.set(chunk, position);
    position += chunk.length;
  }
  return stream;
}
function validateTable(message: Uint8Array, state: IwaState) {
  const table = fields(message),
    rows = table.get(6)?.[0],
    columns = table.get(7)?.[0];
  if (typeof rows !== "number" || typeof columns !== "number")
    throw new ApplePreviewError("APPLE_LOAD_FAILED");
  state.tables++;
  state.cells += rows * columns;
  if (rows > 10000 || columns > 200 || state.tables > 100 || state.cells > 2_000_000)
    throw new ApplePreviewError("APPLE_TOO_LARGE");
}
function collectText(message: Uint8Array, state: IwaState) {
  for (const value of fields(message).get(3) ?? []) {
    if (!(value instanceof Uint8Array)) throw new ApplePreviewError("APPLE_LOAD_FAILED");
    const string = new TextDecoder("utf-8", { fatal: true }).decode(value);
    state.characters += string.length;
    if (state.characters > APPLE_MAX_TEXT || state.text.length >= 10000)
      throw new ApplePreviewError("APPLE_TOO_LARGE");
    if (string.trim()) state.text.push(string);
  }
}
function readMessage(
  info: number | Uint8Array,
  cursor: Cursor,
  state: IwaState,
  spreadsheet: boolean,
  layout: boolean,
) {
  if (!(info instanceof Uint8Array)) throw new ApplePreviewError("APPLE_LOAD_FAILED");
  const metadata = fields(info),
    type = metadata.get(1)?.[0],
    length = metadata.get(3)?.[0];
  if (typeof length !== "number" || typeof type !== "number")
    throw new ApplePreviewError("APPLE_LOAD_FAILED");
  const message = take(cursor, length);
  if (layout) validatePayload(message, state);
  if (spreadsheet && type === 6001) validateTable(message, state);
  if (type === 2001 || type === 2005) collectText(message, state);
}
function readRecords(stream: Uint8Array, state: IwaState, spreadsheet: boolean, layout: boolean) {
  const cursor = { bytes: stream, offset: 0 };
  while (cursor.offset < stream.length) {
    if (++state.records > 100000) throw new ApplePreviewError("APPLE_TOO_LARGE");
    const header = fields(take(cursor, uint(cursor)));
    for (const info of header.get(2) ?? []) readMessage(info, cursor, state, spreadsheet, layout);
  }
}
export function iwaText(
  entries: Map<string, Uint8Array>,
  budget = { expanded: 0 },
  spreadsheet = false,
  layout = false,
): string[] {
  const state: IwaState = {
    text: [],
    characters: 0,
    records: 0,
    tables: 0,
    cells: 0,
    wireFields: 0,
  };
  for (const [name, bytes] of entries) {
    if (/^Index\/.*\.iwa$/i.test(name))
      readRecords(decompressIwa(bytes, budget), state, spreadsheet, layout);
  }
  return state.text;
}
