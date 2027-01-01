import { writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";
import { readExplorerFileBytes } from "./service.js";

let root: string;

beforeEach(async () => {
  root = await createTempDir("amble-media-types-");
});

afterEach(async () => {
  await removeTempDir(root);
});

test.each([
  ["a.avif", "image", "image/avif"],
  ["a.bmp", "image", "image/bmp"],
  ["a.ico", "image", "image/x-icon"],
  ["a.mp3", "binary", "audio/mpeg"],
  ["a.wav", "binary", "audio/wav"],
  ["a.ogg", "binary", "audio/ogg"],
  ["a.m4a", "binary", "audio/mp4"],
  ["a.flac", "binary", "audio/flac"],
  ["a.aac", "binary", "audio/aac"],
  ["a.opus", "binary", "audio/ogg"],
])("classifies %s", async (name, kind, mimeType) => {
  await writeFile(path.join(root, name), Buffer.from([0, 1, 2, 3]));
  await expect(readExplorerFileBytes({ root, relativePath: name })).resolves.toMatchObject({
    kind,
    mimeType,
  });
});
