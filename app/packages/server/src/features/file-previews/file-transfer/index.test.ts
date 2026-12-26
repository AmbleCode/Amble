import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { commitReceivedFile } from "./index.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) removeTempDirSync(dir);
});

function makeDir(prefix: string): string {
  const dir = createTempDirSync(prefix, { cleanup: "manual" });
  tempDirs.push(dir);
  return dir;
}

function placeUpload(uploadsRoot: string, contents: string) {
  const uploadId = `upload_${randomUUID()}`;
  mkdirSync(join(uploadsRoot, uploadId), { recursive: true });
  writeFileSync(join(uploadsRoot, uploadId, "artifact.zip"), contents);
  return {
    uploadId,
    fileName: "artifact.zip",
    size: Buffer.byteLength(contents),
    sha256: createHash("sha256").update(contents).digest("hex"),
  };
}

describe("received file commit", () => {
  test("concurrent transfers with the same name preserve both files", async () => {
    const uploadsRoot = makeDir("amble-uploads-");
    const downloads = makeDir("amble-downloads-");
    const contents = ["first transfer", "second transfer"];
    const results = await Promise.all(
      contents.map((content) =>
        commitReceivedFile({
          uploadsRoot,
          downloadsDirectory: downloads,
          ...placeUpload(uploadsRoot, content),
        }),
      ),
    );

    expect(results.every((result) => result.status === "saved")).toBe(true);
    const saved = results.filter((result) => result.status === "saved");
    expect(new Set(saved.map((result) => result.path)).size).toBe(2);
    expect(saved.map((result) => readFileSync(result.path, "utf8")).sort()).toEqual(
      [...contents].sort(),
    );
  });

  test("moves a verified upload into Downloads and preserves an existing file", async () => {
    const uploadsRoot = makeDir("amble-uploads-");
    const downloads = makeDir("amble-downloads-");
    writeFileSync(join(downloads, "artifact.zip"), "existing");
    const upload = placeUpload(uploadsRoot, "received bytes");

    const result = await commitReceivedFile({
      uploadsRoot,
      downloadsDirectory: downloads,
      ...upload,
    });

    expect(result).toMatchObject({
      status: "saved",
      fileName: "artifact (1).zip",
      size: 14,
    });
    if (result.status !== "saved") throw new Error("expected saved");
    expect(readFileSync(result.path, "utf8")).toBe("received bytes");
    expect(readFileSync(join(downloads, "artifact.zip"), "utf8")).toBe("existing");
    expect(existsSync(join(uploadsRoot, upload.uploadId))).toBe(false);
  });

  test("refuses an integrity mismatch and leaves the upload in place", async () => {
    const uploadsRoot = makeDir("amble-uploads-");
    const downloads = makeDir("amble-downloads-");
    const upload = placeUpload(uploadsRoot, "received bytes");
    const result = await commitReceivedFile({
      uploadsRoot,
      downloadsDirectory: downloads,
      ...upload,
      sha256: "0".repeat(64),
    });
    expect(result).toEqual({ status: "denied", code: "FILE_TRANSFER_INTEGRITY_FAILED" });
    expect(existsSync(join(uploadsRoot, upload.uploadId, upload.fileName))).toBe(true);
    expect(existsSync(join(downloads, upload.fileName))).toBe(false);
  });

  test("reports a missing Downloads folder without claiming a save", async () => {
    const uploadsRoot = makeDir("amble-uploads-");
    const upload = placeUpload(uploadsRoot, "received bytes");
    const result = await commitReceivedFile({
      uploadsRoot,
      downloadsDirectory: join(makeDir("amble-downloads-parent-"), "missing"),
      ...upload,
    });
    expect(result).toEqual({ status: "failed", code: "FILE_TRANSFER_DOWNLOADS_UNAVAILABLE" });
  });
});
