import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  WorktreeRelationshipsResponseSchema,
  type WorktreeRelationshipsAction,
  type WorktreeRelationshipsResult,
} from "@getpaseo/protocol/worktree-relationships";
import {
  compareWorktreeRelationships,
  relationshipCountsByWorkspace,
  relationshipsForWorkspace,
} from "./read.js";
import {
  createWorktreeRelationshipsService,
  type WorktreeRelationshipsAuthority,
  type WorktreeRelationshipsWorkspace,
} from "./service.js";
import { WorktreeRelationshipsStorageError } from "./errors.js";
import { WorktreeRelationshipsStore } from "./store.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

let home: string;
let directory: WorktreeRelationshipsWorkspace[];

const allowed: WorktreeRelationshipsAuthority = {
  callerId: "dev",
  assertDeveloper: () => undefined,
  assertProject: () => undefined,
  assertWorkspace: () => undefined,
};

function makeService(store?: WorktreeRelationshipsStore) {
  return createWorktreeRelationshipsService({
    hostHome: home,
    store,
    workspaces: {
      listProject: async (projectId) => directory.filter((w) => w.projectId === projectId),
      get: async (workspaceId) => directory.find((w) => w.workspaceId === workspaceId) ?? null,
    },
  });
}

let counter = 0;
function call(
  service: ReturnType<typeof makeService>,
  action: WorktreeRelationshipsAction,
  authority = allowed,
): Promise<WorktreeRelationshipsResult> {
  counter += 1;
  return service.handle(
    { type: "worktree_relationships_request", requestId: `r${counter}`, action },
    authority,
  );
}

function revisionOf(result: WorktreeRelationshipsResult): string {
  if (result.kind === "error") throw new Error(`unexpected error ${result.code}`);
  return result.snapshot.revision;
}

async function snapshotRevision(service: ReturnType<typeof makeService>): Promise<string> {
  return revisionOf(await call(service, { op: "snapshot", projectId: "p1" }));
}

async function add(
  service: ReturnType<typeof makeService>,
  kind: "depends_on" | "conflicts_with" | "blocks",
  from: string,
  to: string,
) {
  return call(service, {
    op: "add",
    projectId: "p1",
    expectedRevision: await snapshotRevision(service),
    kind,
    fromWorkspaceId: from,
    toWorkspaceId: to,
  });
}

beforeEach(() => {
  home = createTempDirSync("wt-rel-", { cleanup: "manual" });
  directory = [
    { workspaceId: "a", projectId: "p1" },
    { workspaceId: "b", projectId: "p1" },
    { workspaceId: "c", projectId: "p1" },
    { workspaceId: "old", projectId: "p1", archivedAt: "2026-01-01T00:00:00Z" },
    { workspaceId: "other", projectId: "p2" },
  ];
});
afterEach(() => removeTempDirSync(home));

describe("worktree relationships service", () => {
  it("creates, removes and clears relationships", async () => {
    const service = makeService();
    const first = await add(service, "depends_on", "a", "b");
    expect(first.kind).toBe("updated");
    await add(service, "blocks", "b", "c");

    const removed = await call(service, {
      op: "remove",
      projectId: "p1",
      expectedRevision: await snapshotRevision(service),
      kind: "depends_on",
      fromWorkspaceId: "a",
      toWorkspaceId: "b",
    });
    expect(removed.kind === "updated" && removed.snapshot.relationships).toHaveLength(1);

    const cleared = await call(service, {
      op: "clear",
      projectId: "p1",
      expectedRevision: await snapshotRevision(service),
    });
    expect(cleared.kind === "updated" && cleared.snapshot.relationships).toEqual([]);
    const parsed = WorktreeRelationshipsResponseSchema.safeParse({
      type: "worktree_relationships_response",
      payload: cleared,
    });
    expect(parsed.success).toBe(true);
  });

  it("persists across service instances", async () => {
    await add(makeService(), "depends_on", "a", "b");
    const reloaded = await call(makeService(), { op: "snapshot", projectId: "p1" });
    expect(reloaded.kind === "snapshot" && reloaded.snapshot.relationships).toHaveLength(1);
  });

  it("treats a duplicate edge as idempotent", async () => {
    const service = makeService();
    await add(service, "depends_on", "a", "b");
    const revision = await snapshotRevision(service);
    const again = await add(service, "depends_on", "a", "b");
    expect(again.kind === "updated" && again.changed).toBe(false);
    expect(await snapshotRevision(service)).toBe(revision);
  });

  it("rejects self edges", async () => {
    const result = await add(makeService(), "depends_on", "a", "a");
    expect(result.kind === "error" && result.code).toBe("WORKTREE_RELATIONSHIPS_SELF_EDGE");
  });

  it("stores symmetric edges once and reports them from both ends", async () => {
    const service = makeService();
    await add(service, "conflicts_with", "b", "a");
    const duplicate = await add(service, "conflicts_with", "a", "b");
    expect(duplicate.kind === "updated" && duplicate.changed).toBe(false);
    const result = await call(service, { op: "snapshot", projectId: "p1" });
    if (result.kind !== "snapshot") throw new Error("expected snapshot");
    expect(result.snapshot.relationships).toHaveLength(1);
    expect(result.snapshot.relationships[0]).toMatchObject({
      fromWorkspaceId: "a",
      toWorkspaceId: "b",
      symmetric: true,
    });
    expect(relationshipsForWorkspace(result.snapshot, "a")[0]).toMatchObject({
      direction: "symmetric",
      otherWorkspaceId: "b",
    });
    expect(relationshipsForWorkspace(result.snapshot, "b")[0]).toMatchObject({
      direction: "symmetric",
      otherWorkspaceId: "a",
    });
    const counts = relationshipCountsByWorkspace(result.snapshot);
    expect(counts.get("a")?.total).toBe(1);
    expect(counts.get("b")?.byKind.conflicts_with).toBe(1);
  });

  it("reports directional edges with direction and orders them stably", async () => {
    const service = makeService();
    await add(service, "blocks", "a", "b");
    await add(service, "depends_on", "c", "a");
    const result = await call(service, { op: "snapshot", projectId: "p1" });
    if (result.kind !== "snapshot") throw new Error("expected snapshot");
    const views = relationshipsForWorkspace(result.snapshot, "a");
    expect(views.map((v) => [v.kind, v.direction])).toEqual([
      ["depends_on", "incoming"],
      ["blocks", "outgoing"],
    ]);
    const [x, y] = result.snapshot.relationships;
    expect(compareWorktreeRelationships(x, y)).toBeLessThan(0);
  });

  it("returns a typed conflict carrying the snapshot on a stale revision", async () => {
    const service = makeService();
    await add(service, "depends_on", "a", "b");
    const result = await call(service, {
      op: "add",
      projectId: "p1",
      expectedRevision: "stale",
      kind: "depends_on",
      fromWorkspaceId: "b",
      toWorkspaceId: "c",
    });
    expect(result.kind === "error" && result.code).toBe("WORKTREE_RELATIONSHIPS_CONFLICT");
    expect(result.kind === "error" && result.snapshot?.relationships).toHaveLength(1);
  });

  it("serializes concurrent mutations so exactly one wins a revision", async () => {
    const service = makeService();
    const revision = await snapshotRevision(service);
    const base = {
      op: "add",
      projectId: "p1",
      expectedRevision: revision,
      kind: "blocks",
    } as const;
    const results = await Promise.all([
      call(service, { ...base, fromWorkspaceId: "a", toWorkspaceId: "b" }),
      call(service, { ...base, fromWorkspaceId: "b", toWorkspaceId: "c" }),
    ]);
    expect(results.map((r) => r.kind).sort()).toEqual(["error", "updated"]);
  });

  it("denies callers without current authority", async () => {
    const service = makeService();
    const denied = await call(
      service,
      { op: "snapshot", projectId: "p1" },
      {
        ...allowed,
        assertDeveloper: () => {
          throw new Error("viewer");
        },
      },
    );
    expect(denied.kind === "error" && denied.code).toBe("WORKTREE_RELATIONSHIPS_DENIED");

    // Revoked after the directory await: the final fence still denies the response.
    let calls = 0;
    const revokedLate = await call(
      service,
      { op: "snapshot", projectId: "p1" },
      {
        ...allowed,
        assertCurrent: () => {
          calls += 1;
          if (calls > 0) throw new Error("revoked");
        },
      },
    );
    expect(revokedLate.kind === "error" && revokedLate.code).toBe("WORKTREE_RELATIONSHIPS_DENIED");
  });

  it("rejects unknown, archived and foreign-project workspaces", async () => {
    const service = makeService();
    for (const target of ["old", "other", "missing"]) {
      const result = await add(service, "depends_on", "a", target);
      expect(result.kind === "error" && result.code).toBe("WORKTREE_RELATIONSHIPS_NOT_FOUND");
    }
  });

  it("omits edges to archived ends from the snapshot but still lets them be removed", async () => {
    const service = makeService();
    await add(service, "depends_on", "a", "b");
    directory = directory.map((w) =>
      w.workspaceId === "b" ? Object.assign({}, w, { archivedAt: "2026-02-01T00:00:00Z" }) : w,
    );
    const hidden = await call(service, { op: "snapshot", projectId: "p1" });
    expect(hidden.kind === "snapshot" && hidden.snapshot.relationships).toEqual([]);
    const removed = await call(service, {
      op: "remove",
      projectId: "p1",
      expectedRevision: await snapshotRevision(service),
      kind: "depends_on",
      fromWorkspaceId: "a",
      toWorkspaceId: "b",
    });
    expect(removed.kind === "updated" && removed.changed).toBe(true);
  });

  it("rejects host-set kinds from the wire and records them host-side", async () => {
    const service = makeService();
    const wire = await service.handle(
      {
        type: "worktree_relationships_request",
        requestId: "h1",
        action: {
          op: "add",
          projectId: "p1",
          expectedRevision: "0",
          kind: "spawned_by",
          fromWorkspaceId: "a",
          toWorkspaceId: "b",
        },
      },
      allowed,
    );
    expect(wire.kind === "error" && wire.code).toBe("WORKTREE_RELATIONSHIPS_HOST_ONLY_KIND");
    expect(wire.requestId).toBe("h1");

    const input = {
      projectId: "p1",
      kind: "spawned_by",
      fromWorkspaceId: "b",
      toWorkspaceId: "a",
    } as const;
    expect(await service.recordHostRelationship(input)).toBe(true);
    expect(await service.recordHostRelationship(input)).toBe(false);
    const snap = await call(service, { op: "snapshot", projectId: "p1" });
    expect(snap.kind === "snapshot" && snap.snapshot.relationships[0]?.origin).toBe("host");

    // A user clear keeps host edges.
    await call(service, {
      op: "clear",
      projectId: "p1",
      expectedRevision: await snapshotRevision(service),
    });
    const after = await call(service, { op: "snapshot", projectId: "p1" });
    expect(after.kind === "snapshot" && after.snapshot.relationships).toHaveLength(1);
  });

  it("enforces the per-project bound with WORKTREE_RELATIONSHIPS_LIMIT", async () => {
    const edges = Array.from({ length: 500 }, (_, i) => ({
      kind: "depends_on" as const,
      fromWorkspaceId: "a",
      toWorkspaceId: `t${i}`,
      symmetric: false,
      origin: "user" as const,
      createdAt: "2026-01-01T00:00:00Z",
    }));
    const store = new WorktreeRelationshipsStore(home);
    store.save({
      projectId: "p1",
      revision: "full",
      relationships: edges,
      updatedAt: "2026-01-01T00:00:00Z",
    });
    const service = makeService(store);
    const result = await call(service, {
      op: "add",
      projectId: "p1",
      expectedRevision: "full",
      kind: "blocks",
      fromWorkspaceId: "a",
      toWorkspaceId: "b",
    });
    expect(result.kind === "error" && result.code).toBe("WORKTREE_RELATIONSHIPS_LIMIT");
  });

  it("enforces the project-count and state-size bounds", () => {
    const edge = {
      kind: "depends_on" as const,
      fromWorkspaceId: "a",
      toWorkspaceId: "b",
      symmetric: false,
      origin: "user" as const,
      createdAt: "2026-01-01T00:00:00Z",
    };
    const store = new WorktreeRelationshipsStore(home);
    for (let i = 0; i < 500; i += 1) {
      store.save({
        projectId: `proj${i}`,
        revision: "r",
        relationships: [edge],
        updatedAt: "2026-01-01T00:00:00Z",
      });
    }
    expect(() =>
      store.save({
        projectId: "one-too-many",
        revision: "r",
        relationships: [],
        updatedAt: "2026-01-01T00:00:00Z",
      }),
    ).toThrow(/limit/i);

    const small = new WorktreeRelationshipsStore(path.join(home, "small"), { maxStateBytes: 100 });
    expect(() =>
      small.save({
        projectId: "p",
        revision: "r",
        relationships: [edge],
        updatedAt: "2026-01-01T00:00:00Z",
      }),
    ).toThrow();
  });

  it("throws on corrupt storage and never replaces it", async () => {
    const file = path.join(home, "worktree-relationships", "state.json");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, "{not json");
    expect(() => new WorktreeRelationshipsStore(home)).toThrow(WorktreeRelationshipsStorageError);
    expect(readFileSync(file, "utf8")).toBe("{not json");

    writeFileSync(file, JSON.stringify({ version: 1, projects: [{ nope: true }] }));
    expect(() => makeService()).toThrow(WorktreeRelationshipsStorageError);
    expect(readFileSync(file, "utf8")).toContain("nope");
  });

  it("returns INVALID for malformed requests", async () => {
    const result = await makeService().handle({ type: "nope", requestId: "x" }, allowed);
    expect(result.kind === "error" && result.code).toBe("WORKTREE_RELATIONSHIPS_INVALID");
  });
});
