export const ARCHIVE_LIMITS = {
  input: 16 * 1024 * 1024,
  expanded: 64 * 1024 * 1024,
  members: 2000,
  member: 16 * 1024 * 1024,
  text: 256 * 1024,
  image: 4 * 1024 * 1024,
} as const;
export class ArchiveError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export function refuse(code: string, message: string): never {
  throw new ArchiveError(code, message);
}
function hasPathControls(value: string) {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });
}
export function safeArchivePath(path: string): string {
  const parts = path.replace(/\/$/, "").split("/");
  if (
    !path ||
    path.length > 1024 ||
    parts.length > 32 ||
    path.includes("\\") ||
    path.includes(":") ||
    hasPathControls(path) ||
    path.startsWith("/") ||
    parts.some((p) => p === ".." || p === "." || !p)
  )
    refuse("ARCHIVE_UNSAFE_PATH", "The archive contains an unsafe member path.");
  return path.replace(/\/$/, "");
}
export interface ArchiveMember {
  path: string;
  directory: boolean;
  size: number;
  compressedSize?: number;
  modified?: string;
  read(): Promise<Uint8Array>;
}
export interface ArchiveModel {
  format: string;
  members: ArchiveMember[];
  expandedSize: number;
}
/** Exact paths alone are insufficient: a regular file cannot also own child paths. */
export class ArchivePathRegistry {
  private paths = new Map<string, boolean>();
  private ancestors = new Set<string>();
  add(path: string, directory: boolean) {
    if (this.paths.has(path))
      refuse("ARCHIVE_DUPLICATE_PATH", "The archive contains duplicate member paths.");
    if (!directory && this.ancestors.has(path))
      refuse("ARCHIVE_PATH_COLLISION", "An archive file conflicts with a folder path.");
    const parts = path.split("/");
    for (let count = 1; count < parts.length; count++) {
      const ancestor = parts.slice(0, count).join("/");
      if (this.paths.get(ancestor) === false)
        refuse("ARCHIVE_PATH_COLLISION", "An archive file conflicts with a folder path.");
      this.ancestors.add(ancestor);
    }
    this.paths.set(path, directory);
  }
}
export function crc32(bytes: Uint8Array): number {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let n = 0; n < 8; n++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ -1) >>> 0;
}
const decoder = new TextDecoder("utf-8", { fatal: true });
export function decodeArchiveText(bytes: Uint8Array, limit: number = ARCHIVE_LIMITS.text): string {
  if (bytes.length > limit) refuse("ARCHIVE_TEXT_LIMIT", "This text exceeds the preview limit.");
  try {
    const text = decoder.decode(bytes);
    if (text.includes("\0")) throw new Error();
    return text;
  } catch {
    return refuse("ARCHIVE_TEXT_ENCODING", "This member is not readable UTF-8 text.");
  }
}
export async function inflateBounded(
  data: Uint8Array,
  maximum: number,
  gzip = false,
): Promise<Uint8Array> {
  const { Inflate, Gunzip } = await import("fflate");
  const chunks: Uint8Array[] = [];
  let total = 0;
  const stream = new (gzip ? Gunzip : Inflate)((chunk: Uint8Array) => {
    total += chunk.length;
    if (total > maximum)
      refuse("ARCHIVE_EXPANSION_LIMIT", "The expanded archive exceeds the preview limit.");
    chunks.push(chunk);
  });
  try {
    for (let i = 0; i < data.length; i += 64)
      stream.push(data.subarray(i, i + 64), i + 64 >= data.length);
  } catch (e) {
    if (e instanceof ArchiveError) throw e;
    refuse("ARCHIVE_MALFORMED", "The compressed archive is malformed.");
  }
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}
export function view(bytes: Uint8Array) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}
export function range(bytes: Uint8Array, offset: number, size: number) {
  if (
    !Number.isSafeInteger(offset) ||
    !Number.isSafeInteger(size) ||
    offset < 0 ||
    size < 0 ||
    offset + size > bytes.length
  )
    refuse("ARCHIVE_MALFORMED", "The archive is incomplete or malformed.");
  return bytes.subarray(offset, offset + size);
}
