import { createHash } from "node:crypto";
import { readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { FileBotsResponsibilityPersistence } from "./persistence.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";
const empty = { version: 1 as const, requestHighWater: 0, records: [], receipts: [], outbox: [] };
async function fixture() {
  const directory = await createTempDir("song-responsibility-store-", { cleanup: "manual" });
  onTestFinished(() => removeTempDir(directory));
  const file = (kind: string) =>
    join(directory, `${createHash("sha256").update("owner").digest("hex")}.${kind}.json`);
  return { directory, file, store: new FileBotsResponsibilityPersistence(directory) };
}
test("atomic state and monotonic pause fences survive recreation", async () => {
  const f = await fixture();
  await f.store.save("owner", empty, () => {});
  const fence = {
    revision: 4,
    requestId: "4",
    digest: "a".repeat(64),
    desiredState: "paused" as const,
  };
  await f.store.fence("owner", "record", fence);
  await expect(f.store.fence("owner", "record", { ...fence, revision: 2 })).rejects.toThrow(
    "CONFLICT",
  );
  const restarted = new FileBotsResponsibilityPersistence(f.directory);
  expect(await restarted.load("owner")).toEqual(empty);
  expect(await restarted.loadFences("owner")).toEqual({ record: fence });
});
test("corrupt store bytes cannot be erased by save", async () => {
  const f = await fixture();
  await writeFile(f.file("state"), "corrupt retained bytes");
  await expect(f.store.save("owner", empty, () => {})).rejects.toThrow("UNAVAILABLE");
  expect(await readFile(f.file("state"), "utf8")).toBe("corrupt retained bytes");
});
test("revoked atomic write boundary preserves prior state", async () => {
  const f = await fixture();
  await f.store.save("owner", empty, () => {});
  await expect(
    f.store.save("owner", { ...empty, requestHighWater: 3 }, () => {
      throw new Error("revoked");
    }),
  ).rejects.toThrow("UNAVAILABLE");
  expect(await f.store.load("owner")).toEqual(empty);
});
test("oversized state is denied before parsing", async () => {
  const f = await fixture();
  await writeFile(f.file("state"), "x".repeat(8 * 1024 * 1024 + 1));
  await expect(f.store.load("owner")).rejects.toThrow("UNAVAILABLE");
});
test("linked store cannot read or overwrite another file", async () => {
  const f = await fixture(),
    target = join(f.directory, "unrelated");
  await writeFile(target, "retain");
  await symlink(target, f.file("state"), "file");
  await expect(f.store.load("owner")).rejects.toThrow("UNAVAILABLE");
  await expect(f.store.save("owner", empty, () => {})).rejects.toThrow("UNAVAILABLE");
  expect(await readFile(target, "utf8")).toBe("retain");
});
