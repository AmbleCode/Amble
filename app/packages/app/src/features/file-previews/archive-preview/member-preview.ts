import { ARCHIVE_LIMITS, crc32, decodeArchiveText, range, refuse, view } from "./archive-core";
import type { ArchiveMember } from "./archive-core";
function pngDimensions(bytes: Uint8Array) {
  const v = view(bytes);
  if (
    bytes.length < 33 ||
    bytes[0] !== 137 ||
    String.fromCharCode(...bytes.subarray(1, 8)) !== "PNG\r\n\x1a\n" ||
    String.fromCharCode(...bytes.subarray(12, 16)) !== "IHDR"
  )
    refuse("ARCHIVE_IMAGE_INVALID", "The PNG image is malformed.");
  const dimensions = { width: v.getUint32(16), height: v.getUint32(20) };
  validateDimensions(dimensions);
  validatePngChunks(bytes);
  return dimensions;
}
function validateDimensions({ width, height }: { width: number; height: number }) {
  if (!width || !height || width > 8192 || height > 8192 || width * height > 16_000_000)
    refuse("ARCHIVE_IMAGE_LIMIT", "This image exceeds the pixel preview limit.");
}
function pngChunk(bytes: Uint8Array, offset: number) {
  range(bytes, offset, 12);
  const v = view(bytes),
    length = v.getUint32(offset);
  const chunk = range(bytes, offset, length + 12);
  const type = String.fromCharCode(...chunk.subarray(4, 8));
  if (crc32(chunk.subarray(4, length + 8)) !== v.getUint32(offset + length + 8))
    refuse("ARCHIVE_IMAGE_INVALID", "The PNG chunk failed its integrity check.");
  return { type, length, next: offset + length + 12 };
}
function validatePngChunks(bytes: Uint8Array) {
  let offset = 8,
    count = 0,
    imageData = false,
    ended = false;
  while (offset < bytes.length) {
    if (++count > 4096) refuse("ARCHIVE_IMAGE_LIMIT", "This PNG has too many chunks to preview.");
    const chunk = pngChunk(bytes, offset);
    if (count === 1 && (chunk.type !== "IHDR" || chunk.length !== 13))
      refuse("ARCHIVE_IMAGE_INVALID", "The PNG header is malformed.");
    if (chunk.type === "acTL" || chunk.type === "fcTL" || chunk.type === "fdAT")
      refuse("ARCHIVE_IMAGE_ANIMATION", "Animated PNGs cannot be shown in this static preview.");
    if (chunk.type === "IDAT" && chunk.length) imageData = true;
    offset = chunk.next;
    if (chunk.type === "IEND") {
      if (chunk.length || offset !== bytes.length)
        refuse("ARCHIVE_IMAGE_INVALID", "The PNG end marker is malformed.");
      ended = true;
      break;
    }
  }
  if (!imageData || !ended)
    refuse("ARCHIVE_IMAGE_INVALID", "The PNG image data or end marker is missing.");
}
function jpegDimensions(bytes: Uint8Array) {
  const v = view(bytes);
  let width = 0,
    height = 0;
  if (bytes.length < 4 || v.getUint16(0) !== 0xffd8)
    refuse("ARCHIVE_IMAGE_INVALID", "The JPEG image is malformed.");
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset++] !== 255) refuse("ARCHIVE_IMAGE_INVALID", "The JPEG marker is malformed.");
    while (bytes[offset] === 255) offset++;
    const marker = bytes[offset++];
    if (marker === 0xda || marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    range(bytes, offset, 2);
    const length = v.getUint16(offset);
    if (length < 2) refuse("ARCHIVE_IMAGE_INVALID", "The JPEG segment is malformed.");
    range(bytes, offset, length);
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      if (length < 8) refuse("ARCHIVE_IMAGE_INVALID", "The JPEG frame is malformed.");
      height = v.getUint16(offset + 3);
      width = v.getUint16(offset + 5);
      break;
    }
    offset += length;
  }
  return { width, height };
}
export type MemberPreview = { kind: "text"; text: string } | { kind: "image"; uri: string };
export async function previewArchiveMember(member: ArchiveMember): Promise<MemberPreview> {
  if (member.directory) refuse("ARCHIVE_DIRECTORY", "Choose a file to preview.");
  const image = /\.(png|jpe?g)$/i.test(member.path);
  if (member.size > (image ? ARCHIVE_LIMITS.image : ARCHIVE_LIMITS.text))
    refuse("ARCHIVE_PREVIEW_LIMIT", "This member exceeds the selected preview limit.");
  const bytes = await member.read();
  if (image) {
    const png = /\.png$/i.test(member.path);
    const { width, height } = png ? pngDimensions(bytes) : jpegDimensions(bytes);
    const mime = png ? "image/png" : "image/jpeg";
    validateDimensions({ width, height });
    const { Buffer } = await import("buffer");
    return { kind: "image", uri: `data:${mime};base64,${Buffer.from(bytes).toString("base64")}` };
  }
  if (
    !/\.(txt|md|csv|tsv|json|xml|html?|xhtml|css|js|ts|tsx|jsx|yaml|yml|log|ini|toml|rtf)$/i.test(
      member.path,
    )
  )
    refuse("ARCHIVE_MEMBER_TYPE", "This member has metadata only; its format cannot be previewed.");
  return { kind: "text", text: decodeArchiveText(bytes) };
}
