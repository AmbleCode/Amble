import { describe, expect, test } from "vitest";
import { gzipSync, strToU8, zipSync } from "fflate";
import {
  ARCHIVE_LIMITS,
  archiveTree,
  openArchive,
  openTar,
  openZip,
  previewArchiveMember,
  safeArchivePath,
} from "./model";
import { tarFixture } from "./fixtures";

describe("bounded archive reader", () => {
  test("lists a ZIP tree and previews only a selected inert text member", async () => {
    const model = await openZip(
      zipSync({
        "notes/readme.html": strToU8('<script>run()</script><img src="https://evil.test/pixel">'),
        "notes/data.json": strToU8('{"a":1}'),
      }),
    );
    expect(model.members).toHaveLength(2);
    expect(archiveTree(model.members, "readme").map((r) => [r.path, r.depth])).toEqual([
      ["notes", 0],
      ["notes/readme.html", 1],
    ]);
    expect(await previewArchiveMember(model.members[0])).toEqual({
      kind: "text",
      text: '<script>run()</script><img src="https://evil.test/pixel">',
    });
  });
  test("reads regular USTAR and GZIP/TAR.GZ fixtures without extraction writes", async () => {
    const tar = tarFixture();
    expect(openTar(tar).members[0].path).toBe("notes/readme.txt");
    expect((await openArchive(gzipSync(tar), "notes.tar.gz")).format).toBe("TAR.GZ");
    const gzip = await openArchive(gzipSync(strToU8("hello")), "hello.txt.gz");
    expect(await previewArchiveMember(gzip.members[0])).toEqual({ kind: "text", text: "hello" });
  });
  test("reads bounded PAX path and GNU long-name headers but rejects traversal metadata", () => {
    const path = "notes/long-readable-name.txt";
    let record = ` path=${path}\n`;
    let length = record.length + 2;
    while (`${length}${record}`.length !== length) length = `${length}${record}`.length;
    record = `${length}${record}`;
    const pax = tarFixture("PaxHeader", record, "x"),
      file = tarFixture("short.txt", "hello");
    const combine = (first: Uint8Array) => {
      const result = new Uint8Array(first.length + file.length - 1024);
      result.set(first.subarray(0, first.length - 1024));
      result.set(file, first.length - 1024);
      return result;
    };
    expect(openTar(combine(pax)).members[0].path).toBe(path);
    expect(openTar(combine(tarFixture("LongLink", path + "\0", "L"))).members[0].path).toBe(path);
    expect(() => openTar(combine(tarFixture("LongLink", "../../secret.txt\0", "L")))).toThrow(
      "unsafe member path",
    );
  });
  test.each([
    "../../secret.txt",
    "/root.txt",
    "C:/root.txt",
    "folder\\file.txt",
    "folder/../file.txt",
    "folder//file.txt",
    "folder//",
    "folder/./file.txt",
    "bad\0.txt",
  ])("denies unsafe path %s", (path) => {
    expect(() => safeArchivePath(path)).toThrow("unsafe member path");
  });
  test("denies unsafe ZIP and TAR member paths and TAR links", async () => {
    await expect(openZip(zipSync({ "../../outside.txt": strToU8("no") }))).rejects.toMatchObject({
      code: "ARCHIVE_UNSAFE_PATH",
    });
    expect(() => openTar(tarFixture("../../outside.txt"))).toThrow("unsafe member path");
    expect(() => openTar(tarFixture("link", "", "2"))).toThrow("links, special files");
  });
  test("denies encrypted ZIP before decompression", async () => {
    const bytes = zipSync({ "a.txt": strToU8("hello") });
    const v = new DataView(bytes.buffer);
    v.setUint16(6, v.getUint16(6, true) | 1, true);
    for (let i = 0; i < bytes.length - 46; i++)
      if (v.getUint32(i, true) === 0x02014b50)
        v.setUint16(i + 8, v.getUint16(i + 8, true) | 1, true);
    await expect(openZip(bytes)).rejects.toMatchObject({ code: "ARCHIVE_ENCRYPTED" });
  });
  test("denies oversized declared expansion, member count and compressed input", async () => {
    const bytes = zipSync({ "a.txt": strToU8("hi") }),
      v = new DataView(bytes.buffer);
    const end = bytes.length - 22;
    v.setUint16(end + 8, 2001, true);
    v.setUint16(end + 10, 2001, true);
    await expect(openZip(bytes)).rejects.toMatchObject({ code: "ARCHIVE_MEMBER_LIMIT" });
    v.setUint16(end + 8, 1, true);
    v.setUint16(end + 10, 1, true);
    const central = v.getUint32(end + 16, true);
    v.setUint32(central + 24, ARCHIVE_LIMITS.member + 1, true);
    await expect(openZip(bytes)).rejects.toMatchObject({ code: "ARCHIVE_EXPANSION_LIMIT" });
    await expect(openZip(new Uint8Array(ARCHIVE_LIMITS.input + 1))).rejects.toMatchObject({
      code: "ARCHIVE_INPUT_LIMIT",
    });
  });
  test("catches forged small expansion rather than trusting ZIP metadata", async () => {
    const bytes = zipSync({ "large.txt": strToU8("a".repeat(200000)) }),
      v = new DataView(bytes.buffer);
    const central = v.getUint32(bytes.length - 6, true);
    v.setUint32(central + 24, 5, true);
    v.setUint32(22, 5, true);
    const archive = await openZip(bytes);
    await expect(archive.members[0].read()).rejects.toMatchObject({
      code: "ARCHIVE_EXPANSION_LIMIT",
    });
  });
  test("checks selected ZIP CRC, TAR checksum and GZIP checksum", async () => {
    const bytes = zipSync({ "a.txt": strToU8("hello") }, { level: 0 });
    bytes[35] ^= 1;
    await expect((await openZip(bytes)).members[0].read()).rejects.toMatchObject({
      code: "ARCHIVE_INTEGRITY",
    });
    const tar = tarFixture();
    tar[0] ^= 1;
    expect(() => openTar(tar)).toThrow("integrity check");
    const gzip = gzipSync(strToU8("hello"));
    gzip[gzip.length - 8] ^= 1;
    await expect(openArchive(gzip, "hello.txt.gz")).rejects.toMatchObject({
      code: "ARCHIVE_INTEGRITY",
    });
  });
  test("rejects truncated ZIP/TAR and unsupported binary member previews honestly", async () => {
    await expect(openZip(new Uint8Array([80, 75]))).rejects.toMatchObject({
      code: "ARCHIVE_MALFORMED",
    });
    expect(() => openTar(tarFixture().subarray(0, 600))).toThrow("incomplete");
    await expect(
      previewArchiveMember((await openZip(zipSync({ "a.exe": strToU8("MZ") }))).members[0]),
    ).rejects.toMatchObject({ code: "ARCHIVE_MEMBER_TYPE" });
  });
  test("denies oversized text and unsafe raster dimensions before rendering", async () => {
    const model = await openZip(zipSync({ "a.txt": new Uint8Array(ARCHIVE_LIMITS.text + 1) }));
    await expect(previewArchiveMember(model.members[0])).rejects.toMatchObject({
      code: "ARCHIVE_PREVIEW_LIMIT",
    });
    const png = new Uint8Array(33);
    png.set([137, 80, 78, 71, 13, 10, 26, 10]);
    png.set(strToU8("IHDR"), 12);
    const v = new DataView(png.buffer);
    v.setUint32(16, 100000);
    v.setUint32(20, 100000);
    await expect(
      previewArchiveMember((await openZip(zipSync({ "a.png": png }))).members[0]),
    ).rejects.toMatchObject({ code: "ARCHIVE_IMAGE_LIMIT" });
  });
  test.each(["book.7z", "book.rar"])(
    "reports missing 7Z/RAR runtime precisely (%s)",
    async (name) => {
      const bytes = new Uint8Array(
        name.endsWith("7z") ? [55, 122, 188, 175, 39, 28] : [82, 97, 114, 33, 26, 7],
      );
      await expect(openArchive(bytes, name)).rejects.toMatchObject({
        code: "ARCHIVE_RUNTIME_REQUIRED",
      });
    },
  );
});
