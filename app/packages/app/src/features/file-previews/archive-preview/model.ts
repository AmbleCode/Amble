import {
  ARCHIVE_LIMITS,
  ArchivePathRegistry,
  crc32,
  inflateBounded,
  refuse,
  safeArchivePath,
  view,
} from "./archive-core";
import type { ArchiveMember, ArchiveModel } from "./archive-core";
import { openZip } from "./zip-reader";
import { openTar } from "./tar-reader";
export {
  ARCHIVE_LIMITS,
  ArchiveError,
  crc32,
  decodeArchiveText,
  refuse,
  safeArchivePath,
} from "./archive-core";
export type { ArchiveMember, ArchiveModel } from "./archive-core";
export { openZip } from "./zip-reader";
export { openTar } from "./tar-reader";
export { previewArchiveMember } from "./member-preview";
export type { MemberPreview } from "./member-preview";
export async function openArchive(
  bytes: Uint8Array,
  fileName: string,
  signal?: AbortSignal,
): Promise<ArchiveModel> {
  if (bytes.length > ARCHIVE_LIMITS.input)
    refuse("ARCHIVE_INPUT_LIMIT", "This archive exceeds the preview size limit.");
  if (/\.(7z|rar)$/i.test(fileName)) {
    const [{ openLibarchive }, { createArchiveRuntime }] = await Promise.all([
      import("./libarchive-adapter"),
      import("./runtime"),
    ]);
    return openLibarchive(bytes, fileName, createArchiveRuntime(signal));
  }
  if (/\.(gz|tgz)$/i.test(fileName)) {
    if (
      bytes.length < 18 ||
      bytes[0] !== 31 ||
      bytes[1] !== 139 ||
      bytes[2] !== 8 ||
      bytes[3] & 0xe0
    )
      refuse("ARCHIVE_MALFORMED", "The GZIP header is malformed.");
    const data = await inflateBounded(bytes, ARCHIVE_LIMITS.expanded, true);
    if (
      view(bytes).getUint32(bytes.length - 4, true) !== data.length ||
      view(bytes).getUint32(bytes.length - 8, true) !== crc32(data)
    )
      refuse(
        "ARCHIVE_INTEGRITY",
        "The GZIP archive failed its integrity check or contains multiple streams.",
      );
    if (/\.(tar\.gz|tgz)$/i.test(fileName)) return { ...openTar(data), format: "TAR.GZ" };
    if (data.length > ARCHIVE_LIMITS.member)
      refuse("ARCHIVE_EXPANSION_LIMIT", "The expanded GZIP member exceeds the preview limit.");
    const path = safeArchivePath(fileName.replace(/\.gz$/i, "").split(/[\\/]/).at(-1) || "content");
    return {
      format: "GZIP",
      expandedSize: data.length,
      members: [
        {
          path,
          directory: false,
          size: data.length,
          compressedSize: bytes.length,
          read: async () => data,
        },
      ],
    };
  }
  if (/\.tar$/i.test(fileName)) return openTar(bytes);
  return openZip(bytes);
}
export interface ArchiveTreeRow {
  path: string;
  depth: number;
  directory: boolean;
  member?: ArchiveMember;
}
export function archiveTree(members: ArchiveMember[], filter = ""): ArchiveTreeRow[] {
  const paths = new ArchivePathRegistry();
  for (const member of members) paths.add(member.path, member.directory);
  const rows = new Map<string, ArchiveTreeRow>();
  for (const member of members.filter((m) => m.path.toLowerCase().includes(filter.toLowerCase()))) {
    const parts = member.path.split("/");
    for (let n = 1; n <= parts.length; n++) {
      const path = parts.slice(0, n).join("/");
      rows.set(path, {
        path,
        depth: n - 1,
        directory: n < parts.length || member.directory,
        member: n === parts.length ? member : rows.get(path)?.member,
      });
    }
  }
  return [...rows.values()].sort((a, b) => a.path.localeCompare(b.path));
}
