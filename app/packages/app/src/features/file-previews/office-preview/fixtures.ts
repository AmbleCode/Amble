/** Generated minimal format fixtures, used only by scoped tests. */
import { CFB } from "xlsx";
import { strToU8, zipSync } from "fflate";
export function packageFixture(files: Record<string, string>) {
  return zipSync(
    Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])),
  );
}
export function docxFixture() {
  return packageFixture({
    "word/document.xml":
      '<w:document xmlns:w="word"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Quarterly project plan</w:t></w:r></w:p><w:p><w:r><w:t>Readable content on every device. Links stay inactive.</w:t></w:r></w:p><w:p><w:pPr><w:numPr/></w:pPr><w:r><w:t>Review the upcoming milestones</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Milestone</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Owner</w:t></w:r></w:p></w:tc></w:tr><w:tr><w:tc><w:p><w:r><w:t>First usable delivery</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Design team</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>',
  });
}
export function oleFixture(files: Record<string, Uint8Array>) {
  const cfb = CFB.utils.cfb_new();
  for (const [name, content] of Object.entries(files)) CFB.utils.cfb_add(cfb, name, content);
  return Uint8Array.from(CFB.write(cfb, { type: "array" }));
}
export function legacyDocFixture(encrypted = false) {
  const ascii = "First paragraph\r",
    unicode = "Unicode α and Ω\r";
  const word = new Uint8Array(4096),
    view = new DataView(word.buffer);
  view.setUint16(0, 0xa5ec, true);
  view.setUint16(2, 0xc1, true);
  view.setUint16(10, encrypted ? 0x300 : 0x200, true);
  view.setUint16(32, 14, true);
  view.setUint16(62, 22, true);
  view.setUint32(76, ascii.length + unicode.length, true);
  view.setUint16(152, 93, true);
  view.setUint32(418, 0, true);
  view.setUint32(422, 33, true);
  word.set(strToU8(ascii), 1024);
  for (let i = 0; i < unicode.length; i++)
    view.setUint16(2048 + i * 2, unicode.charCodeAt(i), true);
  const table = new Uint8Array(33),
    t = new DataView(table.buffer);
  table[0] = 2;
  t.setUint32(1, 28, true);
  t.setUint32(5, 0, true);
  t.setUint32(9, ascii.length, true);
  t.setUint32(13, ascii.length + unicode.length, true);
  t.setUint32(19, 0x40000000 | 2048, true);
  t.setUint32(27, 2048, true);
  return oleFixture({ WordDocument: word, "1Table": table });
}
function record(type: number, body: Uint8Array, container = false) {
  const result = new Uint8Array(body.length + 8),
    v = new DataView(result.buffer);
  v.setUint16(0, container ? 15 : 0, true);
  v.setUint16(2, type, true);
  v.setUint32(4, body.length, true);
  result.set(body, 8);
  return result;
}
function concat(...parts: Uint8Array[]) {
  const result = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    result.set(part, at);
    at += part.length;
  }
  return result;
}
export function legacyPptFixture(firstText = strToU8("First slide\rBody")) {
  const text = "Second slide Ω",
    unicode = new Uint8Array(text.length * 2),
    v = new DataView(unicode.buffer);
  for (let i = 0; i < text.length; i++) v.setUint16(i * 2, text.charCodeAt(i), true);
  const slides = concat(
    record(0x03f3, new Uint8Array(20)),
    record(0x0fa8, firstText),
    record(0x03f3, new Uint8Array(20)),
    record(0x0fa0, unicode),
  );
  return oleFixture({
    "PowerPoint Document": record(0x03e8, record(0x0ff0, slides, true), true),
  });
}
