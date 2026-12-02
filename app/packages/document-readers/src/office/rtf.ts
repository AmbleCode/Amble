import { OFFICE_LIMITS as limits, OfficeReadError, type OfficeBlock } from "./model.js";
import { RtfReader } from "./rtf-reader.js";
import { decodeSingleByte } from "./text-codecs.js";

/** Read RTF text controls; opaque destinations are skipped, never interpreted. */
export function readRtf(bytes: Uint8Array): OfficeBlock[] {
  const source = decodeSingleByte(bytes);
  if (!/^\{\\rtf1\b/.test(source)) throw new OfficeReadError("OFFICE_INVALID");
  const out = new RtfReader(source).read();
  const paragraphs = out
    .split("\n")
    .map((text) => text.trim())
    .filter(Boolean);
  if (paragraphs.length > limits.blocks) throw new OfficeReadError("OFFICE_LIMIT");
  return paragraphs.map((text) => ({
    kind: text.startsWith("•") ? "list-item" : "paragraph",
    text: text.replace(/^•\s*/, ""),
  }));
}
