import { OFFICE_LIMITS as limits, OfficeReadError } from "./model.js";
export interface XmlBudget {
  nodes: number;
  text: number;
  attributes: number;
}
function invalid(): never {
  throw new OfficeReadError("OFFICE_INVALID");
}
function legalPoint(point: number) {
  if (point > 0x10ffff || point === 0xfffe || point === 0xffff) return false;
  if (point >= 0xd800 && point <= 0xdfff) return false;
  return point >= 32 || [9, 10, 13].includes(point);
}
function characterData(text: string) {
  for (let at = text.indexOf("&"); at !== -1; at = text.indexOf("&", at)) {
    const end = text.indexOf(";", at + 1);
    if (end < 0 || end - at > 32) invalid();
    const entity = text.slice(at + 1, end);
    if (!["amp", "lt", "gt", "quot", "apos"].includes(entity)) {
      if (!/^(?:#\d+|#x[\da-fA-F]+)$/.test(entity)) invalid();
      const point = entity.startsWith("#x")
        ? parseInt(entity.slice(2), 16)
        : Number(entity.slice(1));
      if (!Number.isInteger(point) || !legalPoint(point)) invalid();
    }
    at = end + 1;
  }
}
function attributes(tag: string, from: number, budget: XmlBudget) {
  const end = /\/\s*$/.test(tag) ? tag.lastIndexOf("/") : tag.length;
  let cursor = from;
  const keys = new Set<string>();
  const pattern = /([A-Za-z_][\w.:-]*)[\t\r\n ]*=[\t\r\n ]*(?:"[^"<]*"|'[^'<]*')/y;
  while (cursor < end) {
    const before = cursor;
    while (cursor < end && /[\t\r\n ]/.test(tag[cursor])) cursor++;
    if (cursor === end) break;
    if (before === cursor) return invalid();
    pattern.lastIndex = cursor;
    const match = pattern.exec(tag);
    if (!match || keys.has(match[1])) return invalid();
    keys.add(match[1]);
    if (keys.size > limits.attributesPerTag || ++budget.attributes > limits.attributes)
      throw new OfficeReadError("OFFICE_LIMIT");
    characterData(match[0]);
    cursor = pattern.lastIndex;
    if (cursor > end) invalid();
  }
}
function tagEnd(source: string, start: number) {
  let quote = "";
  for (let end = start + 1; end < source.length; end++) {
    if (end - start > limits.xmlTagCharacters) throw new OfficeReadError("OFFICE_LIMIT");
    const char = source[end];
    if (quote) {
      if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === ">") return end;
    else if (char === "<") invalid();
  }
  return invalid();
}
function special(source: string, start: number, nested: boolean): number | null {
  if (source.startsWith("<!--", start)) {
    const end = source.indexOf("-->", start + 4);
    if (end < 0) invalid();
    const body = source.slice(start + 4, end);
    if (body.includes("--") || body.endsWith("-")) invalid();
    return end + 3;
  }
  if (source.startsWith("<![CDATA[", start)) {
    const end = source.indexOf("]]>", start + 9);
    if (end < 0 || !nested) invalid();
    return end + 3;
  }
  if (source.startsWith("<?", start)) {
    const end = source.indexOf("?>", start + 2);
    if (end < 0) invalid();
    return end + 2;
  }
  return null;
}
function validateTag(tag: string, names: string[], budget: XmlBudget) {
  const close = tag.startsWith("/");
  const match = /^(?:\/)?([A-Za-z_][\w.:-]*)(?=\s|\/|$)/.exec(tag);
  if (!match) return invalid();
  if (close) {
    if (!/^\/[\w.:-]+\s*$/.test(tag) || names.pop() !== match[1]) invalid();
    return false;
  }
  attributes(tag, match[0].length, budget);
  const root = !names.length;
  if (!/\/\s*$/.test(tag)) names.push(match[1]);
  if (names.length > limits.depth) throw new OfficeReadError("OFFICE_LIMIT");
  return root;
}
/** Forward scans only; htmlparser2 is used after well-formedness and work bounds. */
export function validateMarkup(source: string, budget: XmlBudget) {
  for (const char of source) if (!legalPoint(char.codePointAt(0)!)) invalid();
  const names: string[] = [];
  let i = 0,
    roots = 0;
  while (i < source.length) {
    if (source[i] !== "<") {
      const end = source.indexOf("<", i),
        text = source.slice(i, end < 0 ? source.length : end);
      if (!names.length && text.replace(/^\ufeff/, "").trim()) invalid();
      if (text.includes("]]>")) invalid();
      characterData(text);
      i = end < 0 ? source.length : end;
      continue;
    }
    const skipped = special(source, i, names.length > 0);
    if (skipped !== null) {
      i = skipped;
      continue;
    }
    const end = tagEnd(source, i);
    if (validateTag(source.slice(i + 1, end), names, budget) && ++roots > 1) invalid();
    i = end + 1;
  }
  if (names.length || roots !== 1) invalid();
}
