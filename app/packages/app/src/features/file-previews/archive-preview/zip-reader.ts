import {
  ARCHIVE_LIMITS,
  ArchivePathRegistry,
  crc32,
  decodeArchiveText,
  inflateBounded,
  range,
  refuse,
  safeArchivePath,
  view,
} from "./archive-core";
import type { ArchiveMember, ArchiveModel } from "./archive-core";
function readZipDirectory(bytes: Uint8Array) {
  const v = view(bytes);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--)
    if (
      v.getUint32(i, true) === 0x06054b50 &&
      i + 22 + v.getUint16(i + 20, true) === bytes.length
    ) {
      end = i;
      break;
    }
  if (end < 0) refuse("ARCHIVE_MALFORMED", "The ZIP directory is missing or malformed.");
  if (
    v.getUint16(end + 4, true) ||
    v.getUint16(end + 6, true) ||
    v.getUint16(end + 8, true) !== v.getUint16(end + 10, true)
  )
    refuse("ARCHIVE_VARIANT", "Multi-volume ZIP archives cannot be previewed.");
  const count = v.getUint16(end + 10, true),
    directorySize = v.getUint32(end + 12, true),
    directoryStart = v.getUint32(end + 16, true);
  if (count === 65535 || directorySize === 0xffffffff || directoryStart === 0xffffffff)
    refuse("ARCHIVE_VARIANT", "ZIP64 archives cannot be previewed.");
  if (count > ARCHIVE_LIMITS.members)
    refuse("ARCHIVE_MEMBER_LIMIT", "This archive has too many members to preview.");
  if (directoryStart + directorySize !== end)
    refuse("ARCHIVE_MALFORMED", "The ZIP directory is malformed.");
  return { v, end, count, directoryStart };
}
interface LocalZipHeader {
  flags: number;
  method: number;
  crc: number;
  compressedSize: number;
  size: number;
  rawName: string;
  local: number;
  directoryStart: number;
}
function readZipMemberData(bytes: Uint8Array, v: DataView, header: LocalZipHeader) {
  const { flags, method, crc, compressedSize, size, rawName, local, directoryStart } = header;
  range(bytes, local, 30);
  if (
    v.getUint32(local, true) !== 0x04034b50 ||
    v.getUint16(local + 6, true) !== flags ||
    v.getUint16(local + 8, true) !== method
  )
    refuse("ARCHIVE_MALFORMED", "The ZIP member header is inconsistent.");
  if (
    !(flags & 8) &&
    (v.getUint32(local + 14, true) !== crc ||
      v.getUint32(local + 18, true) !== compressedSize ||
      v.getUint32(local + 22, true) !== size)
  )
    refuse("ARCHIVE_MALFORMED", "The ZIP member sizes or checksum are inconsistent.");
  const localNameSize = v.getUint16(local + 26, true),
    dataStart = local + 30 + localNameSize + v.getUint16(local + 28, true);
  if (
    decodeArchiveText(range(bytes, local + 30, localNameSize), 1024) !== rawName ||
    dataStart + compressedSize > directoryStart
  )
    refuse("ARCHIVE_MALFORMED", "The ZIP member data is inconsistent.");
  return range(bytes, dataStart, compressedSize);
}
function readZipMember(
  bytes: Uint8Array,
  v: DataView,
  position: number,
  directoryStart: number,
  paths: ArchivePathRegistry,
  expandedSize: number,
) {
  range(bytes, position, 46);
  if (v.getUint32(position, true) !== 0x02014b50)
    refuse("ARCHIVE_MALFORMED", "The ZIP member directory is malformed.");
  const flags = v.getUint16(position + 8, true),
    method = v.getUint16(position + 10, true),
    crc = v.getUint32(position + 16, true);
  const compressedSize = v.getUint32(position + 20, true),
    size = v.getUint32(position + 24, true),
    nameSize = v.getUint16(position + 28, true),
    extraSize = v.getUint16(position + 30, true),
    commentSize = v.getUint16(position + 32, true),
    local = v.getUint32(position + 42, true);
  if (flags & 0x2041) refuse("ARCHIVE_ENCRYPTED", "Encrypted archives cannot be previewed.");
  if (![0, 8].includes(method))
    refuse("ARCHIVE_COMPRESSION", "This ZIP compression method cannot be previewed.");
  if (size > ARCHIVE_LIMITS.member || (expandedSize += size) > ARCHIVE_LIMITS.expanded)
    refuse("ARCHIVE_EXPANSION_LIMIT", "The expanded archive exceeds the preview limit.");
  const nameBytes = range(bytes, position + 46, nameSize);
  const rawName = decodeArchiveText(nameBytes, 1024);
  const path = safeArchivePath(rawName),
    directory = rawName.endsWith("/");
  paths.add(path, directory);
  const mode = v.getUint32(position + 38, true) >>> 16;
  if ((mode & 0xf000) === 0xa000) refuse("ARCHIVE_LINK", "Archive links cannot be previewed.");
  validateZipType(mode, directory);
  const data = readZipMemberData(bytes, v, {
    flags,
    method,
    crc,
    compressedSize,
    size,
    rawName,
    local,
    directoryStart,
  });
  const member: ArchiveMember = {
    path,
    directory,
    size,
    compressedSize,
    async read() {
      const result = method === 0 ? data : await inflateBounded(data, size);
      if (result.length !== size || crc32(result) !== crc)
        refuse("ARCHIVE_INTEGRITY", "The selected member failed its integrity check.");
      return result;
    },
  };
  return { member, next: position + 46 + nameSize + extraSize + commentSize, expandedSize };
}
export async function openZip(bytes: Uint8Array): Promise<ArchiveModel> {
  if (bytes.length > ARCHIVE_LIMITS.input)
    refuse("ARCHIVE_INPUT_LIMIT", "This archive exceeds the preview size limit.");
  const { v, end, count, directoryStart } = readZipDirectory(bytes);
  let position = directoryStart,
    expandedSize = 0;
  const members: ArchiveMember[] = [];
  const paths = new ArchivePathRegistry();
  for (let i = 0; i < count; i++) {
    const result = readZipMember(bytes, v, position, directoryStart, paths, expandedSize);
    members.push(result.member);
    position = result.next;
    expandedSize = result.expandedSize;
    if (position > end) refuse("ARCHIVE_MALFORMED", "The ZIP directory is malformed.");
  }
  if (position !== end) refuse("ARCHIVE_MALFORMED", "The ZIP directory is inconsistent.");
  return { format: "ZIP", members, expandedSize };
}
function validateZipType(mode: number, directory: boolean) {
  const type = mode & 0xf000;
  if (!type) return; // Publishers without Unix type metadata remain supported.
  if (type !== 0x8000 && type !== 0x4000)
    refuse("ARCHIVE_SPECIAL_TYPE", "Archive special files cannot be previewed.");
  if ((type === 0x4000) !== directory)
    refuse("ARCHIVE_SPECIAL_TYPE", "The ZIP member type conflicts with its directory path.");
}
