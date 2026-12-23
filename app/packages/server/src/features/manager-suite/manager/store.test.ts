import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ManagerStore, managerDigest } from "./index.js";
import { fixtureTime, placement, proposal, task, team } from "./test-fixtures.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

describe("Manager durable metadata", () => {
  it("optional absent metadata has a deterministic digest distinct from explicit null and text", () => {
    expect(managerDigest(undefined)).toBe(managerDigest(undefined));
    expect(managerDigest(undefined)).not.toBe(managerDigest(null));
    expect(managerDigest(undefined)).not.toBe(managerDigest("undefined"));
  });
  let directory: string;
  let stores: ManagerStore[];
  const file = () => path.join(directory, "manager.sqlite");
  const open = (hostId = "host") => {
    const store = new ManagerStore(file(), hostId, () => fixtureTime);
    stores.push(store);
    return store;
  };
  const bind = (store: ManagerStore, principalKey = "owner", agentId = "manager") => {
    const scope = { kind: "host" as const };
    const { record } = store.reserveResolution(scope, principalKey);
    return store.bindResolution(store.beginResolution(record), { agentId, workspaceId: "chats" });
  };
  const raw = () => {
    const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
    return new DatabaseSync(file());
  };
  beforeEach(async () => {
    directory = await createTempDir("amble-manager-store-", { cleanup: "manual" });
    stores = [];
  });
  afterEach(async () => {
    stores.forEach((store) => store.close());
    if (
      path.dirname(directory) !== path.resolve(tmpdir()) ||
      !path.basename(directory).startsWith("amble-manager-store-")
    )
      throw new Error("Invalid temporary cleanup target");
    await removeTempDir(directory);
  });

  it("resolves one host identity across clients and storage reconstruction", () => {
    const first = open();
    const second = open();
    const reserved = first.reserveResolution({ kind: "host" }, "owner");
    const duplicate = second.reserveResolution({ kind: "host" }, "owner");
    expect(duplicate.fresh).toBe(false);
    expect(duplicate.record.managerId).toBe(reserved.record.managerId);
    const allocating = first.beginResolution(reserved.record);
    const identity = first.bindResolution(allocating, { agentId: "manager", workspaceId: "chats" });
    expect(open().getResolution({ kind: "host" })?.identity).toEqual(identity);
    expect(() =>
      second.bindResolution(allocating, { agentId: "replacement", workspaceId: "chats" }),
    ).toThrow("MANAGER_SCOPE_INVALID");
  });

  it("does not disclose or reuse the Owner manager for another access domain", () => {
    const store = open();
    const identity = bind(store);
    expect(() => store.reserveResolution({ kind: "host" }, "developer")).toThrow(
      "MANAGER_ACCESS_DENIED",
    );
    expect(() => store.requireManager(identity.id, "developer")).toThrow("MANAGER_ACCESS_DENIED");
    expect(() => store.page(identity.id, "developer")).toThrow("MANAGER_ACCESS_DENIED");
  });

  it("binds a project manager to the existing exact chat and workspace", () => {
    const store = open();
    const scope = {
      kind: "project" as const,
      projectId: "project",
      workspaceId: "workspace",
      agentId: "current-chat",
    };
    const record = store.beginResolution(store.reserveResolution(scope, "developer").record);
    expect(() =>
      store.bindResolution(record, { agentId: "other-chat", workspaceId: "workspace" }),
    ).toThrow("MANAGER_SCOPE_INVALID");
    expect(
      store.bindResolution(record, { agentId: scope.agentId, workspaceId: scope.workspaceId })
        .scope,
    ).toEqual(scope);
  });

  it("preserves interrupted allocation without silently reserving a new identity", () => {
    const store = open();
    const allocating = store.beginResolution(
      store.reserveResolution({ kind: "host" }, "owner").record,
    );
    store.markResolutionUncertain(allocating);
    const recovered = open().reserveResolution({ kind: "host" }, "owner");
    expect(recovered.record.managerId).toBe(allocating.managerId);
    expect(recovered.record.state).toBe("uncertain");
    expect(() => store.beginResolution(recovered.record)).toThrow("MANAGER_EXECUTION_UNCERTAIN");
  });

  it("makes edits CAS-bound across independent storage instances", () => {
    const store = open();
    const identity = bind(store);
    const mutation = { managerId: identity.id, principalKey: "owner" };
    const created = store.saveTeam({ ...mutation, requestId: "create", team: team() });
    const second = open();
    const saved = second.saveTeam({
      ...mutation,
      requestId: "edit",
      expectedRevision: created.revision,
      team: { ...team(), name: "Finance research" },
    });
    expect(() =>
      store.saveTeam({
        ...mutation,
        requestId: "stale",
        expectedRevision: created.revision,
        team: { ...team(), name: "Stale" },
      }),
    ).toThrow("MANAGER_REVISION_CONFLICT");
    expect(store.getTeam(created.id, "owner")).toEqual(saved);
    expect(store.requireManager(identity.id, "owner").revision).toBe(2);
  });

  it("replays the exact saved response after a lost reply and rejects changed request values", () => {
    const store = open();
    const identity = bind(store);
    const input = {
      managerId: identity.id,
      principalKey: "owner",
      requestId: "create",
      team: team(),
    };
    const created = store.saveTeam(input);
    store.saveTeam({
      ...input,
      requestId: "edit",
      expectedRevision: 0,
      team: { ...team(), name: "Updated" },
    });
    expect(open().saveTeam(input)).toEqual(created);
    expect(() => store.saveTeam({ ...input, team: { ...team(), name: "Different" } })).toThrow(
      "MANAGER_INVALID_REQUEST",
    );
    expect(store.requireManager(identity.id, "owner").revision).toBe(2);
  });

  it("rechecks captured authority at the transaction and rolls back failed mutations", () => {
    const store = open();
    const identity = bind(store);
    let checks = 0;
    expect(() =>
      store.saveTeam({
        managerId: identity.id,
        principalKey: "owner",
        requestId: "revoked",
        team: team(),
        assertCurrent: () => {
          if (++checks === 2) throw new Error("revoked");
        },
      }),
    ).toThrow("MANAGER_STORAGE_FAILED");
    expect(store.getTeam("team", "owner")).toBeNull();
    expect(store.getSpecialist("specialist-team", "owner")).toBeNull();
    expect(store.requireManager(identity.id, "owner").revision).toBe(0);
  });

  it("retains original parentage and rejects conversation retargeting", () => {
    const store = open();
    const identity = bind(store);
    const mutation = { managerId: identity.id, principalKey: "owner" };
    const created = store.saveTeam({ ...mutation, requestId: "create", team: team() });
    for (const field of ["parentAgentId", "workspaceId", "projectId", "hostId"] as const) {
      const edited = team();
      edited.members[0].placements[0][field] = "different";
      expect(() =>
        store.saveTeam({ ...mutation, requestId: field, expectedRevision: 0, team: edited }),
      ).toThrow("MANAGER_SCOPE_INVALID");
    }
    expect(store.getTeam(created.id, "owner")).toEqual(created);
  });

  it("keeps specialist history after team removal and supports reusing its stable identity", () => {
    const store = open();
    const identity = bind(store);
    const mutation = { managerId: identity.id, principalKey: "owner" };
    const initial = team();
    store.saveTeam({ ...mutation, requestId: "create", team: initial });
    store.saveTeam({
      ...mutation,
      requestId: "remove",
      expectedRevision: 0,
      team: { ...initial, members: [] },
    });
    const reused = store.saveTeam({
      ...mutation,
      requestId: "reuse",
      team: { ...initial, id: "second-team" },
    });
    expect(reused.members[0].id).toBe(initial.members[0].id);
    expect(open().getSpecialist(initial.members[0].id, "owner")?.placements).toEqual(
      initial.members[0].placements,
    );
  });

  it("prevents a second specialist identity borrowing an existing conversation", () => {
    const store = open();
    const identity = bind(store);
    const mutation = { managerId: identity.id, principalKey: "owner" };
    store.saveTeam({ ...mutation, requestId: "create", team: team() });
    const another = team("second");
    another.members[0].placements = team().members[0].placements;
    expect(() => store.saveTeam({ ...mutation, requestId: "borrow", team: another })).toThrow(
      "MANAGER_SCOPE_INVALID",
    );
  });

  it("updates every referencing team after rollover and rejects an old shared-team edit", () => {
    const store = open();
    const identity = bind(store);
    const mutation = { managerId: identity.id, principalKey: "owner" };
    const original = team();
    store.saveTeam({ ...mutation, requestId: "create", team: original });
    store.saveTeam({ ...mutation, requestId: "reuse", team: { ...original, id: "shared-team" } });
    store.rollover({
      ...mutation,
      requestId: "rollover",
      teamId: "team",
      specialistId: "specialist-team",
      expectedRevision: 0,
      placement: { ...placement("successor"), predecessorAgentId: "worker-team" },
    });
    const shared = open().getTeam("shared-team", "owner")!;
    expect(shared.revision).toBe(1);
    expect(shared.members[0].placements.at(-1)?.agentId).toBe("successor");
    expect(() =>
      store.saveTeam({
        ...mutation,
        requestId: "stale-shared",
        expectedRevision: 0,
        team: { ...original, id: "shared-team" },
      }),
    ).toThrow("MANAGER_REVISION_CONFLICT");
  });

  it("stores actual native identity privately and rejects replacement under the same agent ID", () => {
    const store = open();
    const identity = bind(store);
    const input = {
      managerId: identity.id,
      principalKey: "owner",
      requestId: "create",
      team: team(),
      conversations: { "worker-team": { provider: "codex", nativeId: "thread-original" } },
    };
    store.saveTeam(input);
    expect(() =>
      store.saveTeam({
        ...input,
        requestId: "replace",
        expectedRevision: 0,
        conversations: { "worker-team": { provider: "codex", nativeId: "thread-replacement" } },
      }),
    ).toThrow("MANAGER_SCOPE_INVALID");
    expect(JSON.stringify(store.page(identity.id, "owner"))).not.toContain("thread-original");
  });

  it("rolls over within fixed placement, preserving predecessor and retry identity", () => {
    const store = open();
    const identity = bind(store);
    const mutation = { managerId: identity.id, principalKey: "owner" };
    store.saveTeam({ ...mutation, requestId: "create", team: team() });
    const input = {
      ...mutation,
      requestId: "rollover",
      expectedRevision: 0,
      teamId: "team",
      specialistId: "specialist-team",
      placement: { ...placement("successor"), predecessorAgentId: "worker-team" },
    };
    const result = store.rollover(input);
    expect(result.members[0].placements.map((item) => item.agentId)).toEqual([
      "worker-team",
      "successor",
    ]);
    expect(open().rollover(input)).toEqual(result);
    expect(() =>
      store.rollover({
        ...input,
        requestId: "escape",
        expectedRevision: 1,
        placement: { ...input.placement, agentId: "escaped", projectId: "elsewhere" },
      }),
    ).toThrow("MANAGER_SCOPE_INVALID");
  });

  it("keeps task identity, private approval and proposal revision across progress changes", () => {
    const store = open();
    const identity = bind(store);
    const mutation = { managerId: identity.id, principalKey: "owner" };
    const inputTask = task(identity.id);
    inputTask.approved = {
      proposalRevision: 0,
      proposalDigest: inputTask.proposal.digest,
      approvedAt: fixtureTime,
      requestId: "approved-by-human",
    };
    const created = store.saveTask({
      ...mutation,
      requestId: "create",
      task: inputTask,
      authorityKey: "private-grant",
    });
    const progressed = store.saveTask({
      ...mutation,
      requestId: "progress",
      expectedRevision: 0,
      task: { ...created, approved: undefined, state: "working" },
    });
    expect(progressed.revision).toBe(1);
    expect(progressed.proposal.revision).toBe(0);
    expect(progressed.approved).toEqual(created.approved);
    expect(open().getTask(created.id, "owner")?.approvedEnvelope).toEqual(created.proposal);
    expect(JSON.stringify(store.page(identity.id, "owner"))).not.toContain("private-grant");
  });

  it("invalidates approval/review on proposal edits and review on result changes", () => {
    const store = open();
    const identity = bind(store);
    const mutation = { managerId: identity.id, principalKey: "owner" };
    const original = task(identity.id);
    original.approved = {
      proposalRevision: 0,
      proposalDigest: original.proposal.digest,
      approvedAt: fixtureTime,
      requestId: "approval",
    };
    original.review = {
      attemptId: "review",
      resultRevision: 0,
      status: "passed",
      outputDigests: [],
      summary: "Reviewed",
    };
    const created = store.saveTask({
      ...mutation,
      requestId: "create",
      task: original,
      authorityKey: "grant",
    });
    const resultChanged = store.saveTask({
      ...mutation,
      requestId: "result",
      expectedRevision: 0,
      task: { ...created, resultRevision: 1 },
    });
    expect(resultChanged.review).toBeUndefined();
    expect(resultChanged.approved).toEqual(created.approved);
    const edited = store.saveTask({
      ...mutation,
      requestId: "edit",
      expectedRevision: 1,
      task: { ...resultChanged, approved: undefined, proposal: proposal(1) },
    });
    expect(edited.state).toBe("awaiting_approval");
    expect(edited.approved).toBeUndefined();
    expect(store.getTask(edited.id, "owner")?.approvedEnvelope).toBeUndefined();
  });

  it("rejects silently replacing approval authority or changing outputs without a new result revision", () => {
    const store = open();
    const identity = bind(store);
    const mutation = { managerId: identity.id, principalKey: "owner" };
    const original = task(identity.id);
    original.approved = {
      proposalRevision: 0,
      proposalDigest: original.proposal.digest,
      approvedAt: fixtureTime,
      requestId: "approval",
    };
    const created = store.saveTask({
      ...mutation,
      requestId: "create",
      task: original,
      authorityKey: "captured-grant",
    });
    expect(() =>
      store.saveTask({
        ...mutation,
        requestId: "broaden",
        expectedRevision: 0,
        task: created,
        authorityKey: "different-grant",
      }),
    ).toThrow("MANAGER_ACCESS_DENIED");
    const deliverable = {
      id: "file",
      name: "Report",
      mimeType: "text/plain",
      ...placement(),
      path: "report.txt",
      fileReference: "reference",
      revision: "file-revision",
      digest: "a".repeat(64),
      sizeBytes: 10,
      availability: "available" as const,
    };
    delete (deliverable as { parentAgentId?: string | null }).parentAgentId;
    expect(() =>
      store.saveTask({
        ...mutation,
        requestId: "output",
        expectedRevision: 0,
        task: { ...created, deliverables: [deliverable] },
      }),
    ).toThrow("MANAGER_REVISION_CONFLICT");
    expect(store.getTask(created.id, "owner")?.task).toEqual(created);
  });

  it("pages beyond a message bound without imposing a total team limit", () => {
    const store = open();
    const identity = bind(store);
    for (let index = 0; index < 105; index++)
      store.saveTeam({
        managerId: identity.id,
        principalKey: "owner",
        requestId: `create-${index}`,
        team: { ...team(`team-${index}`), members: [] },
      });
    const first = store.page(identity.id, "owner");
    const second = store.page(identity.id, "owner", first.nextCursor!);
    expect(first.teams).toHaveLength(100);
    expect(second.teams).toHaveLength(5);
    expect(second.nextCursor).toBeNull();
    expect(new Set([...first.teams, ...second.teams].map((item) => item.id)).size).toBe(105);
    expect(() => store.page(identity.id, "owner", "unknown-cursor")).toThrow(
      "MANAGER_INVALID_REQUEST",
    );
  });

  it("fails closed on corrupt JSON while retaining bytes and original records", async () => {
    const store = open();
    bind(store);
    const database = raw();
    database.prepare("UPDATE manager_records SET body=? WHERE kind='manager'").run("{corrupt");
    database.close();
    const bytes = await readFile(file());
    expect(() => open().page(store.getResolution({ kind: "host" })!.managerId, "owner")).toThrow(
      "MANAGER_STORAGE_FAILED",
    );
    expect(await readFile(file())).toEqual(bytes);
  });

  it("refuses another host or unknown schema without resetting the database", async () => {
    const store = open();
    bind(store);
    expect(() => open("other-host")).toThrow("MANAGER_STORAGE_FAILED");
    const database = raw();
    database.exec("PRAGMA user_version=9");
    database.close();
    const bytes = await readFile(file());
    expect(() => open()).toThrow("MANAGER_STORAGE_FAILED");
    expect(await readFile(file())).toEqual(bytes);
  });

  it("does not replace a file that is not a metadata database", async () => {
    await writeFile(file(), "retain this damaged data");
    expect(() => open()).toThrow("MANAGER_STORAGE_FAILED");
    expect(await readFile(file(), "utf8")).toBe("retain this damaged data");
  });

  it("hashes canonical values without depending on object insertion order", () => {
    expect(managerDigest({ second: [1, 2], first: "value" })).toBe(
      managerDigest({ first: "value", second: [1, 2] }),
    );
    expect(managerDigest({ first: "value", second: [2, 1] })).not.toBe(
      managerDigest({ first: "value", second: [1, 2] }),
    );
  });

  it("binds approval digests to locale-independent key order with exact canonical bytes", () => {
    const canonical = '{"A":1,"_":2,"a":3,"é":4}';
    const expected = createHash("sha256").update(canonical).digest("hex");
    expect(managerDigest({ é: 4, a: 3, _: 2, A: 1 })).toBe(expected);
    expect(managerDigest({ a: 3, A: 1, é: 4, _: 2 })).toBe(expected);
  });
});
