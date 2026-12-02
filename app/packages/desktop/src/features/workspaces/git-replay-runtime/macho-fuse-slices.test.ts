import { mkdtemp, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import { parseMachOFuseContainer, readMachOFuseSlices } from "./macho-fuse-slices.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
function thin(cpu: number, subtype: number) {
  const bytes = Buffer.alloc(64);
  bytes.writeUInt32LE(0xfeedfacf, 0);
  bytes.writeUInt32LE(cpu, 4);
  bytes.writeUInt32LE(subtype, 8);
  bytes.writeUInt32LE(6, 12);
  bytes.writeUInt32LE(1, 16);
  bytes.writeUInt32LE(16, 20);
  bytes.writeUInt32LE(0x2a, 32);
  bytes.writeUInt32LE(16, 36);
  return bytes;
}
function fat(wide = false) {
  const entrySize = wide ? 32 : 20;
  const first = wide ? 80 : 64;
  const second = first + 64;
  const bytes = Buffer.alloc(second + 64);
  bytes.writeUInt32BE(wide ? 0xcafebabf : 0xcafebabe, 0);
  bytes.writeUInt32BE(2, 4);
  for (const index of [0, 1]) {
    const at = 8 + index * entrySize;
    const cpu = index === 0 ? 0x01000007 : 0x0100000c;
    const subtype = index === 0 ? 3 : 0;
    const offset = index === 0 ? first : second;
    bytes.writeUInt32BE(cpu, at);
    bytes.writeUInt32BE(subtype, at + 4);
    if (wide) {
      bytes.writeBigUInt64BE(BigInt(offset), at + 8);
      bytes.writeBigUInt64BE(64n, at + 16);
    } else {
      bytes.writeUInt32BE(offset, at + 8);
      bytes.writeUInt32BE(64, at + 12);
    }
    bytes.writeUInt32BE(4, at + (wide ? 24 : 16));
    thin(cpu, subtype).copy(bytes, offset);
  }
  return { bytes, first, second, entrySize };
}
async function read(bytes: Buffer) {
  const root = await mkdtemp(path.join(os.tmpdir(), "replay-macho-test-"));
  roots.push(root);
  const file = path.join(root, "snapshot.bin");
  await writeFile(file, bytes);
  return readMachOFuseSlices(file, new AbortController().signal);
}

describe("bounded Apple Mach-O fuse slice framing", () => {
  it.each([false, true])(
    "validates x64 and arm64 offsets/header identity (fat64: %s)",
    async (wide) => {
      const { bytes, first, second } = fat(wide);
      expect(await read(bytes)).toEqual([
        { offset: first, size: 64, cpuType: 0x01000007, cpuSubtype: 3 },
        { offset: second, size: 64, cpuType: 0x0100000c, cpuSubtype: 0 },
      ]);
    },
  );
  it("admits a framed thin arm64 image", async () => {
    expect(await read(thin(0x0100000c, 0))).toEqual([
      { offset: 0, size: 64, cpuType: 0x0100000c, cpuSubtype: 0 },
    ]);
  });
  it.each([
    "count",
    "overlap",
    "table",
    "alignment",
    "unknown-cpu",
    "duplicate",
    "range",
    "swapped",
  ])("denies malformed fat %s before slicing", (failure) => {
    const { bytes, first } = fat();
    if (failure === "count") bytes.writeUInt32BE(17, 4);
    if (failure === "overlap") bytes.writeUInt32BE(first, 36);
    if (failure === "table") bytes.writeUInt32BE(16, 16);
    if (failure === "alignment") bytes.writeUInt32BE(31, 24);
    if (failure === "unknown-cpu") bytes.writeUInt32BE(7, 8);
    if (failure === "duplicate") {
      bytes.writeUInt32BE(0x01000007, 28);
      bytes.writeUInt32BE(3, 32);
    }
    if (failure === "range") bytes.writeUInt32BE(0xffffffff, 20);
    if (failure === "swapped") bytes.writeUInt32BE(0xbebafeca, 0);
    expect(() => parseMachOFuseContainer(bytes, bytes.length)).toThrow(
      "GIT_TOOLS_EDITOR_RUNTIME_DENIED",
    );
  });
  it.each(["overflow", "reserved"])("denies fat64 %s", (failure) => {
    const { bytes } = fat(true);
    if (failure === "overflow") bytes.writeBigUInt64BE(1n << 63n, 16);
    if (failure === "reserved") bytes.writeUInt32BE(1, 36);
    expect(() => parseMachOFuseContainer(bytes, bytes.length)).toThrow();
  });
  it.each(["cpu-mismatch", "padding", "commands", "thin-magic", "thin-reserved"])(
    "denies actual snapshot %s",
    async (failure) => {
      const { bytes, first } = fat();
      if (failure === "cpu-mismatch") bytes.writeUInt32LE(0x0100000c, first + 4);
      if (failure === "padding") bytes[48] = 1;
      if (failure === "commands") bytes.writeUInt32LE(24, first + 36);
      if (failure === "thin-magic") bytes.writeUInt32LE(0, first);
      if (failure === "thin-reserved") bytes.writeUInt32LE(1, first + 28);
      await expect(read(bytes)).rejects.toThrow("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
    },
  );
});
