import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  TaskQueueStore,
  QueuedTaskContractSchema,
  validateTaskGraph,
  type QueuedTask,
} from "./task-queue-store.js";

describe("durable Multitask task graph and leases", () => {
  let directory: string;
  let stores: TaskQueueStore[];
  const open = () => {
    const store = new TaskQueueStore(path.join(directory, "tasks.sqlite"));
    stores.push(store);
    return store;
  };
  const task = (id: string, dependsOn: string[] = []) => ({
    id,
    agentId: `agent-${id}`,
    objective: `Complete ${id}`,
    dependsOn,
    expectedOutputs: [`artifact-${id}`],
    completionCriteria: ["Verification passes"],
  });
  const enqueue = (store: TaskQueueStore, tasks = [task("one"), task("two")]) =>
    store.enqueue({
      parentId: "parent",
      requestId: "request",
      authorityKey: "device:one",
      tasks,
      now: 0,
    });
  const transition = (
    store: TaskQueueStore,
    current: QueuedTask,
    update: Parameters<TaskQueueStore["transition"]>[0]["update"],
    now = 1,
  ) =>
    store.transition({
      parentId: "parent",
      requestId: "request",
      taskId: current.id,
      token: current.lease!.token,
      now,
      update,
    });
  const complete = (store: TaskQueueStore, current: QueuedTask, success = true) => {
    const running = transition(store, current, { kind: "dispatch" });
    return transition(store, running, { kind: "finish", success, result: "Verified result" }, 2);
  };
  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "multitask-task-queue-"));
    stores = [];
  });
  afterEach(async () => {
    for (const store of stores) store.close();
    await rm(directory, { recursive: true, force: true });
  });

  it("pending work protects both its parent and exact child from unloading", () => {
    const store = open();
    expect(store.hasPendingAgentWork("parent")).toBe(false);
    enqueue(store);
    expect(store.hasPendingAgentWork("parent")).toBe(true);
    expect(store.hasPendingAgentWork("agent-one")).toBe(true);
    expect(store.hasPendingAgentWork("unrelated")).toBe(false);
  });

  it("reconstructs exact contracts and returns the original identity for a replay", () => {
    const first = enqueue(open());
    const recovered = open();
    expect(recovered.get("parent", "request")).toEqual(first);
    expect(enqueue(recovered)).toEqual(first);
    expect(() => enqueue(recovered, [task("different")])).toThrow("different tasks or authority");
    expect(() =>
      recovered.enqueue({
        parentId: "parent",
        requestId: "request",
        authorityKey: "host",
        tasks: [task("one"), task("two")],
        now: 1,
      }),
    ).toThrow("different tasks or authority");
    expect(recovered.get("parent", "request")).toEqual(first);
  });

  it("resumes selected proven waiting rows with the same identity, attempt count and contracts across reopen", () => {
    const store = open();
    const before = enqueue(store);
    const leased = store.claim("parent", "request", "worker", 0, 100)!;
    const current = store.get("parent", "request")!;
    const cancelled = store.cancel("parent", "request", current.revision, 1, true);
    const rows = [
      {
        contract: QueuedTaskContractSchema.parse(leased),
        attempts: leased.attempts,
        availableAt: leased.availableAt,
      },
    ];
    const recovered = open();
    const resumed = recovered.resumeWaiting({
      parentId: "parent",
      requestId: "request",
      revision: cancelled.revision,
      authorityKey: before.authorityKey,
      rows,
      now: 2,
      assertCurrent() {},
    });
    expect(resumed.id).toBe(before.id);
    expect(resumed.digest).toBe(before.digest);
    expect(resumed.tasks[0]).toMatchObject({
      id: leased.id,
      agentId: leased.agentId,
      phase: "queued",
      attempts: 1,
      availableAt: leased.availableAt,
    });
    expect(QueuedTaskContractSchema.parse(resumed.tasks[0])).toEqual(rows[0].contract);
    expect(resumed.tasks[1].phase).toBe("cancelled");
    expect(open().get("parent", "request")).toEqual(resumed);
    expect(() =>
      recovered.resumeWaiting({
        parentId: "parent",
        requestId: "request",
        revision: cancelled.revision,
        authorityKey: before.authorityKey,
        rows,
        now: 3,
        assertCurrent() {},
      }),
    ).toThrow("state or authority changed");
  });

  it("rejects changed authority, revision, body, attempts or availability without partial row changes", () => {
    const store = open();
    const before = enqueue(store);
    const cancelled = store.cancel("parent", "request", before.revision, 1, true);
    const input = {
      parentId: "parent",
      requestId: "request",
      revision: cancelled.revision,
      authorityKey: before.authorityKey,
      rows: cancelled.tasks.map((row) => ({
        contract: QueuedTaskContractSchema.parse(row),
        attempts: row.attempts,
        availableAt: row.availableAt,
      })),
      now: 2,
      assertCurrent() {},
    };
    const variants = [
      { ...input, authorityKey: "other-issuer" },
      { ...input, revision: input.revision - 1 },
      ...["body", "attempts", "availability"].map((change) =>
        Object.assign({}, input, {
          rows: [
            input.rows[0],
            {
              ...input.rows[1],
              contract:
                change === "body"
                  ? { ...input.rows[1].contract, objective: "Changed work" }
                  : input.rows[1].contract,
              attempts: change === "attempts" ? 1 : 0,
              availableAt: change === "availability" ? 10 : 0,
            },
          ],
        }),
      ),
    ];
    for (const variant of variants) {
      expect(() => store.resumeWaiting(variant)).toThrow();
      expect(store.get("parent", "request")).toEqual(cancelled);
    }
    let checks = 0;
    expect(() =>
      store.resumeWaiting({
        ...input,
        assertCurrent() {
          if (++checks === 2) throw new Error("revoked during transaction");
        },
      }),
    ).toThrow();
    expect(store.get("parent", "request")).toEqual(cancelled);
  });

  it.each(["initializing", "running", "cancelled-message", "recovery_required"])(
    "refuses %s native acceptance as waiting resume evidence",
    (phase) => {
      const store = open();
      enqueue(store, [task("one")]);
      const claimed = store.claim("parent", "request", "worker", 0, 100)!;
      transition(store, claimed, { kind: phase === "initializing" ? "initialize" : "dispatch" });
      if (phase === "cancelled-message")
        store.cancel("parent", "request", store.get("parent", "request")!.revision, 2);
      if (phase === "recovery_required") store.claim("parent", "request", "other-worker", 101, 100);
      const current = store.get("parent", "request")!;
      expect(() =>
        store.resumeWaiting({
          parentId: "parent",
          requestId: "request",
          revision: current.revision,
          authorityKey: current.authorityKey,
          rows: [
            {
              contract: QueuedTaskContractSchema.parse(claimed),
              attempts: claimed.attempts,
              availableAt: claimed.availableAt,
            },
          ],
          now: 102,
          assertCurrent() {},
        }),
      ).toThrow("exactly proven unstarted");
      expect(store.get("parent", "request")).toEqual(current);
    },
  );

  it("preserves uncertain initialization across storage reconstruction instead of reclaiming or cancelling it as waiting", () => {
    const store = open();
    enqueue(store, [task("one")]);
    const claimed = store.claim("parent", "request", "worker", 0, 100)!;
    transition(store, claimed, { kind: "initialize" });
    const revision = store.get("parent", "request")!.revision;
    expect(store.cancel("parent", "request", revision, 2, true).tasks[0].phase).toBe(
      "initializing",
    );
    expect(() => transition(store, claimed, { kind: "defer", delayMs: 0 }, 3)).toThrow(
      "without prompt effects",
    );
    const recovered = open();
    expect(recovered.claim("parent", "request", "replacement", 101, 100)).toBeNull();
    expect(recovered.get("parent", "request")!.tasks[0]).toMatchObject({
      agentId: "agent-one",
      phase: "recovery_required",
      reason: "lease_expired",
    });
  });

  it.each([
    [task("a", ["b"]), task("b", ["a"])],
    [task("a", ["a"])],
    [task("a", ["missing"])],
    [task("a"), task("a")],
    [task("a"), task("b", ["a", "a"])],
  ])("rejects an invalid dependency graph without publishing it: %j", (...tasks) => {
    const store = open();
    expect(() => enqueue(store, tasks)).toThrow();
    expect(store.list()).toEqual([]);
  });

  it("does not impose a worker ceiling and claims independent tasks across competing stores exactly once", () => {
    const first = open(),
      second = open();
    const tasks = Array.from({ length: 25 }, (_, index) => task(String(index)));
    enqueue(first, tasks);
    const claims: QueuedTask[] = [];
    for (let index = 0; index < tasks.length; index++)
      claims.push(
        (index % 2 ? first : second).claim("parent", "request", `worker-${index}`, 0, 100)!,
      );
    expect(new Set(claims.map((claim) => claim.id)).size).toBe(25);
    expect(new Set(claims.map((claim) => claim.lease!.token)).size).toBe(25);
    expect(first.claim("parent", "request", "other", 0, 100)).toBeNull();
  });

  it("delays dependent tasks and retains structured predecessor contracts and results", () => {
    const store = open();
    enqueue(store, [task("c", ["a", "b"]), task("b"), task("a")]);
    const first = store.claim("parent", "request", "worker", 0, 100)!;
    const second = store.claim("parent", "request", "worker", 0, 100)!;
    expect([first.id, second.id]).toEqual(["b", "a"]);
    complete(store, first);
    expect(store.claim("parent", "request", "worker", 3, 100)).toBeNull();
    complete(store, second);
    expect(store.claim("parent", "request", "worker", 3, 100)?.id).toBe("c");
    expect(store.get("parent", "request")?.tasks[1]).toMatchObject({
      phase: "completed",
      result: "Verified result",
      expectedOutputs: ["artifact-b"],
    });
  });

  it("propagates dependency failures in reverse order while allowing an explicit continuation contract", () => {
    const store = open();
    const tasks = [
      task("c", ["b"]),
      task("b", ["a"]),
      task("a"),
      { ...task("d", ["a"]), onDependencyFailure: "continue" },
    ];
    store.enqueue({
      parentId: "parent",
      requestId: "request",
      authorityKey: "host",
      tasks,
      now: 0,
    });
    complete(store, store.claim("parent", "request", "worker", 0, 100)!, false);
    expect(store.claim("parent", "request", "worker", 3, 100)?.id).toBe("d");
    expect(
      store
        .get("parent", "request")
        ?.tasks.slice(0, 2)
        .map((value) => value.phase),
    ).toEqual(["blocked", "blocked"]);
  });

  it("reclaims a pre-dispatch lease but fences the old worker and preserves uncertain admitted work", () => {
    const store = open();
    enqueue(store);
    const expired = store.claim("parent", "request", "old", 0, 10)!;
    const replacement = open().claim("parent", "request", "new", 10, 100)!;
    expect(replacement.id).toBe(expired.id);
    expect(replacement.lease!.token).not.toBe(expired.lease!.token);
    expect(() => transition(store, expired, { kind: "dispatch" }, 11)).toThrow(
      "lease is no longer current",
    );
    transition(store, replacement, { kind: "dispatch" }, 11);
    expect(store.claim("parent", "request", "after-crash", 111, 100)?.id).toBe("two");
    expect(store.get("parent", "request")?.tasks[0]).toMatchObject({
      phase: "recovery_required",
      reason: "lease_expired",
      messageId: expect.any(String),
    });
    expect(() => transition(store, replacement, { kind: "finish", success: true }, 112)).toThrow(
      "lease is no longer current",
    );
  });

  it("renews a current lease and defers only work that has not crossed prompt admission", () => {
    const store = open();
    enqueue(store, [task("one")]);
    const claim = store.claim("parent", "request", "worker", 0, 10)!;
    const renewed = transition(store, claim, { kind: "renew", leaseMs: 100 }, 9);
    expect(renewed.lease?.expiresAt).toBe(109);
    transition(store, renewed, { kind: "defer", delayMs: 20 }, 10);
    expect(store.claim("parent", "request", "worker", 29, 100)).toBeNull();
    const retry = store.claim("parent", "request", "worker", 30, 100)!;
    expect(retry.attempts).toBe(2);
    const running = transition(store, retry, { kind: "dispatch" }, 31);
    expect(() => transition(store, running, { kind: "defer", delayMs: 10 }, 32)).toThrow(
      "without prompt effects",
    );
    expect(store.get("parent", "request")?.tasks[0].phase).toBe("running");
  });

  it("cancels with a fresh revision, fences outstanding leases and isolates parents", () => {
    const store = open();
    const batch = enqueue(store);
    const claim = store.claim("parent", "request", "worker", 0, 100)!;
    expect(() => store.cancel("parent", "request", batch.revision, 1)).toThrow("state changed");
    expect(store.get("other-parent", "request")).toBeNull();
    expect(store.list({ parentId: "other-parent" })).toEqual([]);
    expect(() => store.cancel("other-parent", "request", 1, 1)).toThrow(
      "not found for this coordinator",
    );
    const current = store.get("parent", "request")!;
    expect(
      store
        .cancel("parent", "request", current.revision, 1)
        .tasks.every((value) => value.phase === "cancelled"),
    ).toBe(true);
    expect(() => transition(store, claim, { kind: "dispatch" }, 2)).toThrow(
      "lease is no longer current",
    );
    expect(store.list({ activeOnly: true })).toEqual([]);
    expect(store.get("parent", "request")?.tasks).toHaveLength(2);
  });

  it("paginates active batches without hiding further execution capacity", () => {
    const store = open();
    for (let index = 0; index < 3; index++)
      store.enqueue({
        parentId: "parent",
        requestId: String(index),
        authorityKey: "host",
        tasks: [task("one")],
        now: 0,
      });
    const first = store.list({ activeOnly: true, limit: 2 });
    const second = store.list({ activeOnly: true, limit: 2, after: first.at(-1)!.id });
    expect([...first, ...second].map((batch) => batch.id)).toEqual(
      store.list().map((batch) => batch.id),
    );
    expect(second).toHaveLength(1);
  });

  it("cancels waiting tasks while retaining the admitted turn's lease and truthful running state", () => {
    const store = open();
    enqueue(store);
    const claim = store.claim("parent", "request", "worker", 0, 100)!;
    const running = transition(store, claim, { kind: "dispatch" });
    const batch = store.get("parent", "request")!;
    const cancelled = store.cancel("parent", "request", batch.revision, 2, true);
    expect(cancelled.tasks.map((item) => item.phase)).toEqual(["running", "cancelled"]);
    expect(cancelled.tasks[0].lease).toEqual(running.lease);
    expect(transition(store, running, { kind: "finish", success: true }, 3).phase).toBe(
      "completed",
    );
  });

  it("validates a deep graph iteratively", () => {
    const tasks = Array.from({ length: 12000 }, (_, index) =>
      task(String(index), index ? [String(index - 1)] : []),
    );
    expect(validateTaskGraph(tasks)).toHaveLength(12000);
  });

  it("rolls back a rejected database write without publishing tasks or exposing storage diagnostics", () => {
    const store = open();
    const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
    const database = new DatabaseSync(path.join(directory, "tasks.sqlite"));
    try {
      database.exec(
        "CREATE TRIGGER reject_insert BEFORE INSERT ON multitask_batches BEGIN SELECT RAISE(ABORT, 'private-storage-detail'); END",
      );
      expect(() => enqueue(store)).toThrow("Task metadata could not be saved");
      expect(() => enqueue(store)).not.toThrow("private-storage-detail");
      expect(store.list()).toEqual([]);
      database.exec("DROP TRIGGER reject_insert");
      expect(enqueue(store).tasks).toHaveLength(2);
    } finally {
      database.close();
    }
  });

  it("preserves corrupt records and fails closed rather than overwriting them on replay", () => {
    const store = open();
    const batch = enqueue(store);
    const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
    const database = new DatabaseSync(path.join(directory, "tasks.sqlite"));
    try {
      database
        .prepare("UPDATE multitask_batches SET body=? WHERE id=?")
        .run("invalid-private-json", batch.id);
      expect(() => enqueue(store)).toThrow("Saved task metadata is invalid");
      expect(
        database.prepare("SELECT body FROM multitask_batches WHERE id=?").get(batch.id).body,
      ).toBe("invalid-private-json");
    } finally {
      database.close();
    }
  });
});
