import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test } from "vitest";
import { libarchive } from "libarchive-wasm";
import { openLibarchive, scanLibarchive } from "./libarchive-adapter";
import type { ArchiveWasmModule } from "./libarchive-adapter";
import { capArchiveWasm } from "./cap-wasm-memory.mjs";
const require = createRequire(import.meta.url);
const capped = capArchiveWasm(
  readFileSync(require.resolve("libarchive-wasm/dist/libarchive.wasm")),
);
const factory = async () =>
  (await libarchive({
    wasmBinary: capped,
    print: () => undefined,
    printErr: () => undefined,
  })) as ArchiveWasmModule;
const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
test("keeps unknown compressed member sizes unknown for actual libarchive metadata", async () => {
  const bytes = fixture("test_read_format_rar5_stored.rar");
  const model = await openLibarchive(bytes, "book.rar", {
    scan: (input, selected) => scanLibarchive(input, factory, selected),
  });
  expect(model.members[0].size).toBe(
    new TextEncoder().encode("hello libarchive test suite!\n").length,
  );
  expect(model.members[0]).not.toHaveProperty("compressedSize");
});
test("confirms codec runtime versions and a hard 128 MiB exported memory ceiling", async () => {
  const module = await factory();
  const details = module.cwrap("archive_version_details", "string", [])();
  console.log(`ARCHIVE_RUNTIME_VERSION_DETAILS=${details}`);
  expect(details).toContain("libarchive 3.7.7");
  expect(details).toContain("zlib/1.3.1");
  expect(details).toContain("liblzma/5.6.4");
  expect(details).toContain("bz2lib/1.0.8");
  const memory = (
    module as unknown as { asm?: { w?: WebAssembly.Memory }; wasmMemory?: WebAssembly.Memory }
  ).wasmMemory;
  // The Emscripten module does not expose its memory object; inspect the capped module independently.
  const compiled = new WebAssembly.Module(new Uint8Array(capped).buffer);
  const imports: Record<string, Record<string, (...args: unknown[]) => number>> = {};
  for (const descriptor of WebAssembly.Module.imports(compiled)) {
    imports[descriptor.module] ??= {};
    imports[descriptor.module][descriptor.name] = () => 0;
  }
  const instance = new WebAssembly.Instance(compiled, imports);
  const exportedMemory = Object.values(instance.exports).find(
    (value) => value instanceof WebAssembly.Memory,
  ) as WebAssembly.Memory;
  exportedMemory.grow(2048 - exportedMemory.buffer.byteLength / 65536);
  expect(exportedMemory.buffer.byteLength).toBe(128 * 1024 * 1024);
  expect(() => exportedMemory.grow(1)).toThrow();
  expect(memory).toBeUndefined();
});
test.each([
  "test_read_format_rar5_stored.rar",
  "test_read_format_rar5_compressed.rar",
  "test_read_format_rar_subblock.rar",
  "test_read_format_7zip_lzma1.7z",
])("lists and decodes actual %s fixture", async (name) => {
  const bytes = fixture(name),
    listing = await scanLibarchive(bytes, factory);
  expect(listing.members.length).toBeGreaterThan(0);
  const member = listing.members.find((m) => !m.directory)!;
  const decoded = await scanLibarchive(bytes, factory, member.path);
  expect(decoded.selected?.length).toBe(member.size);
  if (name.includes("stored"))
    expect(new TextDecoder().decode(decoded.selected)).toBe("hello libarchive test suite!\n");
});
test.each(["test_read_format_rar4_encrypted.rar", "test_read_format_7zip_encryption_header.7z"])(
  "denies actual encrypted %s fixture",
  async (name) => {
    await expect(scanLibarchive(fixture(name), factory)).rejects.toMatchObject({
      code: "ARCHIVE_ENCRYPTED",
    });
  },
);
test("rejects malformed/truncated libarchive inputs and link-bearing RAR", async () => {
  await expect(scanLibarchive(new Uint8Array([1, 2, 3]), factory)).rejects.toMatchObject({
    code: "ARCHIVE_MALFORMED",
  });
  const bytes = fixture("test_read_format_rar5_compressed.rar");
  await expect(scanLibarchive(bytes.subarray(0, bytes.length / 2), factory)).rejects.toMatchObject({
    code: "ARCHIVE_MALFORMED",
  });
  await expect(scanLibarchive(fixture("test_read_format_rar.rar"), factory)).rejects.toMatchObject({
    code: "ARCHIVE_LINK",
  });
});
test("hash-gated WASM modification rejects changed original bytes", () => {
  const changed = new Uint8Array(
    readFileSync(require.resolve("libarchive-wasm/dist/libarchive.wasm")),
  );
  changed[10] ^= 1;
  expect(() => capArchiveWasm(changed)).toThrow("Unexpected libarchive-wasm input hash");
});
