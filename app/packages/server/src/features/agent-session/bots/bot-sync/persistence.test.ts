import { readFile, readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { FileBotsPersistence, BotsService } from "./index.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const temporaryRoots: string[] = [];
afterEach(async () => {
  for (const directory of temporaryRoots.splice(0)) {
    // Only remove exact directories issued by mkdtemp in this test process.
    if (
      path.dirname(directory) !== path.resolve(os.tmpdir()) ||
      !path.basename(directory).startsWith("amble-bot-bots-test-")
    )
      throw new Error("Unexpected test cleanup target");
    await removeTempDir(directory);
  }
});
async function fixture() {
  const directory = await createTempDir("amble-bot-bots-test-", { cleanup: "manual" });
  temporaryRoots.push(directory);
  const persistence = new FileBotsPersistence(directory);
  return { directory, persistence, service: new BotsService(persistence) };
}
const owner = { actor: "owner", current: () => true };
const document = {
  version: 1 as const,
  spaces: [],
  projects: [],
  chats: [],
  bots: [{ id: "bot", name: "Saved specialist", instructions: "Keep exact text", spaceId: null }],
};

test("host bot definitions and generation survive a new service instance", async () => {
  const f = await fixture();
  expect(
    await f.service.execute(owner, { action: "save", expectedGeneration: 0, document }),
  ).toEqual({ type: "document", generation: 1, document });
  const next = new BotsService(new FileBotsPersistence(f.directory));
  expect(await next.execute(owner, { action: "get" })).toEqual({
    type: "document",
    generation: 1,
    document,
  });
  expect(await readdir(f.directory)).toEqual(["bots.json"]);
});

test("revoked staged publish leaves prior host data intact and closes temporary files", async () => {
  const f = await fixture();
  await f.service.execute(owner, { action: "save", expectedGeneration: 0, document });
  const before = await readFile(path.join(f.directory, "bots.json"), "utf8");
  await expect(
    f.persistence.save({ generation: 2, document: { ...document, bots: [] } }, () => {
      throw new Error("BOTS_DENIED");
    }),
  ).rejects.toThrow("BOTS_DENIED");
  expect(await readFile(path.join(f.directory, "bots.json"), "utf8")).toBe(before);
  expect(await readdir(f.directory)).toEqual(["bots.json"]);
});

test.each(["{broken", "null"])(
  "corrupt bytes %s remain untouched and cannot be overwritten by an empty generation",
  async (bytes) => {
    const f = await fixture();
    await writeFile(path.join(f.directory, "bots.json"), bytes, "utf8");
    await expect(
      f.service.execute(owner, { action: "save", expectedGeneration: 0, document }),
    ).rejects.toThrow("BOTS_UNAVAILABLE");
    expect(await readFile(path.join(f.directory, "bots.json"), "utf8")).toBe(bytes);
  },
);
