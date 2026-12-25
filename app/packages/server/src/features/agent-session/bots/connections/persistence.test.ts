import { afterEach, expect, it } from "vitest";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FileBotsConnectionsPersistence } from "./index.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";
const directories: string[] = [];
afterEach(async () => {
  for (const directory of directories.splice(0)) {
    const resolved = path.resolve(directory);
    const expectedParent = path.resolve(tmpdir()) + path.sep;
    if (
      !resolved.startsWith(expectedParent) ||
      !path.basename(resolved).startsWith("amble-bot-connections-")
    )
      throw new Error("Unsafe test cleanup path");
    await removeTempDir(resolved);
  }
});
it("persists immutable reservations independently of active snapshots and rejects replaced scope", async () => {
  const directory = await createTempDir("amble-bot-connections-", { cleanup: "manual" });
  directories.push(directory);
  const persistence = new FileBotsConnectionsPersistence(directory);
  const target = { agentId: "agent", workspaceId: "workspace", dotId: "dot" };
  await persistence.reserve("owner", target);
  const restarted = new FileBotsConnectionsPersistence(directory);
  expect(await restarted.loadReservation("owner", "agent")).toEqual(target);
  await expect(
    restarted.reserve("owner", { ...target, workspaceId: "replacement" }),
  ).rejects.toThrow("BOT_CONNECTIONS_CONFLICT");
  expect(await restarted.loadReservation("owner", "unrelated")).toBeNull();
  const names = await readdir(directory);
  expect(names).toHaveLength(1);
  expect(names[0]).toMatch(/^managed-[a-f0-9]{64}\.json$/);
});
it("retains corrupt reservation bytes, throws rather than unmanaged fallback, and leaves unrelated IDs independent", async () => {
  const directory = await createTempDir("amble-bot-connections-", { cleanup: "manual" });
  directories.push(directory);
  const persistence = new FileBotsConnectionsPersistence(directory);
  await persistence.reserve("owner", { agentId: "agent", workspaceId: "workspace", dotId: "dot" });
  const file = path.join(directory, (await readdir(directory))[0]!);
  await writeFile(file, "{broken", "utf8");
  await expect(persistence.loadReservation("owner", "agent")).rejects.toThrow(
    "BOT_CONNECTIONS_UNAVAILABLE",
  );
  expect(await readFile(file, "utf8")).toBe("{broken");
  expect(await persistence.loadReservation("owner", "normal")).toBeNull();
});
