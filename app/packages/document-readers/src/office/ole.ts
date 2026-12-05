import {
  OFFICE_LIMITS as limits,
  OfficeReadError,
  type OfficeBlock,
  type OfficeDocument,
} from "./model.js";
import { decodeSingleByte, decodeUtf16, decodeNarrowUnicode } from "./text-codecs.js";

const invalid = (): never => {
  throw new OfficeReadError("OFFICE_INVALID");
};
const bound = (n: number, max: number) => {
  if (n > max) throw new OfficeReadError("OFFICE_LIMIT");
};
function dataView(bytes: Uint8Array) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

import { validateOle } from "./ole-container.js";
function bodyCharacter(char: string) {
  const code = char.charCodeAt(0);
  return code > 31 || (code >= 9 && code <= 13);
}
function textBlocks(content: string): OfficeBlock[] {
  // Word fields: exclude instructions, retain only stored results, including nested fields.
  const fields: boolean[] = [];
  let visible = "",
    hidden = 0;
  for (const char of content) {
    if (char === "\x13") {
      fields.push(false);
      hidden++;
      bound(fields.length, limits.depth);
    } else if (char === "\x14") {
      if (fields.length && !fields[fields.length - 1]) {
        fields[fields.length - 1] = true;
        hidden--;
      }
    } else if (char === "\x15") {
      if (fields.length && !fields.pop()) hidden--;
    } else if (!hidden && bodyCharacter(char)) visible += char;
  }
  const result: OfficeBlock[] = visible
    .split(/[\r\n\v\f]+/)
    .map((text) => text.trim())
    .filter(Boolean)
    .map((text) => ({ kind: "paragraph", text }));
  bound(result.length, limits.blocks);
  return result;
}
function docPieces(word: Uint8Array, table: Uint8Array) {
  if (word.length < 160) invalid();
  const w = dataView(word),
    t = dataView(table);
  if (w.getUint16(0, true) !== 0xa5ec || w.getUint16(2, true) < 0xc1)
    throw new OfficeReadError("OFFICE_UNSUPPORTED");
  let at = 32;
  at += 2 + w.getUint16(at, true) * 2;
  const lwCount = w.getUint16(at, true);
  at += 2;
  if (lwCount < 4 || at + lwCount * 4 + 2 > word.length) invalid();
  const mainLength = w.getUint32(at + 12, true);
  bound(mainLength, limits.text);
  at += lwCount * 4;
  const fcCount = w.getUint16(at, true);
  at += 2;
  if (fcCount < 34 || at + fcCount * 8 > word.length) invalid();
  let cursor = w.getUint32(at + 33 * 8, true);
  const end = cursor + w.getUint32(at + 33 * 8 + 4, true);
  if (end > table.length || cursor >= end) invalid();
  while (table[cursor] === 1) {
    if (cursor + 3 > end) invalid();
    cursor += 3 + t.getUint16(cursor + 1, true);
  }
  if (cursor + 5 > end || table[cursor] !== 2) invalid();
  const length = t.getUint32(cursor + 1, true);
  cursor += 5;
  if (length < 4 || (length - 4) % 12 || cursor + length !== end) invalid();
  const pieces = (length - 4) / 12;
  bound(pieces, limits.blocks);
  if (t.getUint32(cursor, true) !== 0) invalid();
  return { t, cursor, pieces, mainLength };
}
function readDoc(word: Uint8Array, table: Uint8Array): OfficeBlock[] {
  const { t, cursor, pieces, mainLength } = docPieces(word, table);
  let text = "";
  for (let i = 0; i < pieces; i++) {
    const start = t.getUint32(cursor + i * 4, true),
      stop = t.getUint32(cursor + (i + 1) * 4, true);
    if (stop < start) invalid();
    const count = Math.max(0, Math.min(stop, mainLength) - start);
    const fc = t.getUint32(cursor + (pieces + 1) * 4 + i * 8 + 2, true);
    const compressed = !!(fc & 0x40000000),
      offset = (fc & 0x3fffffff) / (compressed ? 2 : 1);
    if (!Number.isInteger(offset) || offset + (stop - start) * (compressed ? 1 : 2) > word.length)
      invalid();
    const piece = word.subarray(offset, offset + count * (compressed ? 1 : 2));
    text += compressed ? decodeSingleByte(piece, true) : decodeUtf16(piece);
  }
  if (text.length !== mainLength) invalid();
  return textBlocks(text);
}

function readPpt(bytes: Uint8Array): OfficeDocument["pages"] {
  const view = dataView(bytes);
  let records = 0,
    characters = 0,
    blockCount = 0;
  const pages: OfficeDocument["pages"] = [],
    listed: OfficeDocument["pages"] = [];
  function appendText(
    type: number,
    body: number,
    stop: number,
    page?: OfficeDocument["pages"][number],
  ) {
    if (type === 0x0fa0 && (stop - body) % 2) invalid();
    const data = bytes.subarray(body, stop),
      text = type === 0x0fa0 ? decodeUtf16(data) : decodeNarrowUnicode(data);
    bound((characters += text.length), limits.text);
    if (!page) return;
    const blocks = textBlocks(text);
    bound((blockCount += blocks.length), limits.blocks);
    page.blocks.push(...blocks);
  }
  function walk(
    start: number,
    end: number,
    depth: number,
    page?: OfficeDocument["pages"][number],
    list = false,
  ) {
    bound(depth, limits.depth);
    for (let at = start; at < end; ) {
      if (at + 8 > end) invalid();
      bound(++records, limits.nodes);
      const flags = view.getUint16(at, true),
        type = view.getUint16(at + 2, true),
        length = view.getUint32(at + 4, true);
      const body = at + 8,
        stop = body + length;
      if (stop > end) invalid();
      if (type === 0x2f14) throw new OfficeReadError("OFFICE_ENCRYPTED");
      if (type === 0x03f3 && list) {
        page = { title: `Text section ${listed.length + 1}`, blocks: [] };
        listed.push(page);
        bound(listed.length, limits.slides);
      }
      if ((flags & 15) === 15 && ![0x03f0, 0x03f8, 0x0408].includes(type)) {
        if (type === 0x03e8) listed.length = 0;
        let active = page;
        if (type === 0x03ee) {
          active = { title: `Text section ${pages.length + 1}`, blocks: [] };
          pages.push(active);
          bound(pages.length, limits.slides);
        }
        if (type !== 0x0ff0 || flags >>> 4 === 0)
          walk(body, stop, depth + 1, active, type === 0x0ff0 || list);
      } else if (type === 0x0fa0 || type === 0x0fa8) {
        appendText(type, body, stop, page);
      }
      at = stop;
    }
  }
  walk(0, bytes.length, 0);
  const result = listed.some((page) => page.blocks.length) ? listed : pages;
  if (!result.length || !result.some((page) => page.blocks.length))
    throw new OfficeReadError("OFFICE_UNSUPPORTED");
  bound(
    result.reduce((n, page) => n + page.blocks.length, 0),
    limits.blocks,
  );
  return result;
}

export async function readLegacyOffice(
  bytes: Uint8Array,
  format: "doc" | "ppt",
): Promise<OfficeDocument> {
  validateOle(bytes);
  const { CFB } = await import("xlsx");
  const container = CFB.read(bytes, { type: "array" });
  const entry = (name: string): Uint8Array => {
    const found = CFB.find(container, name);
    if (!found?.content) invalid();
    return Uint8Array.from(found.content);
  };
  if (CFB.find(container, "EncryptedPackage") || CFB.find(container, "EncryptionInfo"))
    throw new OfficeReadError("OFFICE_ENCRYPTED");
  if (format === "ppt" && CFB.find(container, "Current User")) {
    const currentUser = entry("Current User");
    if (currentUser.length >= 16 && dataView(currentUser).getUint32(12, true) === 0xf3d1c4df)
      throw new OfficeReadError("OFFICE_ENCRYPTED");
  }
  if (format === "doc") {
    const word = entry("WordDocument");
    if (word.length < 12) invalid();
    const flags = dataView(word).getUint16(10, true);
    if (flags & 0x8100) throw new OfficeReadError("OFFICE_ENCRYPTED");
    return {
      format: "DOC",
      pages: [
        {
          title: "Document text",
          blocks: readDoc(word, entry(flags & 0x200 ? "1Table" : "0Table")),
        },
      ],
      presentation: false,
      limitations:
        "Legacy Word text preview. Main document paragraphs and saved field results only; formatting, tables, headers, notes and images are omitted. Links and macros are inactive.",
    };
  }
  return {
    format: "PPT",
    pages: readPpt(entry("PowerPoint Document")),
    presentation: true,
    limitations:
      "Legacy PowerPoint text sections in saved record order. Current slide order and saved revisions may differ. Formatting, notes, tables, images and animations are omitted. Links and macros are inactive.",
  };
}
