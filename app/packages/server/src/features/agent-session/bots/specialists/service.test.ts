import { expect, test, vi } from "vitest";
import {
  BotsSpecialistsService,
  type BotsSpecialistsAccess,
  type BotsSpecialistsState,
} from "./index.js";

const publish = {
  action: "publish",
  id: "researcher",
  requestId: "publish",
  expectedRevision: 0,
  name: "Researcher",
  instructions: "Find useful discussions; draft only.",
  minimumRole: "owner",
  projectId: null,
} as const;
function fixture() {
  let state: unknown = null;
  let allowed = true;
  const projects = new Set(["approved"]);
  const load = vi.fn(async () => structuredClone(state));
  const save = vi.fn(async (next: BotsSpecialistsState) => {
    state = structuredClone(next);
  });
  const owner: BotsSpecialistsAccess = {
    role: "owner",
    current: () => allowed,
    allowsProject: async (id) => projects.has(id),
  };
  const developer: BotsSpecialistsAccess = { ...owner, role: "developer" };
  return {
    service: new BotsSpecialistsService({ load, save }),
    owner,
    developer,
    load,
    save,
    projects,
    revoke: () => {
      allowed = false;
    },
    corrupt: () => {
      state = { version: 99 };
    },
  };
}
test("default private; explicit publication is visible to Owners, without runtime grants", async () => {
  const f = fixture();
  expect(await f.service.execute(f.owner, { action: "list" })).toEqual({
    records: [],
    canManage: true,
  });
  const result = await f.service.execute(f.owner, publish);
  expect(result.records[0]).toEqual({
    id: "researcher",
    name: publish.name,
    instructions: publish.instructions,
    minimumRole: "owner",
    projectId: null,
    revision: 1,
    shared: true,
  });
  expect(await f.service.execute(f.developer, { action: "list" })).toEqual({
    records: [],
    canManage: false,
  });
});
test("a retired Developer-role share is refused and stored rows stay Owner-only", async () => {
  const f = fixture();
  await expect(
    f.service.execute(f.owner, { ...publish, minimumRole: "developer", projectId: "approved" }),
  ).rejects.toThrow("SONG_SPECIALISTS_DENIED");
  expect((await f.service.execute(f.developer, { action: "list" })).records).toEqual([]);
});
test("Developer writes and revoked/malformed requests fail before persistence", async () => {
  const f = fixture();
  await expect(f.service.execute(f.developer, publish)).rejects.toThrow("SONG_SPECIALISTS_DENIED");
  f.revoke();
  await expect(f.service.execute(f.owner, null as never)).rejects.toThrow(
    "SONG_SPECIALISTS_DENIED",
  );
  expect(f.load).not.toHaveBeenCalled();
  expect(f.save).not.toHaveBeenCalled();
});
test("CAS and stable retries prevent duplicate updates and stale resurrection", async () => {
  const f = fixture();
  const first = await f.service.execute(f.owner, publish);
  expect(await f.service.execute(f.owner, publish)).toEqual(first);
  expect(f.save).toHaveBeenCalledTimes(1);
  await expect(f.service.execute(f.owner, { ...publish, name: "different" })).rejects.toThrow(
    "SONG_SPECIALISTS_CONFLICT",
  );
  const stop = {
    action: "unpublish",
    id: "researcher",
    requestId: "stop",
    expectedRevision: 1,
  } as const;
  expect((await f.service.execute(f.owner, stop)).records[0]?.shared).toBe(false);
  expect(
    (await f.service.execute(f.developer, { action: "read", id: "researcher" })).records,
  ).toEqual([]);
  await expect(f.service.execute(f.owner, { ...publish, requestId: "stale" })).rejects.toThrow(
    "SONG_SPECIALISTS_CONFLICT",
  );
  const results = await Promise.allSettled(
    [1, 2].map((n) =>
      f.service.execute(f.owner, { ...publish, expectedRevision: 2, requestId: `competing-${n}` }),
    ),
  );
  expect(results.filter((row) => row.status === "fulfilled")).toHaveLength(1);
});
test("revocation during disk read fences returned content and queued writes", async () => {
  const f = fixture();
  await f.service.execute(f.owner, publish);
  const originalLoad = f.load.getMockImplementation()!;
  f.load.mockImplementation(async () => {
    const value = await originalLoad();
    f.revoke();
    return value;
  });
  await expect(f.service.execute(f.owner, { action: "list" })).rejects.toThrow(
    "SONG_SPECIALISTS_DENIED",
  );
  expect(f.save).toHaveBeenCalledTimes(1);
});
test("corrupt state and failed storage preserve unavailable rather than fabricate an empty catalog", async () => {
  const f = fixture();
  f.corrupt();
  await expect(f.service.execute(f.owner, { action: "list" })).rejects.toThrow(
    "SONG_SPECIALISTS_UNAVAILABLE",
  );
  const g = fixture();
  g.save.mockRejectedValueOnce(new Error("private path or credentials"));
  await expect(g.service.execute(g.owner, publish)).rejects.toThrow("SONG_SPECIALISTS_UNAVAILABLE");
  expect((await g.service.execute(g.owner, { action: "list" })).records).toEqual([]);
});
