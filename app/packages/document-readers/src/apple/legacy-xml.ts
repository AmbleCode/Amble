import { APPLE_MAX_TEXT, ApplePreviewError } from "./errors.js";
const namedEntities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function entityValue(_match: string, entity: string): string {
  if (namedEntities[entity]) return namedEntities[entity];
  let value = -1;
  if (/^#x[\da-f]+$/i.test(entity)) value = parseInt(entity.slice(2), 16);
  else if (/^#\d+$/.test(entity)) value = Number(entity.slice(1));
  if (value < 0 || value > 0x10ffff || (value >= 0xd800 && value <= 0xdfff))
    throw new ApplePreviewError("APPLE_LOAD_FAILED");
  return String.fromCodePoint(value);
}
function textValue(token: string): string {
  const decoded = token.replace(/&([^;]+);/g, entityValue);
  if (/&(?![^;]+;)/.test(token)) throw new ApplePreviewError("APPLE_LOAD_FAILED");
  return decoded;
}
interface LegacyTag {
  name: string;
  closing: boolean;
  selfClosing: boolean;
}
function readTag(token: string): LegacyTag {
  const name = /^<\/?([\w:.-]+)/.exec(token)![1];
  const closing = token.startsWith("</"),
    selfClosing = token.endsWith("/>");
  const tail = token.slice((closing ? 2 : 1) + name.length, token.length - (selfClosing ? 2 : 1));
  if (closing ? tail.trim() : !/^(?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*\s*$/.test(tail))
    throw new ApplePreviewError("APPLE_LOAD_FAILED");
  return { name, closing, selfClosing };
}
class LegacyXmlReader {
  private stack: string[] = [];
  private paragraphs: string[] = [];
  private current = "";
  private characters = 0;
  private roots = 0;
  private append(value: string) {
    if (!this.stack.some((tag) => tag === "sf:p" || tag === "sf:span")) return;
    if (this.stack.some((tag) => /(?:^|:)(script|style)$/i.test(tag))) return;
    this.characters += value.length;
    if (this.characters > APPLE_MAX_TEXT) throw new ApplePreviewError("APPLE_TOO_LARGE");
    this.current += value;
  }
  private open(tag: LegacyTag) {
    if (!this.stack.length && ++this.roots > 1) throw new ApplePreviewError("APPLE_LOAD_FAILED");
    if (tag.name === "sf:br" || tag.name === "sf:tab")
      this.append(tag.name === "sf:br" ? "\n" : "\t");
    if (!tag.selfClosing) this.stack.push(tag.name);
    if (this.stack.length > 128 || this.paragraphs.length > 10000)
      throw new ApplePreviewError("APPLE_TOO_LARGE");
  }
  private close(name: string) {
    if (this.stack.pop() !== name) throw new ApplePreviewError("APPLE_LOAD_FAILED");
    if (name === "sf:p") {
      if (this.current.trim()) this.paragraphs.push(this.current);
      this.current = "";
    }
  }
  token(token: string) {
    if (token.startsWith("<!--") || token.startsWith("<?xml")) return;
    if (token.startsWith("<![CDATA[")) {
      this.append(token.slice(9, -3));
      return;
    }
    if (!token.startsWith("<")) {
      const decoded = textValue(token);
      if (!this.stack.length && token.trim()) throw new ApplePreviewError("APPLE_LOAD_FAILED");
      this.append(decoded);
      return;
    }
    const tag = readTag(token);
    if (tag.closing) this.close(tag.name);
    else this.open(tag);
  }
  finish() {
    if (this.stack.length || !this.roots) throw new ApplePreviewError("APPLE_LOAD_FAILED");
    if (this.current.trim()) this.paragraphs.push(this.current);
    return this.paragraphs;
  }
}
export function readLegacyXml(xml: string): string[] {
  // No DTD, declared entities, styles, scripts, attributes or media are interpreted.
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new ApplePreviewError("APPLE_LOAD_FAILED");
  const reader = new LegacyXmlReader();
  let offset = 0,
    tokens = 0;
  const pattern =
    /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?xml\s[^?]*\?>|<\/?[A-Za-z_][^<>]*>|[^<]+/gy;
  while (offset < xml.length) {
    if (++tokens > 200000) throw new ApplePreviewError("APPLE_TOO_LARGE");
    pattern.lastIndex = offset;
    const match = pattern.exec(xml);
    if (!match) throw new ApplePreviewError("APPLE_LOAD_FAILED");
    offset = pattern.lastIndex;
    reader.token(match[0]);
  }
  return reader.finish();
}
