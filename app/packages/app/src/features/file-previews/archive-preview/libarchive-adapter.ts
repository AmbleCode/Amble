import { ARCHIVE_LIMITS, ArchiveError, ArchivePathRegistry, refuse } from "./archive-core";
import { LibarchiveSession } from "./libarchive-session";
import type { ArchiveModel } from "./model";

/** Minimal injected Emscripten surface. No filesystem, shell or credentials. */
export interface ArchiveWasmModule {
  HEAPU8: Uint8Array;
  _malloc(size: number): number;
  _free(pointer: number): void;
  cwrap(
    name: string,
    result: "number" | "string",
    args: ("number" | "string")[],
  ): (...args: (number | string)[]) => number | string | null;
}
export type ArchiveWasmFactory = () => Promise<ArchiveWasmModule>;
export interface LibarchiveMember {
  path: string;
  directory: boolean;
  size: number;
  modified?: string;
}
/** The upstream nextEntry conflates errors with EOF; the session checks error_string too. */
export async function scanLibarchive(
  bytes: Uint8Array,
  factory: ArchiveWasmFactory,
  selected?: string,
): Promise<{ members: LibarchiveMember[]; selected?: Uint8Array }> {
  if (bytes.length > ARCHIVE_LIMITS.input)
    refuse("ARCHIVE_INPUT_LIMIT", "This archive exceeds the preview size limit.");
  const session = new LibarchiveSession(await factory());
  const members: LibarchiveMember[] = [],
    paths = new ArchivePathRegistry();
  let total = 0,
    selectedBytes: Uint8Array | undefined;
  try {
    session.open(bytes);
    for (;;) {
      const entry = session.next();
      if (!entry) break;
      if (members.length >= ARCHIVE_LIMITS.members)
        refuse("ARCHIVE_MEMBER_LIMIT", "This archive has too many members to preview.");
      const member = session.member(entry, paths, total);
      total += member.size;
      members.push(member);
      if (member.path === selected) selectedBytes = session.readMember(member.size);
      else session.skip();
    }
    if (selected && !selectedBytes)
      refuse("ARCHIVE_MEMBER_MISSING", "The selected archive member is missing.");
    return { members, selected: selectedBytes };
  } catch (error) {
    if (error instanceof ArchiveError) throw error;
    return refuse("ARCHIVE_MALFORMED", "The archive is malformed or cannot be decoded safely.");
  } finally {
    session.dispose();
  }
}
export interface ArchiveDecoderRuntime {
  scan(
    bytes: Uint8Array,
    selected?: string,
  ): Promise<{ members: LibarchiveMember[]; selected?: Uint8Array }>;
}
export async function openLibarchive(
  bytes: Uint8Array,
  fileName: string,
  runtime: ArchiveDecoderRuntime,
): Promise<ArchiveModel> {
  const signature = /\.7z$/i.test(fileName)
    ? [55, 122, 188, 175, 39, 28]
    : [82, 97, 114, 33, 26, 7];
  if (!signature.every((value, index) => bytes[index] === value))
    refuse("ARCHIVE_MALFORMED", "The archive signature does not match its format.");
  const { members } = await runtime.scan(bytes);
  return {
    format: /\.7z$/i.test(fileName) ? "7Z" : "RAR",
    expandedSize: members.reduce((sum, m) => sum + m.size, 0),
    members: members.map((member) => ({
      path: member.path,
      directory: member.directory,
      size: member.size,
      modified: member.modified,
      read: async () => (await runtime.scan(bytes, member.path)).selected!,
    })),
  };
}
