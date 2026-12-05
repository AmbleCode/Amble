import { constants } from "node:fs";
import { open, type FileHandle } from "node:fs/promises";
import { assertLive, PHYSICAL_LIMIT } from "./artifact-io.js";

// Format facts from Apple's fat.h, loader.h and mach/machine.h; independent
// bounded decoder, not copied Apple implementation. Sources are in the record.
const FAT32 = 0xcafebabe;
const FAT64 = 0xcafebabf;
const MACH64_BE = 0xfeedfacf;
const MACH64_LE = 0xcffaedfe;
const X64 = 0x01000007;
const ARM64 = 0x0100000c;
const MAX_ARCHES = 16;
const MAX_COMMANDS = 4096;
const MAX_COMMAND_BYTES = 1024 * 1024;

export interface MachOFuseSlice {
  offset: number;
  size: number;
  cpuType?: number;
  cpuSubtype?: number;
}

function deny(): never {
  throw new Error("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
}
function architecture(cpuType: number, subtype: number): boolean {
  const baseSubtype = subtype & 0x00ffffff;
  return (
    (cpuType === X64 && [3, 8].includes(baseSubtype)) ||
    (cpuType === ARM64 && [0, 1, 2].includes(baseSubtype))
  );
}

/** Apple writes the fat container structures big-endian on disk. */
export function parseMachOFuseContainer(
  header: Buffer,
  fileSize: number,
): {
  tableEnd: number;
  slices: MachOFuseSlice[];
} {
  if (
    !Number.isSafeInteger(fileSize) ||
    fileSize < 32 ||
    fileSize > PHYSICAL_LIMIT ||
    header.length < 8
  )
    deny();
  const magic = header.readUInt32BE(0);
  if (magic === MACH64_BE || magic === MACH64_LE) {
    return { tableEnd: 0, slices: [{ offset: 0, size: fileSize }] };
  }
  // CIGAM constants describe swapped host interpretation, not another permitted
  // on-disk endian encoding. Unknown/non-Mach-O containers are unavailable.
  if (magic !== FAT32 && magic !== FAT64) deny();
  const count = header.readUInt32BE(4);
  if (count < 1 || count > MAX_ARCHES) deny();
  const entrySize = magic === FAT64 ? 32 : 20;
  const tableEnd = 8 + count * entrySize;
  if (header.length < tableEnd || tableEnd > fileSize) deny();
  const slices: MachOFuseSlice[] = [];
  const identities = new Set<string>();
  for (let index = 0; index < count; index++) {
    const at = 8 + index * entrySize;
    const cpuType = header.readUInt32BE(at);
    const cpuSubtype = header.readUInt32BE(at + 4);
    if (!architecture(cpuType, cpuSubtype)) deny();
    const identity = `${cpuType}:${cpuSubtype}`;
    if (identities.has(identity)) deny();
    identities.add(identity);
    const { offset, size } = fatRange(header, at, magic, tableEnd, fileSize);
    slices.push({ offset: Number(offset), size: Number(size), cpuType, cpuSubtype });
  }
  slices.sort((a, b) => a.offset - b.offset);
  for (let index = 1; index < slices.length; index++) {
    const previous = slices[index - 1]!;
    if (previous.offset + previous.size > slices[index]!.offset) deny();
  }
  return { tableEnd, slices };
}

async function exact(
  handle: FileHandle,
  length: number,
  offset: number,
  signal: AbortSignal,
  deadline: number,
): Promise<Buffer> {
  const bytes = Buffer.alloc(length);
  let filled = 0;
  while (filled < length) {
    assertLive(signal);
    if (performance.now() > deadline) deny();
    const read = await handle.read(bytes, filled, length - filled, offset + filled);
    if (!read.bytesRead) deny();
    filled += read.bytesRead;
  }
  assertLive(signal);
  if (performance.now() > deadline) deny();
  return bytes;
}

async function zeroPadding(
  handle: FileHandle,
  start: number,
  end: number,
  signal: AbortSignal,
  deadline: number,
): Promise<void> {
  for (let offset = start; offset < end; ) {
    const bytes = await exact(handle, Math.min(64 * 1024, end - offset), offset, signal, deadline);
    if (bytes.some((byte) => byte !== 0)) deny();
    offset += bytes.length;
  }
}

/** Validate bounded actual slices before giving any one of them to the fuse reader. */
export async function readMachOFuseSlices(
  snapshot: string,
  signal: AbortSignal,
): Promise<MachOFuseSlice[]> {
  assertLive(signal);
  const handle = await open(snapshot, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  const deadline = performance.now() + 15_000;
  try {
    const before = await handle.stat({ bigint: true });
    if (!before.isFile() || before.size < 32n || before.size > BigInt(PHYSICAL_LIMIT)) deny();
    const size = Number(before.size);
    const head = await exact(handle, Math.min(8 + MAX_ARCHES * 32, size), 0, signal, deadline);
    const container = parseMachOFuseContainer(head, size);
    let previousEnd = container.tableEnd;
    for (const slice of container.slices) {
      if (container.tableEnd)
        await zeroPadding(handle, previousEnd, slice.offset, signal, deadline);
      await validateThinSlice(handle, slice, signal, deadline);
      previousEnd = slice.offset + slice.size;
    }
    if (container.tableEnd) await zeroPadding(handle, previousEnd, size, signal, deadline);
    const after = await handle.stat({ bigint: true });
    if (
      [before.dev, before.ino, before.size, before.mtimeNs, before.ctimeNs].join(":") !==
      [after.dev, after.ino, after.size, after.mtimeNs, after.ctimeNs].join(":")
    )
      deny();
    assertLive(signal);
    return container.slices;
  } finally {
    await handle.close();
  }
}

function fatRange(header: Buffer, at: number, magic: number, tableEnd: number, fileSize: number) {
  const offset =
    magic === FAT64 ? header.readBigUInt64BE(at + 8) : BigInt(header.readUInt32BE(at + 8));
  const size =
    magic === FAT64 ? header.readBigUInt64BE(at + 16) : BigInt(header.readUInt32BE(at + 12));
  const alignment = header.readUInt32BE(at + (magic === FAT64 ? 24 : 16));
  if (
    alignment > (magic === FAT64 ? 63 : 31) ||
    (magic === FAT64 && header.readUInt32BE(at + 28) !== 0) ||
    offset < BigInt(tableEnd) ||
    size < 32n ||
    offset + size > BigInt(fileSize) ||
    offset % (1n << BigInt(alignment)) !== 0n
  )
    deny();

  return { offset, size };
}

async function validateThinSlice(
  handle: FileHandle,
  slice: MachOFuseSlice,
  signal: AbortSignal,
  deadline: number,
): Promise<void> {
  const header = await exact(handle, 32, slice.offset, signal, deadline);
  const magic = header.readUInt32BE(0);
  if (magic !== MACH64_BE && magic !== MACH64_LE) deny();
  const uint = (offset: number) =>
    magic === MACH64_LE ? header.readUInt32LE(offset) : header.readUInt32BE(offset);
  const cpuType = uint(4);
  const cpuSubtype = uint(8);
  const commandCount = uint(16);
  const commandBytes = uint(20);
  if (
    !architecture(cpuType, cpuSubtype) ||
    (slice.cpuType !== undefined && slice.cpuType !== cpuType) ||
    (slice.cpuSubtype !== undefined && slice.cpuSubtype !== cpuSubtype) ||
    ![2, 6].includes(uint(12)) ||
    uint(28) !== 0 ||
    commandCount < 1 ||
    commandCount > MAX_COMMANDS ||
    commandBytes < commandCount * 8 ||
    commandBytes > MAX_COMMAND_BYTES ||
    commandBytes > slice.size - 32
  )
    deny();
  await validateLoadCommands(
    handle,
    slice.offset + 32,
    commandBytes,
    commandCount,
    magic,
    signal,
    deadline,
  );
  slice.cpuType = cpuType;
  slice.cpuSubtype = cpuSubtype;
}
async function validateLoadCommands(
  handle: FileHandle,
  start: number,
  commandBytes: number,
  commandCount: number,
  magic: number,
  signal: AbortSignal,
  deadline: number,
): Promise<void> {
  // Validate load-command framing without executing or interpreting commands.
  let at = start;
  const end = at + commandBytes;
  for (let command = 0; command < commandCount; command++) {
    if (end - at < 8) deny();
    const bytes = await exact(handle, 8, at, signal, deadline);
    const length = magic === MACH64_LE ? bytes.readUInt32LE(4) : bytes.readUInt32BE(4);
    if (length < 8 || length % 8 !== 0 || length > end - at) deny();
    at += length;
  }
  if (at !== end) deny();
}
