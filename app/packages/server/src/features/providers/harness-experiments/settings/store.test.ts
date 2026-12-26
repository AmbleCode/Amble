import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createHarnessExperimentService } from "./store.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

test("execution-host store is bounded, private to the host home, persistent and fails closed on corruption", async () => {
  const home = await createTempDir("amble-harness-store-", { cleanup: "manual" });
  const file = join(home, "harness-experiments.json");
  try {
    let service = createHarnessExperimentService(home, async (id) => (id === "p" ? {} : null));
    expect((await service.get("owner", "p", () => {})).enabled).toBe(false);
    await service.set("owner", "p", true, () => {});
    expect(JSON.parse(await readFile(file, "utf8")).entries[0]).toMatchObject({
      principalId: "owner",
      projectId: "p",
      enabled: true,
    });
    service.dispose();
    service = createHarnessExperimentService(home, async () => ({}));
    expect((await service.get("owner", "p", () => {})).enabled).toBe(true);
    service.dispose();
    for (const contents of ["invalid json", "x".repeat(1_048_577)]) {
      await writeFile(file, contents);
      service = createHarnessExperimentService(home, async () => ({}));
      expect((await service.get("owner", "p", () => {})).enabled).toBe(false);
      service.dispose();
    }
  } finally {
    await removeTempDir(home);
  }
});
