import { OfficeReadError } from "./model.js";
export interface RtfState {
  skip: boolean;
  uc: number;
  fallback: number;
}
const opaque = new Set([
  "fonttbl",
  "colortbl",
  "stylesheet",
  "info",
  "pict",
  "object",
  "fldinst",
  "header",
  "footer",
  "filetbl",
  "listtable",
  "listoverridetable",
  "datafield",
  "xmlopen",
  "xmlattrname",
  "xmlattrvalue",
]);
const replacements = new Map([
  ["par", "\n"],
  ["line", "\n"],
  ["row", "\n"],
  ["tab", "\t"],
  ["cell", "\t"],
  ["bullet", "• "],
  ["emdash", "—"],
  ["endash", "–"],
]);
function integer(value: number, min: number, max: number) {
  if (!Number.isSafeInteger(value) || value < min || value > max)
    throw new OfficeReadError("OFFICE_INVALID");
}
function binary(value: number, i: number, source: string) {
  integer(value, 0, source.length - i);
  return i + value;
}
export function applyRtfControl(
  word: string,
  value: number,
  i: number,
  source: string,
  state: RtfState,
  append: (value: string) => void,
) {
  if (state.fallback) {
    state.fallback--;
    return word === "bin" ? binary(value, i, source) : i;
  }
  if (word === "ansicpg" && value !== 1252) throw new OfficeReadError("OFFICE_UNSUPPORTED");
  if (opaque.has(word)) {
    state.skip = true;
    return i;
  }
  if (word === "bin") return binary(value, i, source);
  if (word === "uc") {
    integer(value, 0, 16);
    state.uc = value;
  } else if (word === "u") {
    integer(value, -32768, 65535);
    append(String.fromCharCode(value & 65535));
    state.fallback = state.skip ? 0 : state.uc;
  } else {
    const replacement = replacements.get(word);
    if (replacement) append(replacement);
  }
  return i;
}
