import { readdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { FileBotLookStore } from "./index.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const temporaryRoots: string[] = [];
afterEach(async () => {
  for (const directory of temporaryRoots.splice(0)) {
    // Only remove exact directories issued by mkdtemp in this test process.
    if (
      path.dirname(directory) !== path.resolve(os.tmpdir()) ||
      !path.basename(directory).startsWith("amble-bot-look-test-")
    )
      throw new Error("Unexpected test cleanup target");
    await removeTempDir(directory);
  }
});

async function fixture() {
  const directory = await createTempDir("amble-bot-look-test-", { cleanup: "manual" });
  temporaryRoots.push(directory);
  return { directory, store: new FileBotLookStore(directory) };
}

test("a missing file means no look has been chosen", async () => {
  const f = await fixture();
  expect(await f.store.load()).toBeNull();
  expect(await readdir(f.directory)).toEqual([]);
});

test("the chosen look survives a new store instance and leaves no temporary files", async () => {
  const f = await fixture();
  await f.store.save("orb", () => undefined);
  expect(await new FileBotLookStore(f.directory).load()).toBe("orb");
  expect(await readdir(f.directory)).toEqual(["look.json"]);
  expect(JSON.parse(await readFile(path.join(f.directory, "look.json"), "utf8"))).toEqual({
    version: 1,
    look: "orb",
  });
});

test.each([
  ["{broken", "invalid JSON"],
  ['{"version":2,"look":"orb"}', "another version"],
  ['{"version":1,"look":""}', "an empty look"],
  [`{"version":1,"look":"${"x".repeat(65)}"}`, "an overlong look"],
  ['["orb"]', "the wrong shape"],
  ['{"version":1,"look":"orb"}', "oversized bytes"],
])("an unreadable file (%s) reads as no look and can be replaced", async (bytes, reason) => {
  const f = await fixture();
  const content = reason === "oversized bytes" ? `${bytes}${" ".repeat(2048)}` : bytes;
  await writeFile(path.join(f.directory, "look.json"), content, "utf8");
  expect(await f.store.load()).toBeNull();
  await f.store.save("pet", () => undefined);
  expect(await f.store.load()).toBe("pet");
});

test("a revoked write leaves the prior value intact", async () => {
  const f = await fixture();
  await f.store.save("pet", () => undefined);
  await expect(
    f.store.save("orb", () => {
      throw new Error("BOTS_DENIED");
    }),
  ).rejects.toThrow("BOTS_DENIED");
  expect(await f.store.load()).toBe("pet");
  expect(await readdir(f.directory)).toEqual(["look.json"]);
});

test("a look outside the wire bound is refused before anything is written", async () => {
  const f = await fixture();
  await expect(f.store.save("x".repeat(65), () => undefined)).rejects.toThrow("BOTS_INVALID");
  expect(await readdir(f.directory)).toEqual([]);
});
