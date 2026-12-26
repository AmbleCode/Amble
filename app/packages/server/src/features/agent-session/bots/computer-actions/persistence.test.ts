import { readFile, writeFile, readdir, symlink } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { FileBotsComputerPersistence } from "./persistence.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";
const directories: string[] = [];
afterEach(async () => {
  for (const directory of directories.splice(0)) await removeTempDir(directory);
});
async function fixture() {
  const directory = await createTempDir("amble-bot-computer-", { cleanup: "manual" });
  directories.push(directory);
  return { directory, store: new FileBotsComputerPersistence(directory) };
}
it("atomically retains bounded metadata, hashes owner paths and leaves invalid bytes intact", async () => {
  const { directory, store } = await fixture();
  expect(await store.load("owner")).toBeNull();
  await store.save("owner", { version: 1, grants: [], journal: [] });
  expect(await store.load("owner")).toEqual({ version: 1, grants: [], journal: [] });
  const files = await readdir(directory);
  expect(files).toHaveLength(1);
  expect(files[0]).toMatch(/^[a-f0-9]{64}\.json$/);
  const file = path.join(directory, files[0]!);
  await writeFile(file, "invalid bytes");
  await expect(store.load("owner")).rejects.toThrow("BOT_COMPUTER_UNAVAILABLE");
  expect(await readFile(file, "utf8")).toBe("invalid bytes");
});
it("refuses symlinked metadata directories", async () => {
  const { directory } = await fixture();
  const link = `${directory}-link`;
  directories.push(link);
  await symlink(directory, link, process.platform === "win32" ? "junction" : "dir");
  await expect(new FileBotsComputerPersistence(link).load("owner")).rejects.toThrow(
    "BOT_COMPUTER_UNAVAILABLE",
  );
});
