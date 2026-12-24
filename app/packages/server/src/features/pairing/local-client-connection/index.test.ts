import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { readDaemonInstance, readLocalCredentialForTarget } from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];
afterEach(async () => {
  await Promise.all(homes.splice(0).map((home) => removeTempDir(home)));
});
async function fixture(pid: number) {
  const home = await createTempDir("amble-local-client-", { cleanup: "manual" });
  homes.push(home);
  await writeFile(
    join(home, "amble.pid"),
    JSON.stringify({
      pid,
      startedAt: new Date().toISOString(),
      hostname: "fixture",
      uid: 0,
      listen: "pipe://fixture",
      serverId: "fixture",
    }),
  );
  await writeFile(join(home, "local-credential"), "a".repeat(43));
  return home;
}
test("read-only local integration retains running PID and target-bound owner admission", async () => {
  const home = await fixture(process.pid);
  expect((await readDaemonInstance(home))?.listen).toBe("pipe://fixture");
  expect(readLocalCredentialForTarget(home, "pipe://other")).toBeNull();
  expect(readLocalCredentialForTarget(home, "pipe://fixture")).toBe("a".repeat(43));
});
test("a stale or absent process is unavailable", async () => {
  expect(await readDaemonInstance(await fixture(2147483647))).toBeNull();
  expect(await readDaemonInstance(join(tmpdir(), "amble-missing-local-client-home"))).toBeNull();
});
