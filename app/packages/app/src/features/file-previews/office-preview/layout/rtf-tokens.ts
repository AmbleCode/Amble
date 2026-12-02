import { OFFICE_LIMITS, OfficeReadError } from "../model";
import { decodeSingleByte } from "../text-codecs";

export type RtfToken =
  | { kind: "open" | "close" }
  | { kind: "text"; value: string }
  | { kind: "control"; word: string; value?: number }
  | { kind: "binary"; bytes: Uint8Array };
function escaped(text: string, cursor: { index: number }): RtfToken | undefined {
  const symbol = text[cursor.index++];
  if (symbol === "'") {
    const hex = text.slice(cursor.index, cursor.index + 2);
    if (!/^[a-f\d]{2}$/i.test(hex)) throw new OfficeReadError("OFFICE_INVALID");
    cursor.index += 2;
    return { kind: "text", value: decodeSingleByte(new Uint8Array([Number.parseInt(hex, 16)])) };
  }
  if (symbol === "*") return { kind: "control", word: "*" };
  if (["\\", "{", "}"].includes(symbol)) return { kind: "text", value: symbol };
  if (symbol === "~") return { kind: "text", value: "\u00a0" };
  if (symbol === "_") return { kind: "text", value: "\u2011" };
  return undefined;
}
function wordToken(match: RegExpExecArray, bytes: Uint8Array, cursor: { index: number }): RtfToken {
  const word = match[1].toLowerCase(),
    value = match[2] === undefined ? undefined : Number(match[2]);
  if (value !== undefined && !Number.isSafeInteger(value))
    throw new OfficeReadError("OFFICE_INVALID");
  if (word !== "bin") return { kind: "control", word, value };
  if (value === undefined || value < 0 || value > bytes.length - cursor.index)
    throw new OfficeReadError("OFFICE_INVALID");
  const token: RtfToken = {
    kind: "binary",
    bytes: bytes.subarray(cursor.index, cursor.index + value),
  };
  cursor.index += value;
  return token;
}
/** Single forward scan; opaque binary bytes are never scanned as control words. */
export function* rtfTokens(bytes: Uint8Array): Generator<RtfToken> {
  if (bytes.length > OFFICE_LIMITS.compressedBytes) throw new OfficeReadError("OFFICE_LIMIT");
  const text = decodeSingleByte(bytes);
  if (!/^\{\\rtf1\b/.test(text)) throw new OfficeReadError("OFFICE_INVALID");
  const control = /([a-z]+)(-?\d+)? ?/iy;
  let index = 0,
    depth = 0,
    nodes = 0;
  while (index < text.length) {
    if (++nodes > OFFICE_LIMITS.nodes) throw new OfficeReadError("OFFICE_LIMIT");
    const character = text[index++];
    if (character === "{" || character === "}") {
      depth += character === "{" ? 1 : -1;
      if (depth < 0) throw new OfficeReadError("OFFICE_INVALID");
      if (depth > OFFICE_LIMITS.depth) throw new OfficeReadError("OFFICE_LIMIT");
      yield { kind: character === "{" ? "open" : "close" };
      continue;
    }
    if (character === "\r" || character === "\n") continue;
    if (character !== "\\") {
      const from = index - 1;
      while (index < text.length && !/[{}\\\r\n]/.test(text[index])) index++;
      yield { kind: "text", value: text.slice(from, index) };
      continue;
    }
    control.lastIndex = index;
    const match = control.exec(text);
    if (match) {
      index = control.lastIndex;
      const cursor = { index };
      yield wordToken(match, bytes, cursor);
      index = cursor.index;
      continue;
    }
    const cursor = { index },
      token = escaped(text, cursor);
    index = cursor.index;
    if (token) yield token;
  }
  if (depth !== 0) throw new OfficeReadError("OFFICE_INVALID");
}
