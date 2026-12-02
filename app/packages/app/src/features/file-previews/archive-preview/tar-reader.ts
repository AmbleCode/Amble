import {
  ARCHIVE_LIMITS,
  ArchivePathRegistry,
  decodeArchiveText,
  range,
  refuse,
  safeArchivePath,
} from "./archive-core";
import type { ArchiveMember, ArchiveModel } from "./archive-core";
function readPaxPath(metadata: Uint8Array, pendingPath?: string) {
  let offset = 0;
  while (offset < metadata.length) {
    const space = metadata.indexOf(32, offset);
    if (space < 0 || space - offset > 8)
      refuse("ARCHIVE_MALFORMED", "The TAR extended record is malformed.");
    const number = decodeArchiveText(metadata.subarray(offset, space), 8);
    if (!/^\d+$/.test(number))
      refuse("ARCHIVE_MALFORMED", "The TAR extended record length is invalid.");
    const length = Number(number);
    if (
      length <= space - offset + 1 ||
      offset + length > metadata.length ||
      metadata[offset + length - 1] !== 10
    )
      refuse("ARCHIVE_MALFORMED", "The TAR extended record is incomplete.");
    const record = decodeArchiveText(metadata.subarray(space + 1, offset + length - 1), 4096),
      equals = record.indexOf("=");
    if (equals < 1) refuse("ARCHIVE_MALFORMED", "The TAR extended record is malformed.");
    const key = record.slice(0, equals),
      value = record.slice(equals + 1);
    if (key === "path") {
      if (pendingPath) refuse("ARCHIVE_DUPLICATE_PATH", "The TAR metadata repeats its path.");
      pendingPath = safeArchivePath(value);
    } else if (["linkpath", "size"].includes(key) || key.startsWith("GNU.sparse"))
      refuse("ARCHIVE_VARIANT", "TAR links and extended-size/sparse members cannot be previewed.");
    offset += length;
  }
  return pendingPath;
}
function tarString(bytes: Uint8Array) {
  const end = bytes.indexOf(0);
  return decodeArchiveText(end < 0 ? bytes : bytes.subarray(0, end), 1024);
}
function octal(bytes: Uint8Array) {
  const value = tarString(bytes).trim();
  if (!/^[0-7]*$/.test(value))
    refuse("ARCHIVE_VARIANT", "This TAR number encoding cannot be previewed.");
  return parseInt(value || "0", 8);
}
function verifyTarChecksum(header: Uint8Array) {
  let checksum = 0;
  for (let index = 0; index < 512; index++)
    checksum += index >= 148 && index < 156 ? 32 : header[index];
  if (checksum !== octal(header.subarray(148, 156)))
    refuse("ARCHIVE_INTEGRITY", "The TAR header failed its integrity check.");
}
function isTarEnd(bytes: Uint8Array, position: number, header: Uint8Array) {
  if (!header.every((byte) => byte === 0)) return false;
  if (position + 1024 > bytes.length || !bytes.subarray(position + 512).every((byte) => byte === 0))
    refuse("ARCHIVE_MALFORMED", "The TAR end marker is malformed.");
  return true;
}
export function openTar(bytes: Uint8Array): ArchiveModel {
  const members: ArchiveMember[] = [];
  const paths = new ArchivePathRegistry();
  let expandedSize = 0,
    position = 0,
    ended = false,
    headers = 0;
  let pendingPath: string | undefined;
  while (position + 512 <= bytes.length) {
    const header = bytes.subarray(position, position + 512);
    if (isTarEnd(bytes, position, header)) {
      ended = true;
      break;
    }
    verifyTarChecksum(header);
    if (++headers > ARCHIVE_LIMITS.members * 2)
      refuse("ARCHIVE_MEMBER_LIMIT", "This TAR has too many headers to preview.");
    const type = header[156],
      headerSize = octal(header.subarray(124, 136));
    if (type === 120 || type === 76) {
      if (pendingPath || headerSize > 64 * 1024)
        refuse("ARCHIVE_VARIANT", "The TAR extended metadata is malformed or too large.");
      const metadata = range(bytes, position + 512, headerSize);
      if (type === 76) pendingPath = safeArchivePath(tarString(metadata));
      else {
        pendingPath = readPaxPath(metadata);
      }
      position += 512 + Math.ceil(headerSize / 512) * 512;
      continue;
    }
    if (![0, 48, 53].includes(type))
      refuse(
        "ARCHIVE_VARIANT",
        "TAR links, special files and this extended-header variant cannot be previewed.",
      );
    const name = tarString(header.subarray(0, 100)),
      prefix = tarString(header.subarray(345, 500));
    const path = pendingPath ?? safeArchivePath(prefix ? `${prefix}/${name}` : name);
    pendingPath = undefined;
    paths.add(path, type === 53);
    const size = headerSize;
    if (size > ARCHIVE_LIMITS.member || (expandedSize += size) > ARCHIVE_LIMITS.expanded)
      refuse("ARCHIVE_EXPANSION_LIMIT", "The expanded archive exceeds the preview limit.");
    if (members.length >= ARCHIVE_LIMITS.members)
      refuse("ARCHIVE_MEMBER_LIMIT", "This archive has too many members to preview.");
    const data = range(bytes, position + 512, size);
    const seconds = octal(header.subarray(136, 148));
    members.push({
      path,
      directory: type === 53,
      size,
      compressedSize: size,
      modified: new Date(seconds * 1000).toISOString(),
      read: async () => data,
    });
    position += 512 + Math.ceil(size / 512) * 512;
  }
  if (!ended || pendingPath) refuse("ARCHIVE_MALFORMED", "The TAR archive is incomplete.");
  return { format: "TAR", members, expandedSize };
}
