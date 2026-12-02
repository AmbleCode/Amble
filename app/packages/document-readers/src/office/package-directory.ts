import { OfficeReadError, OFFICE_LIMITS as limits } from "./model.js";
export interface ZipEntry {
  name: string;
  offset: number;
  size: number;
  compressed: number;
  crc: number;
  method: number;
}
function invalid(): never {
  throw new OfficeReadError("OFFICE_INVALID");
}
function bounded(value: number, max: number) {
  if (value > max) throw new OfficeReadError("OFFICE_LIMIT");
}
function checkName(name: string, names: Set<string>) {
  const unsafe = [...name].some((char) => char.charCodeAt(0) < 32 || char === "\\");
  if (
    !name ||
    unsafe ||
    name.startsWith("/") ||
    name.includes(":") ||
    name.split("/").some((p) => p === ".." || p === ".") ||
    names.has(name)
  )
    invalid();
  names.add(name);
}
function localData(
  bytes: Uint8Array,
  view: DataView,
  local: number,
  directory: number,
  name: string,
  flags: number,
  method: number,
  compressed: number,
) {
  if (
    local + 30 > directory ||
    view.getUint32(local, true) !== 0x04034b50 ||
    view.getUint16(local + 6, true) !== flags ||
    view.getUint16(local + 8, true) !== method
  )
    invalid();
  const length = view.getUint16(local + 26, true),
    offset = local + 30 + length + view.getUint16(local + 28, true);
  if (
    offset + compressed > directory ||
    new TextDecoder("utf-8", { fatal: true }).decode(
      bytes.subarray(local + 30, local + 30 + length),
    ) !== name
  )
    invalid();
  return offset;
}
function entry(
  bytes: Uint8Array,
  view: DataView,
  cursor: number,
  end: number,
  directory: number,
  names: Set<string>,
) {
  if (cursor + 46 > end || view.getUint32(cursor, true) !== 0x02014b50) invalid();
  const flags = view.getUint16(cursor + 8, true),
    method = view.getUint16(cursor + 10, true);
  if (flags & 0x41) throw new OfficeReadError("OFFICE_ENCRYPTED");
  if (method !== 0 && method !== 8) invalid();
  const compressed = view.getUint32(cursor + 20, true),
    size = view.getUint32(cursor + 24, true);
  bounded(size, limits.memberBytes);
  const length = view.getUint16(cursor + 28, true),
    next =
      cursor + 46 + length + view.getUint16(cursor + 30, true) + view.getUint16(cursor + 32, true);
  if (next > end || view.getUint16(cursor + 34, true)) invalid();
  const name = new TextDecoder("utf-8", { fatal: true }).decode(
    bytes.subarray(cursor + 46, cursor + 46 + length),
  );
  checkName(name, names);
  const offset = localData(
    bytes,
    view,
    view.getUint32(cursor + 42, true),
    directory,
    name,
    flags,
    method,
    compressed,
  );
  return {
    data: {
      name,
      offset,
      size,
      compressed,
      crc: view.getUint32(cursor + 16, true),
      method,
    },
    next,
  };
}
export function officeZipDirectory(bytes: Uint8Array): ZipEntry[] {
  bounded(bytes.length, limits.compressedBytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (
      view.getUint32(i, true) === 0x06054b50 &&
      i + 22 + view.getUint16(i + 20, true) === bytes.length
    ) {
      end = i;
      break;
    }
  }
  if (end < 0) invalid();
  if (
    view.getUint16(end + 4, true) ||
    view.getUint16(end + 6, true) ||
    view.getUint16(end + 8, true) !== view.getUint16(end + 10, true)
  )
    invalid();
  const count = view.getUint16(end + 10, true),
    directory = view.getUint32(end + 16, true);
  bounded(count, limits.members);
  if (directory + view.getUint32(end + 12, true) !== end) invalid();
  const names = new Set<string>(),
    entries: ZipEntry[] = [];
  let cursor = directory,
    total = 0;
  for (let i = 0; i < count; i++) {
    const result = entry(bytes, view, cursor, end, directory, names);
    bounded((total += result.data.size), limits.expandedBytes);
    entries.push(result.data);
    cursor = result.next;
  }
  if (cursor !== end) invalid();
  return entries;
}
