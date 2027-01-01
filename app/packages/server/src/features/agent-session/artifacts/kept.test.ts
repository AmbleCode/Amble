import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { writeUploadedFile } from "../../../server/file-upload/index.js";
import { createTempDir } from "../../../test-utils/temp-dir.js";
import { createKeptFiles } from "./kept.js";

describe("kept files", () => {
  it("keeps a copy of any upload with a note and removes it", async () => {
    const home = await createTempDir("kept-files-");
    const upload = await writeUploadedFile({
      paseoHome: home,
      fileName: "data.bin",
      mimeType: "application/octet-stream",
      bytes: Buffer.from([1, 2, 3]),
    });
    const kept = createKeptFiles(home);

    await kept.add({
      uploadPath: upload.path,
      fileName: "data.bin",
      mimeType: upload.mimeType,
      note: " the good one ",
    });
    await writeFile(upload.path, "changed");

    const [file] = await kept.list();
    expect(file).toMatchObject({ fileName: "data.bin", size: 3, note: "the good one" });
    expect(await readFile(file!.path)).toEqual(Buffer.from([1, 2, 3]));
    await kept.setNote(file!.id, "");
    expect((await kept.list())[0]!.note).toBeUndefined();
    await kept.remove(file!.id);
    expect(await kept.list()).toEqual([]);
    await expect(readFile(file!.path)).rejects.toThrow();
  });

  it("copies nothing from outside the upload store", async () => {
    const home = await createTempDir("kept-files-");
    await writeUploadedFile({
      paseoHome: home,
      fileName: "a.txt",
      mimeType: "text/plain",
      bytes: Buffer.from("a"),
    });
    const outside = path.join(home, "secret.txt");
    await writeFile(outside, "secret");

    await expect(
      createKeptFiles(home).add({
        uploadPath: outside,
        fileName: "secret.txt",
        mimeType: "text/plain",
      }),
    ).rejects.toMatchObject({ code: "ARTIFACTS_NOT_FOUND" });
  });
});
