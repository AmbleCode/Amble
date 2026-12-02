// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { copyAttachmentFileToManagedStorage, readManagedFileChunk } from "./attachments";

const originalPaseoHome = process.env.PASEO_HOME;
const originalAmbleHome = process.env.AMBLE_HOME;
let testHome: string | null = null;

async function useTempPaseoHome(): Promise<string> {
  testHome = await mkdtemp(path.join(os.tmpdir(), "paseo-desktop-attachments-"));
  process.env.PASEO_HOME = testHome;
  process.env.AMBLE_HOME = testHome;
  return testHome;
}

describe("desktop attachment files", () => {
  it("reads bounded pieces inside managed storage and denies traversal/range violations", async () => {
    const home = await useTempPaseoHome();
    const sourcePath = path.join(home, "video.mov");
    await writeFile(sourcePath, new Uint8Array([1, 2, 3, 4]));
    const managed = await copyAttachmentFileToManagedStorage({
      attachmentId: "video",
      sourcePath,
      extension: ".mov",
      maxBytes: 1024 * 1024 * 1024,
    });
    await expect(
      readManagedFileChunk({ path: managed.path, offset: 1, length: 2 }),
    ).resolves.toEqual(new Uint8Array([2, 3]));
    await expect(readManagedFileChunk({ path: sourcePath, offset: 0, length: 1 })).rejects.toThrow(
      "desktop-managed",
    );
    for (const range of [
      { offset: -1, length: 1 },
      { offset: 0, length: 128 * 1024 + 1 },
      { offset: 0.5, length: 1 },
    ])
      await expect(readManagedFileChunk({ path: managed.path, ...range })).rejects.toThrow(
        "FILE_UPLOAD_INVALID",
      );
  });
  afterEach(async () => {
    if (originalAmbleHome === undefined) {
      delete process.env.AMBLE_HOME;
    } else {
      process.env.AMBLE_HOME = originalAmbleHome;
    }
    if (originalPaseoHome === undefined) {
      delete process.env.PASEO_HOME;
    } else {
      process.env.PASEO_HOME = originalPaseoHome;
    }

    if (testHome) {
      await rm(testHome, { recursive: true, force: true });
      testHome = null;
    }
  });

  it("accepts dot-prefixed picker extensions for managed copies", async () => {
    const paseoHome = await useTempPaseoHome();
    const sourcePath = path.join(paseoHome, "report.md");
    await writeFile(sourcePath, "# Report\n");

    const result = await copyAttachmentFileToManagedStorage({
      attachmentId: "att_markdown",
      sourcePath,
      extension: ".md",
    });

    expect(result).toEqual({
      path: path.join(paseoHome, "desktop-attachments", "att_markdown.md"),
      byteSize: 9,
    });
    await expect(readFile(result.path, "utf8")).resolves.toBe("# Report\n");
  });

  it("normalizes legacy bare extensions for managed copies", async () => {
    const paseoHome = await useTempPaseoHome();
    const sourcePath = path.join(paseoHome, "report.md");
    await writeFile(sourcePath, "# Report\n");

    const result = await copyAttachmentFileToManagedStorage({
      attachmentId: "att_markdown_legacy",
      sourcePath,
      extension: "md",
    });

    expect(result).toEqual({
      path: path.join(paseoHome, "desktop-attachments", "att_markdown_legacy.md"),
      byteSize: 9,
    });
    await expect(readFile(result.path, "utf8")).resolves.toBe("# Report\n");
  });
});
