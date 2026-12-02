import { afterEach, expect, test } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { FileBotsSpecialistsPersistence, BotsSpecialistsService } from "./index.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) {
    if (!path.resolve(root).startsWith(path.resolve(os.tmpdir()) + path.sep))
      throw new Error("Unsafe cleanup path");
    await rm(root, { force: true, recursive: true });
  }
});
test("shared definitions survive a new service; malformed saved bytes remain untouched", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-song-sharing-"));
  roots.push(root);
  const persistence = new FileBotsSpecialistsPersistence(root);
  const access = { role: "owner" as const, current: () => true, allowsProject: async () => true };
  const service = new BotsSpecialistsService(persistence);
  await service.execute(access, {
    action: "publish",
    id: "dot",
    requestId: "share",
    expectedRevision: 0,
    name: "Researcher",
    instructions: "Draft only.",
    minimumRole: "owner",
    projectId: null,
  });
  const reopened = new BotsSpecialistsService(new FileBotsSpecialistsPersistence(root));
  expect((await reopened.execute(access, { action: "list" })).records[0]?.name).toBe("Researcher");
  const file = path.join(root, "specialists.json");
  await writeFile(file, "{broken");
  await expect(reopened.execute(access, { action: "list" })).rejects.toThrow(
    "SONG_SPECIALISTS_UNAVAILABLE",
  );
  expect(await readFile(file, "utf8")).toBe("{broken");
});
