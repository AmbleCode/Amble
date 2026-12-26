import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { readQueuedImage } from "./image.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

let home = "";
beforeEach(async () => {
  home = await createTempDir("queue-image-", { cleanup: "manual" });
  await mkdir(join(home, "uploads", "one"), { recursive: true });
  await writeFile(join(home, "uploads", "one", "shot.png"), "pixels");
  await writeFile(join(home, "outside.png"), "private");
});
afterEach(async () => {
  await removeTempDir(home);
});

const items = (path: string) => [
  {
    id: "message",
    attachments: [
      {
        type: "uploaded_file" as const,
        role: "image" as const,
        id: "one",
        fileName: "shot.png",
        mimeType: "image/png",
        size: 6,
        path,
      },
    ],
  },
];

const read = (path: string, imageIndex = 0, messageId = "message") =>
  readQueuedImage({ paseoHome: home, items: items(path), messageId, imageIndex });

test("returns a waiting message's image", async () => {
  expect(await read(join(home, "uploads", "one", "shot.png"))).toEqual({
    data: Buffer.from("pixels").toString("base64"),
    mimeType: "image/png",
  });
});

test("returns nothing for a message or image that is not waiting", async () => {
  const path = join(home, "uploads", "one", "shot.png");
  expect(await read(path, 1)).toBeNull();
  expect(await read(path, 0, "gone")).toBeNull();
});

test("never reads outside the uploads folder", async () => {
  await expect(read(join(home, "outside.png"))).rejects.toThrow("outside the uploads");
});
