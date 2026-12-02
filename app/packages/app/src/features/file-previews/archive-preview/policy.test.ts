import { expect, test } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { archiveTree, openZip, previewArchiveMember } from "./model";
import { equivalentReaderBytes } from "./reader-source";
import { pngFixture } from "./fixtures";
import { validateNativeResult } from "./bridge-response";
function withUnixMode(mode: number, name = "special.txt") {
  const bytes = zipSync({ [name]: strToU8("data") });
  const view = new DataView(bytes.buffer);
  const directory = view.getUint32(bytes.length - 6, true);
  view.setUint16(directory + 4, 0x0314, true);
  view.setUint32(directory + 38, mode << 16, true);
  return bytes;
}
test.each([0x1000, 0x2000, 0x6000, 0xc000])(
  "AE-04 denies ZIP Unix special type %s",
  async (mode) => {
    await expect(openZip(withUnixMode(mode))).rejects.toMatchObject({
      code: "ARCHIVE_SPECIAL_TYPE",
    });
  },
);
test("AE-04 accepts untyped/regular files and denies inconsistent directory types", async () => {
  expect((await openZip(withUnixMode(0))).members).toHaveLength(1);
  expect((await openZip(withUnixMode(0x8000))).members).toHaveLength(1);
  await expect(openZip(withUnixMode(0x4000))).rejects.toMatchObject({
    code: "ARCHIVE_SPECIAL_TYPE",
  });
  await expect(openZip(withUnixMode(0x8000, "folder/"))).rejects.toMatchObject({
    code: "ARCHIVE_SPECIAL_TYPE",
  });
});
test.each([{ names: ["a", "a/b.txt"] }, { names: ["a/b.txt", "a"] }])(
  "AE-05 denies file/ancestor collision in either ordering",
  async ({ names }) => {
    await expect(
      openZip(zipSync(Object.fromEntries(names.map((name) => [name, strToU8("text")])))),
    ).rejects.toMatchObject({ code: "ARCHIVE_PATH_COLLISION" });
    const members = names.map((path) => ({
      path,
      directory: false,
      size: 4,
      read: async () => strToU8("text"),
    }));
    expect(() => archiveTree(members)).toThrow("conflicts with a folder path");
  },
);
test("AE-03 previews a valid static PNG, denies animated PNG and invalid chunk/end structure", async () => {
  const preview = async (bytes: Uint8Array) =>
    previewArchiveMember((await openZip(zipSync({ "pixel.png": bytes }))).members[0]);
  expect(await preview(pngFixture())).toMatchObject({ kind: "image" });
  await expect(preview(pngFixture(true))).rejects.toMatchObject({
    code: "ARCHIVE_IMAGE_ANIMATION",
  });
  await expect(preview(pngFixture().subarray(0, 33))).rejects.toMatchObject({
    code: "ARCHIVE_IMAGE_INVALID",
  });
  const corrupt = pngFixture();
  corrupt[corrupt.length - 1] ^= 1;
  await expect(preview(corrupt)).rejects.toMatchObject({ code: "ARCHIVE_IMAGE_INVALID" });
});
test("AE-01 distinguishes equivalent fresh buffers from changed bytes", () => {
  const bytes = strToU8("same");
  expect(equivalentReaderBytes(bytes, bytes.slice())).toBe(true);
  expect(equivalentReaderBytes(bytes, strToU8("changed"))).toBe(false);
});
test("bridge defense denies duplicates, wrong selection lengths, listing payloads and invalid timestamps", () => {
  const member = { path: "text.txt", directory: false, size: 2 };
  const base = { id: 1, ok: true, members: [member] };
  expect(validateNativeResult({ ...base, selected: "aGk=" }, "text.txt").selected).toEqual(
    strToU8("hi"),
  );
  expect(() => validateNativeResult({ ...base, members: [member, member] })).toThrow("duplicate");
  expect(() => validateNativeResult({ ...base, selected: "aGk=" })).toThrow("unexpected selected");
  expect(() => validateNativeResult({ ...base, selected: "aGk=" }, "missing.txt")).toThrow(
    "invalid selected",
  );
  expect(() => validateNativeResult({ ...base, selected: "aA==" }, "text.txt")).toThrow(
    "inconsistent decoded",
  );
  expect(() => validateNativeResult({ ...base, members: [{ ...member, modified: 20 }] })).toThrow(
    "invalid member timestamps",
  );
});
