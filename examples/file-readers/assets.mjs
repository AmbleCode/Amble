import { zlibSync, strToU8 } from '../../app/node_modules/fflate/esm/index.mjs';
export const FIXED_DATE = new Date('2026-10-08T12:00:00Z');
export function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
export function crc32(bytes) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ -1) >>> 0;
}
function u32(value, little = true) {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value, little);
  return out;
}
function pngChunk(type, bytes) {
  const body = concat(strToU8(type), bytes);
  return concat(u32(bytes.length, false), body, u32(crc32(body), false));
}
export function swatchPng() {
  const width = 64,
    height = 48,
    header = new Uint8Array(13),
    v = new DataView(header.buffer);
  v.setUint32(0, width);
  v.setUint32(4, height);
  header[8] = 8;
  header[9] = 2;
  const pixels = new Uint8Array(height * (width * 3 + 1)),
    colors = [
      [51, 141, 152],
      [226, 179, 79],
      [85, 108, 168],
      [226, 230, 232],
    ];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      pixels.set(
        colors[(y >= height / 2 ? 2 : 0) + (x >= width / 2 ? 1 : 0)],
        y * (width * 3 + 1) + 1 + x * 3,
      );
  return concat(
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', zlibSync(pixels)),
    pngChunk('IEND', new Uint8Array()),
  );
}
export function tarArchive(members) {
  const chunks = [];
  for (const [name, data] of Object.entries(members)) {
    const head = new Uint8Array(512),
      put = (at, value) => head.set(strToU8(value), at);
    const octal = (at, length, value) =>
      put(at, value.toString(8).padStart(length - 1, '0') + '\0');
    put(0, name);
    octal(100, 8, 0o644);
    octal(108, 8, 0);
    octal(116, 8, 0);
    octal(124, 12, data.length);
    octal(136, 12, Math.floor(FIXED_DATE.getTime() / 1000));
    head.fill(32, 148, 156);
    head[156] = 48;
    put(257, 'ustar\0');
    put(263, '00');
    put(265, 'demo');
    put(297, 'demo');
    put(
      148,
      head
        .reduce((sum, byte) => sum + byte, 0)
        .toString(8)
        .padStart(6, '0') + '\0 ',
    );
    chunks.push(head, data, new Uint8Array((512 - (data.length % 512)) % 512));
  }
  return concat(...chunks, new Uint8Array(1024));
}
function vint(value) {
  const bytes = [];
  do {
    const byte = value % 128;
    value = Math.floor(value / 128);
    bytes.push(byte | (value ? 128 : 0));
  } while (value);
  return new Uint8Array(bytes);
}
function rarHeader(type, flags, specific, dataSize = null) {
  const body = concat(
    vint(type),
    vint(flags),
    dataSize === null ? new Uint8Array() : vint(dataSize),
    specific,
  );
  const checked = concat(vint(body.length), body);
  return concat(u32(crc32(checked)), checked);
}
/** Independently authored RAR5 store-only container from rarlab.com/technote.htm. */
export function rarArchive(members) {
  const chunks = [
    new Uint8Array([0x52, 0x61, 0x72, 0x21, 0x1a, 7, 1, 0]),
    rarHeader(1, 0, vint(0)),
  ];
  for (const [name, bytes] of Object.entries(members)) {
    const encoded = strToU8(name);
    // File flag 4 includes a data CRC; method 0 stores data; host 1 uses Unix attributes.
    const specific = concat(
      vint(4),
      vint(bytes.length),
      vint(0o100644),
      u32(crc32(bytes)),
      vint(0),
      vint(1),
      vint(encoded.length),
      encoded,
    );
    chunks.push(rarHeader(2, 2, specific, bytes.length), bytes);
  }
  chunks.push(rarHeader(5, 0, vint(0)));
  return concat(...chunks);
}
/** A genuine one-page PDF with offsets/xref, used only as a labeled saved Apple preview. */
export function savedPdf() {
  const stream =
    'BT /F1 24 Tf 60 740 Td (Hello Pages) Tj 0 -42 Td /F1 14 Tf (second paragraph with some words) Tj 0 -30 Td (Saved preview added for the Amble sample library.) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let result = '%PDF-1.4\n',
    offsets = [0];
  objects.forEach((object, i) => {
    offsets.push(result.length);
    result += `${i + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = result.length;
  result +=
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets
      .slice(1)
      .map((n) => `${String(n).padStart(10, '0')} 00000 n \n`)
      .join('') +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return strToU8(result);
}
