import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { readDaemonInstance, readOwnerEndpoint } from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];
afterEach(async () => {
  await Promise.all(homes.splice(0).map((home) => removeTempDir(home)));
});
async function fixture(pid: number) {
  const home = await createTempDir("amble-local-client-", { cleanup: "manual" });
  homes.push(home);
  await writeFile(
    join(home, "lyre.pid"),
    JSON.stringify({
      pid,
      startedAt: new Date().toISOString(),
      hostname: "fixture",
      uid: 0,
      listen: "127.0.0.1:6767",
      ownerEndpoint: "fixture-owner-endpoint",
      serverId: "fixture",
    }),
  );
  return home;
}
test("read-only local integration reads the running host and its owner endpoint", async () => {
  const home = await fixture(process.pid);
  expect((await readDaemonInstance(home))?.listen).toBe("127.0.0.1:6767");
  expect(await readOwnerEndpoint(home)).toBe("fixture-owner-endpoint");
  expect(await readOwnerEndpoint(join(tmpdir(), "amble-missing-local-client-home"))).toBeNull();
});
test("a stale or absent process is unavailable", async () => {
  expect(await readDaemonInstance(await fixture(2147483647))).toBeNull();
  expect(await readDaemonInstance(join(tmpdir(), "amble-missing-local-client-home"))).toBeNull();
});
