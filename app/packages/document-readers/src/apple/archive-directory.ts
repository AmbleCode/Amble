import { APPLE_MAX_EXPANDED_BYTES, ApplePreviewError } from "./errors.js";
interface DirectoryContext {
  bytes: Uint8Array;
  view: DataView;
  end: number;
  start: number;
}
interface MemberHeader {
  offset: number;
  name: string;
  length: number;
  flags: number;
  method: number;
}
function directoryContext(bytes: Uint8Array): DirectoryContext {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= Math.max(0, bytes.length - 65557) && view.getUint32(end, true) !== 0x06054b50)
    end--;
  if (
    end < 0 ||
    end < bytes.length - 65557 ||
    end + 22 + view.getUint16(end + 20, true) !== bytes.length
  )
    throw new ApplePreviewError("APPLE_LOAD_FAILED");
  const start = view.getUint32(end + 16, true),
    count = view.getUint16(end + 10, true);
  if (
    view.getUint32(end + 4, true) ||
    count !== view.getUint16(end + 8, true) ||
    start + view.getUint32(end + 12, true) !== end
  )
    throw new ApplePreviewError("APPLE_UNSUPPORTED");
  return { bytes, view, end, start };
}
function validateName(name: string, names: Map<string, number>) {
  const controls = Array.from(name).some((character) => character.charCodeAt(0) < 32);
  if (
    !name ||
    name.length > 512 ||
    controls ||
    name.includes("\\") ||
    name.includes(":") ||
    name.startsWith("/") ||
    name.split("/").some((part) => part === ".." || part === ".") ||
    names.has(name)
  )
    throw new ApplePreviewError("APPLE_LOAD_FAILED");
}
function validateLocal(context: DirectoryContext, header: MemberHeader) {
  const { bytes, view, end, start } = context;
  const { offset, name, length, flags, method } = header;
  const local = view.getUint32(offset + 42, true);
  if (local + 30 > start || view.getUint32(local, true) !== 0x04034b50)
    throw new ApplePreviewError("APPLE_LOAD_FAILED");
  if (view.getUint16(local + 6, true) !== flags || view.getUint16(local + 8, true) !== method)
    throw new ApplePreviewError("APPLE_LOAD_FAILED");
  const localLength = view.getUint16(local + 26, true);
  if (
    localLength !== length ||
    local + 30 + localLength > end ||
    !bytes
      .subarray(local + 30, local + 30 + localLength)
      .every((byte, index) => byte === bytes[offset + 46 + index])
  )
    throw new ApplePreviewError("APPLE_LOAD_FAILED");
  const compressedSize = view.getUint32(offset + 20, true);
  const dataStart = local + 30 + localLength + view.getUint16(local + 28, true);
  if (compressedSize === 0xffffffff || dataStart + compressedSize > start)
    throw new ApplePreviewError("APPLE_LOAD_FAILED");
  return name;
}
function readEntry(context: DirectoryContext, offset: number, names: Map<string, number>) {
  const { bytes, view, end } = context;
  if (offset + 46 > end || view.getUint32(offset, true) !== 0x02014b50)
    throw new ApplePreviewError("APPLE_LOAD_FAILED");
  const flags = view.getUint16(offset + 8, true),
    method = view.getUint16(offset + 10, true);
  if (flags & 0x41) throw new ApplePreviewError("APPLE_ENCRYPTED");
  if (method !== 0 && method !== 8) throw new ApplePreviewError("APPLE_UNSUPPORTED");
  const length = view.getUint16(offset + 28, true);
  const next =
    offset + 46 + length + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
  if (next > end) throw new ApplePreviewError("APPLE_LOAD_FAILED");
  const name = new TextDecoder("utf-8", { fatal: true }).decode(
    bytes.subarray(offset + 46, offset + 46 + length),
  );
  validateName(name, names);
  validateLocal(context, { offset, name, length, flags, method });
  return {
    name,
    next,
    size: view.getUint32(offset + 24, true),
    crc: view.getUint32(offset + 16, true),
  };
}
export function readAppleDirectory(
  bytes: Uint8Array,
  budget: { expanded: number; members: number },
) {
  const context = directoryContext(bytes),
    count = context.view.getUint16(context.end + 10, true);
  if (budget.members + count > 2000) throw new ApplePreviewError("APPLE_TOO_LARGE");
  const declarations = new Map<string, number>(),
    checksums = new Map<string, number>();
  let offset = context.start,
    declared = 0;
  for (let index = 0; index < count; index++) {
    const entry = readEntry(context, offset, declarations);
    declared += entry.size;
    if (declared + budget.expanded > APPLE_MAX_EXPANDED_BYTES)
      throw new ApplePreviewError("APPLE_TOO_LARGE");
    declarations.set(entry.name, entry.size);
    checksums.set(entry.name, entry.crc);
    offset = entry.next;
  }
  if (offset !== context.end) throw new ApplePreviewError("APPLE_LOAD_FAILED");
  budget.members += count;
  return { declarations, checksums, count };
}
