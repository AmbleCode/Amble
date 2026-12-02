import { Inflate, strFromU8 } from "fflate";
import {
  CONVERSATION_LIST_MAX,
  parseConversationInput,
  type ConversationParseResult,
  type ConversationSource,
  type HandoffConversation,
} from "./parse";

export const CONVERSATION_FILE_MAX_BYTES = 20 * 1024 * 1024;
const ARCHIVE_MAX_ENTRIES = 2_000;
const ARCHIVE_MAX_EXPANDED_BYTES = 64 * 1024 * 1024;
const ARCHIVE_MAX_TEXT_BYTES = 8 * 1024 * 1024;
const ENTRY_MAX_TEXT_BYTES = 4 * 1024 * 1024;
export type ConversationFileError =
  | "fileTooLarge"
  | "invalidArchive"
  | "unsafeArchive"
  | "archiveTooLarge"
  | "unsupportedFile"
  | "readFailed";
export type ConversationFileResult =
  | {
      status: "ready";
      parsed: Extract<ConversationParseResult, { status: "ready" }>;
      ignoredFiles: number;
    }
  | {
      status: "invalid";
      code: ConversationFileError | Extract<ConversationParseResult, { status: "invalid" }>["code"];
    };

interface ArchiveEntry {
  name: string;
  size: number;
  compressedSize: number;
  method: number;
  crc: number;
  offset: number;
}
class IntakeError extends Error {
  constructor(readonly code: ConversationFileError) {
    super(code);
    this.name = "ConversationIntakeError";
  }
}
function fail(code: ConversationFileError): never {
  throw new IntakeError(code);
}
function safeArchivePath(name: string): boolean {
  const path = name.endsWith("/") ? name.slice(0, -1) : name;
  return (
    path.length > 0 &&
    path.length <= 512 &&
    !/[\\:]/.test(path) &&
    ![...path].some((character) => character.charCodeAt(0) < 32) &&
    !path.startsWith("/") &&
    path.split("/").every((part) => part !== "" && part !== "." && part !== "..")
  );
}
function isTextFile(name: string): boolean {
  return /\.(json|txt|md)$/i.test(name);
}

function locateDirectory(bytes: Uint8Array, view: DataView) {
  const u16 = (at: number) => view.getUint16(at, true);
  const u32 = (at: number) => view.getUint32(at, true);
  let end = bytes.length - 22;
  const oldest = Math.max(0, bytes.length - 65_557);
  while (end >= oldest && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length))
    end--;
  if (end < oldest) fail("invalidArchive");
  if (u16(end + 4) || u16(end + 6) || u16(end + 8) !== u16(end + 10)) fail("invalidArchive");
  const count = u16(end + 10);
  const start = u32(end + 16);
  const directorySize = u32(end + 12);
  if (count > ARCHIVE_MAX_ENTRIES || count === 0xffff) fail("archiveTooLarge");
  if (start + directorySize !== end || start === 0xffffffff) fail("invalidArchive");
  return { count, start, end };
}

function readDirectoryEntry(
  bytes: Uint8Array,
  view: DataView,
  position: number,
  end: number,
  start: number,
) {
  const u16 = (at: number) => view.getUint16(at, true);
  const u32 = (at: number) => view.getUint32(at, true);
  if (position + 46 > end || u32(position) !== 0x02014b50) fail("invalidArchive");
  const flags = u16(position + 8);
  const method = u16(position + 10);
  const size = u32(position + 24);
  const compressedSize = u32(position + 20);
  const nameLength = u16(position + 28);
  const extraLength = u16(position + 30);
  const next = position + 46 + nameLength + extraLength + u16(position + 32);
  if (next > end || u16(position + 34) || size === 0xffffffff || compressedSize === 0xffffffff)
    fail("invalidArchive");
  const name = strFromU8(bytes.subarray(position + 46, position + 46 + nameLength));
  if (!safeArchivePath(name) || ((u32(position + 38) >>> 16) & 0xf000) === 0xa000)
    fail("unsafeArchive");
  if (flags & 1) fail("invalidArchive");
  const offset = u32(position + 42);
  if (
    offset + 30 > start ||
    u32(offset) !== 0x04034b50 ||
    u16(offset + 8) !== method ||
    u16(offset + 6) !== flags
  )
    fail("invalidArchive");
  const localNameLength = u16(offset + 26);
  const dataOffset = offset + 30 + localNameLength + u16(offset + 28);
  if (
    dataOffset + compressedSize > start ||
    strFromU8(bytes.subarray(offset + 30, offset + 30 + localNameLength)) !== name
  )
    fail("invalidArchive");
  return {
    next,
    entry: {
      name,
      size,
      compressedSize,
      method,
      crc: u32(position + 16),
      offset: dataOffset,
    } satisfies ArchiveEntry,
  };
}

/** Validate directory metadata before any decompression; ZIP64/multi-volume are unsupported. */
function archiveEntries(bytes: Uint8Array): ArchiveEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const { count, start, end } = locateDirectory(bytes, view);
  const entries: ArchiveEntry[] = [];
  const names = new Set<string>();
  let position = start;
  let expanded = 0;
  let textBytes = 0;
  for (let index = 0; index < count; index++) {
    const { next, entry } = readDirectoryEntry(bytes, view, position, end, start);
    const canonical = entry.name.normalize("NFC").toLowerCase();
    if (names.has(canonical)) fail("unsafeArchive");
    names.add(canonical);
    expanded += entry.size;
    if (expanded > ARCHIVE_MAX_EXPANDED_BYTES) fail("archiveTooLarge");
    if (isTextFile(entry.name)) {
      textBytes += entry.size;
      if (entry.size > ENTRY_MAX_TEXT_BYTES || textBytes > ARCHIVE_MAX_TEXT_BYTES)
        fail("archiveTooLarge");
    }
    entries.push(entry);
    position = next;
  }
  if (position !== end) fail("invalidArchive");
  return entries;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Small compressed chunks cap transient output; actual byte counts and CRC must match declarations. */
function expandEntry(bytes: Uint8Array, entry: ArchiveEntry): Uint8Array {
  const compressed = bytes.subarray(entry.offset, entry.offset + entry.compressedSize);
  let output: Uint8Array;
  if (entry.method === 0) output = compressed;
  else if (entry.method === 8) {
    output = new Uint8Array(entry.size);
    let written = 0;
    const decoder = new Inflate((chunk) => {
      if (written + chunk.length > entry.size) fail("archiveTooLarge");
      output.set(chunk, written);
      written += chunk.length;
    });
    for (let at = 0; at < compressed.length; at += 256)
      decoder.push(compressed.subarray(at, at + 256), at + 256 >= compressed.length);
    if (written !== entry.size) fail("invalidArchive");
  } else fail("invalidArchive");
  if (output.length !== entry.size || crc32(output) !== entry.crc) fail("invalidArchive");
  return output;
}

function readArchive(bytes: Uint8Array, source: ConversationSource): ConversationFileResult {
  const entries = archiveEntries(bytes);
  const conversations: HandoffConversation[] = [];
  let omittedConversations = 0;
  let ignoredFiles = 0;
  for (const [index, entry] of entries.entries()) {
    if (
      !isTextFile(entry.name) ||
      (!/\.json$/i.test(entry.name) && !/(chat|conversation|transcript)/i.test(entry.name))
    ) {
      if (!entry.name.endsWith("/")) ignoredFiles++;
      continue;
    }
    const parsed = parseConversationInput(
      strFromU8(expandEntry(bytes, entry)).replace(/^\uFEFF/, ""),
      source,
    );
    if (parsed.status !== "ready") {
      if (parsed.code === "unsupported" || parsed.code === "empty") {
        ignoredFiles++;
        continue;
      }
      return parsed;
    }
    omittedConversations += parsed.omittedConversations;
    for (const row of parsed.conversations)
      conversations.push({ ...row, id: `${index}:${row.id}` });
    if (conversations.length > CONVERSATION_LIST_MAX)
      return { status: "invalid", code: "tooLarge" };
  }
  return conversations.length
    ? {
        status: "ready",
        parsed: { status: "ready", conversations, omittedConversations },
        ignoredFiles,
      }
    : { status: "invalid", code: "unsupportedFile" };
}

export function readConversationExport(
  bytes: Uint8Array,
  fileName: string,
  source: ConversationSource,
): ConversationFileResult {
  if (bytes.byteLength > CONVERSATION_FILE_MAX_BYTES)
    return { status: "invalid", code: "fileTooLarge" };
  try {
    if (/\.zip$/i.test(fileName)) return readArchive(bytes, source);
    if (!isTextFile(fileName)) return { status: "invalid", code: "unsupportedFile" };
    const parsed = parseConversationInput(strFromU8(bytes).replace(/^\uFEFF/, ""), source);
    return parsed.status === "ready" ? { status: "ready", parsed, ignoredFiles: 0 } : parsed;
  } catch (error) {
    return {
      status: "invalid",
      code: error instanceof IntakeError ? error.code : "invalidArchive",
    };
  }
}
