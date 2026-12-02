import { strToU8, zlibSync } from "fflate";
import { Buffer } from "buffer";

const NS = [
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"',
  'xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"',
  'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"',
  'xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"',
  'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"',
  'xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"',
  'xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"',
  'xmlns:xlink="http://www.w3.org/1999/xlink"',
  'xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0"',
  'xmlns:dr3d="urn:oasis:names:tc:opendocument:xmlns:dr3d:1.0"',
].join(" ");

/** A valid 1x1 PNG. */
export const PNG_1X1 = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  ),
);

function pngChunk(name: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(data.length + 12);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set(strToU8(name), 4);
  chunk.set(data, 8);
  let crc = 0xffffffff;
  for (const byte of chunk.subarray(4, chunk.length - 4)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  view.setUint32(chunk.length - 4, (crc ^ 0xffffffff) >>> 0);
  return chunk;
}

/** Valid different-color pictures with identical lengths and first/last 32 base64 characters. */
export function sameEnvelopePictures(): [Uint8Array, Uint8Array] {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, 1);
  view.setUint32(4, 1);
  header[8] = 8;
  header[9] = 6;
  const picture = (red: number) => {
    const chunks = [
      Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]),
      pngChunk("IHDR", header),
      pngChunk("IDAT", zlibSync(Uint8Array.from([0, red, 20, 30, 255]), { level: 0 })),
      pngChunk("tEXt", strToU8(`note\0${"common trailing metadata".repeat(3)}`)),
      pngChunk("IEND", new Uint8Array()),
    ];
    const bytes = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return bytes;
  };
  return [picture(40), picture(200)];
}

/** A PNG header that declares the given size (for pixel-budget checks). */
export function pngWithSize(width: number, height: number): Uint8Array {
  const bytes = PNG_1X1.slice();
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

export const content = (body: string, automatic = "", kind: "text" | "presentation" = "text") =>
  `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS}><office:automatic-styles>${automatic}</office:automatic-styles><office:body><office:${kind}>${body}</office:${kind}></office:body></office:document-content>`;

export interface StylesParts {
  fonts?: string;
  named?: string;
  automatic?: string;
  master?: string;
}
export const styles = ({ fonts = "", named = "", automatic = "", master = "" }: StylesParts = {}) =>
  `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${NS}><office:font-face-decls>${fonts}</office:font-face-decls><office:styles>${named}</office:styles><office:automatic-styles>${automatic}</office:automatic-styles><office:master-styles>${master}</office:master-styles></office:document-styles>`;

export function pageLayout(name: string, width = "21cm", height = "29.7cm", extra = "") {
  return `<style:page-layout style:name="${name}"><style:page-layout-properties fo:page-width="${width}" fo:page-height="${height}" fo:margin-top="2cm" fo:margin-bottom="2cm" fo:margin-left="2cm" fo:margin-right="2cm" ${extra}/></style:page-layout>`;
}

/** An in-memory package map shaped like the validated ZIP members Root passes in. */
export function odfFiles(parts: {
  content: string;
  styles?: string;
  extra?: Record<string, Uint8Array | string>;
}): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>([["content.xml", strToU8(parts.content)]]);
  if (parts.styles !== undefined) files.set("styles.xml", strToU8(parts.styles));
  for (const [name, data] of Object.entries(parts.extra ?? {}))
    files.set(name, typeof data === "string" ? strToU8(data) : data);
  return files;
}

/** The declarations of the rule for one generated class. */
export function ruleFor(body: string, className: string): string {
  const match = new RegExp(`\\.odf \\.${className}\\{([^}]*)\\}`).exec(body);
  return match ? match[1] : "";
}

/** Generated classes (the last class token) of every element whose class attribute names `marker`. */
export function classesWith(body: string, marker: string): string[] {
  return [...body.matchAll(/class="([^"]*)"/g)]
    .map((m) => m[1].split(" "))
    .filter((tokens) => tokens.includes(marker))
    .map((tokens) => tokens.at(-1) ?? "");
}

/** The generated class of the first element matching a tag prefix, e.g. `<p`. */
export function classOf(body: string, tagPrefix: string, nth = 0): string {
  const matches = [...body.matchAll(new RegExp(`${tagPrefix}[^>]*?class="([^"]*)"`, "g"))];
  return matches[nth]?.[1].split(" ").at(-1) ?? "";
}
