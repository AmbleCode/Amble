import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { FileBotsRuntimePersistence } from "./persistence.js";
import { BotsRuntimeService } from "./service.js";

const directories: string[] = [];
afterEach(async () => {
  for (const directory of directories.splice(0))
    await rm(directory, { recursive: true, force: true });
});
async function fixture() {
  const directory = await mkdtemp(path.join(tmpdir(), "amble-song-runtime-"));
  directories.push(directory);
  const persistence = new FileBotsRuntimePersistence(directory);
  const file = (kind: string) =>
    path.join(directory, `${createHash("sha256").update("owner").digest("hex")}.${kind}.json`);
  return { directory, persistence, file };
}
const owner = {
  ownerId: "owner",
  actor: "owner" as const,
  authorize: async () => true,
  authorizeAgent: async () => true,
};

test("actual private pause state and enrollment survive service recreation", async () => {
  const f = await fixture();
  const ports = { persistence: f.persistence, isSongAgent: async () => false };
  const service = new BotsRuntimeService(ports);
  await service.enrollAgent(owner, "plain-song-chat", "researcher");
  await service.execute(owner, {
    action: "set_paused",
    paused: true,
    expectedRevision: 0,
    requestId: "pause",
  });
  const restarted = new BotsRuntimeService(ports);
  await expect(restarted.assertAgentAllowed("plain-song-chat")).rejects.toThrow(
    "SONG_RUNTIME_PAUSED",
  );
  await expect(restarted.assertAgentAllowed("ordinary-chat")).resolves.toBeUndefined();
  expect(JSON.parse(await readFile(f.file("state"), "utf8")).agents).toEqual([
    { agentId: "plain-song-chat", dotId: "researcher" },
  ]);
});

test("resume returns the persisted revision and timestamp, and the state file agrees", async () => {
  const f = await fixture();
  let clock = 500;
  const ports = {
    persistence: f.persistence,
    isSongAgent: async () => false,
    now: () => clock,
  };
  const service = new BotsRuntimeService(ports);
  await service.execute(owner, {
    action: "set_paused",
    paused: true,
    expectedRevision: 0,
    requestId: "pause",
  });
  clock = 900;
  expect(
    await service.execute(owner, {
      action: "set_paused",
      paused: false,
      expectedRevision: 1,
      requestId: "resume",
    }),
  ).toMatchObject({ paused: false, revision: 2, updatedAt: 900, durability: "confirmed" });
  expect(JSON.parse(await readFile(f.file("state"), "utf8"))).toEqual({
    version: 1,
    paused: false,
    revision: 2,
    updatedAt: 900,
    requestId: "resume",
    agents: [],
  });
  expect(await new BotsRuntimeService(ports).execute(owner, { action: "status" })).toMatchObject({
    paused: false,
    revision: 2,
    updatedAt: 900,
    durability: "confirmed",
  });
});

test("corrupt bytes are preserved and cannot be reset by a mutation", async () => {
  const f = await fixture();
  await writeFile(f.file("state"), "broken private record");
  await expect(f.persistence.load("owner")).rejects.toThrow("SONG_RUNTIME_UNAVAILABLE");
  await expect(
    f.persistence.save("owner", {
      version: 1,
      paused: false,
      revision: 0,
      updatedAt: 0,
      requestId: null,
      agents: [],
    }),
  ).rejects.toThrow("SONG_RUNTIME_UNAVAILABLE");
  expect(await readFile(f.file("state"), "utf8")).toBe("broken private record");
});

test("oversized records are denied before parsing or replacement", async () => {
  const f = await fixture();
  await writeFile(f.file("fence"), "a".repeat(1024 * 1024 + 1));
  await expect(f.persistence.loadFence("owner")).rejects.toThrow("SONG_RUNTIME_UNAVAILABLE");
});

test("an existing state link cannot read or overwrite another file", async () => {
  const f = await fixture();
  const target = path.join(f.directory, "outside-record.json");
  await writeFile(target, "private target");
  await symlink(target, f.file("state"), "file");
  await expect(f.persistence.load("owner")).rejects.toThrow("SONG_RUNTIME_UNAVAILABLE");
  await expect(
    f.persistence.save("owner", {
      version: 1,
      paused: false,
      revision: 0,
      updatedAt: 0,
      requestId: null,
      agents: [],
    }),
  ).rejects.toThrow("SONG_RUNTIME_UNAVAILABLE");
  expect(await readFile(target, "utf8")).toBe("private target");
});

test("pause fences cannot be overwritten with an older or changed same revision", async () => {
  const f = await fixture();
  const fence = { version: 1 as const, revision: 2, updatedAt: 100, requestId: "pause-2" };
  await f.persistence.fence("owner", fence);
  await expect(f.persistence.fence("owner", { ...fence, revision: 1 })).rejects.toThrow(
    "SONG_RUNTIME_CONFLICT",
  );
  await expect(f.persistence.fence("owner", { ...fence, requestId: "changed" })).rejects.toThrow(
    "SONG_RUNTIME_CONFLICT",
  );
  expect(await f.persistence.loadFence("owner")).toEqual(fence);
});
