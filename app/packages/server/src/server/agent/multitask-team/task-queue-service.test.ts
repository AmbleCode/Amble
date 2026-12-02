import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { TaskQueueStore } from "./task-queue-store.js";
import { QueuedTaskContractSchema } from "./task-queue-store.js";
import { TaskQueueBusy, TaskQueueService, type TaskQueuePorts } from "./task-queue-service.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const contracts = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    id: `task-${index}`,
    agentId: `agent-${index}`,
    objective: `Objective ${index}`,
  }));
async function fixture(overrides: Partial<TaskQueuePorts> = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), "multitask-task-service-"));
  const store = new TaskQueueStore(path.join(directory, "queue.sqlite"));
  const running: Array<{
    id: string;
    prompt: string;
    done: ReturnType<typeof deferred<{ success: boolean; result?: string }>>;
  }> = [];
  const unsubscribe = vi.fn();
  let now = 0;
  const ports: TaskQueuePorts = {
    authorize: async () => ({ key: "host", assertCanRun() {} }),
    prepare: async (_batch, task) => ({
      assertCanRun() {},
      dispose() {},
      run: async (prompt, _messageId, assertCanRun) => {
        assertCanRun();
        const done = deferred<{ success: boolean; result?: string }>();
        running.push({ id: task.id, prompt, done });
        return done.promise;
      },
    }),
    subscribe: () => unsubscribe,
    now: () => now,
    warn: vi.fn(),
    ...overrides,
  };
  const service = new TaskQueueService(store, ports);
  return {
    store,
    storePath: path.join(directory, "queue.sqlite"),
    running,
    ports,
    service,
    unsubscribe,
    advance(value: number) {
      now = value;
      service.wake();
    },
    enqueue(tasks = contracts(2)) {
      return service.enqueue({ parentId: "parent", requestId: "request", tasks });
    },
    batch() {
      return store.get("parent", "request")!;
    },
    phases() {
      return store.get("parent", "request")!.tasks.map((task) => task.phase);
    },
    async close() {
      service.stop();
      for (const task of running) task.done.resolve({ success: false });
      await new Promise((resolve) => setImmediate(resolve));
      service.dispose();
      await rm(directory, { recursive: true, force: true });
    },
  };
}

describe("durable Multitask eligibility service", () => {
  it("reauthorizes suspended rows and records resume before native pumping, without replacing their IDs", async () => {
    const f = await fixture();
    try {
      await f.enqueue(contracts(1));
      const before = f.batch();
      const rows = before.tasks.map((row) => ({
        contract: QueuedTaskContractSchema.parse(row),
        attempts: row.attempts,
        availableAt: row.availableAt,
      }));
      const cancelled = f.service.cancelWaitingForSuspension("parent", "request")!;
      let recorded = false;
      const authorize = vi.fn(f.ports.authorize);
      f.ports.authorize = authorize;
      const resumed = await f.service.resumeSuspendedWaiting({
        parentId: "parent",
        requestId: "request",
        revision: cancelled.revision,
        rows,
        assertCurrent() {},
        onResumed(batch) {
          expect(batch.tasks[0].messageId).toBeUndefined();
          expect(f.running).toHaveLength(0);
          recorded = true;
        },
      });
      expect(recorded).toBe(true);
      expect(authorize).toHaveBeenCalledTimes(1);
      expect(resumed.id).toBe(before.id);
      expect(resumed.tasks[0].id).toBe(before.tasks[0].id);
      expect(resumed.tasks[0].agentId).toBe(before.tasks[0].agentId);
      f.service.start();
      await vi.waitFor(() => expect(f.running).toHaveLength(1));
      expect(f.running[0].id).toBe(before.tasks[0].id);
    } finally {
      await f.close();
    }
  });

  it("denies revocation while awaiting resume admission, changed issuer and stopped queue without un-cancelling rows", async () => {
    const hold = deferred<void>();
    let checking = false,
      revoked = false;
    const f = await fixture();
    try {
      await f.enqueue(contracts(1));
      const rows = f.batch().tasks.map((row) => ({
        contract: QueuedTaskContractSchema.parse(row),
        attempts: row.attempts,
        availableAt: row.availableAt,
      }));
      const cancelled = f.service.cancelWaitingForSuspension("parent", "request")!;
      f.ports.authorize = async () => {
        checking = true;
        await hold.promise;
        return { key: "host", assertCanRun() {} };
      };
      const input = {
        parentId: "parent",
        requestId: "request",
        revision: cancelled.revision,
        rows,
        assertCurrent() {
          if (revoked) throw new Error("current actor revoked");
        },
        onResumed: vi.fn(),
      };
      const promise = f.service.resumeSuspendedWaiting(input);
      await vi.waitFor(() => expect(checking).toBe(true));
      revoked = true;
      hold.resolve();
      await expect(promise).rejects.toThrow("current actor revoked");
      expect(f.batch()).toEqual(cancelled);
      expect(input.onResumed).not.toHaveBeenCalled();
      revoked = false;
      f.ports.authorize = async () => ({ key: "other-issuer", assertCanRun() {} });
      await expect(f.service.resumeSuspendedWaiting(input)).rejects.toThrow(
        "state or authority changed",
      );
      expect(f.batch()).toEqual(cancelled);
      f.service.stop();
      await expect(f.service.resumeSuspendedWaiting(input)).rejects.toThrow("shutting down");
      expect(f.batch()).toEqual(cancelled);
      expect(f.running).toHaveLength(0);
    } finally {
      hold.resolve();
      await f.close();
    }
  });

  it("retires only selected waiting rows during suspension after stop, preserving admitted runs and ordinary shutdown denials", async () => {
    const f = await fixture();
    try {
      const tasks = contracts(2).map((task, index) =>
        Object.assign(task, {
          dependsOn: index === 1 ? ["task-0"] : [],
        }),
      );
      await f.enqueue(tasks);
      await f.service.enqueue({
        parentId: "other-parent",
        requestId: "other-request",
        tasks: [{ id: "other-task", agentId: "other-agent", objective: "Other work" }],
      });
      f.service.start();
      await vi.waitFor(() => expect(f.running).toHaveLength(2));
      f.service.stop();
      expect(f.unsubscribe).toHaveBeenCalledTimes(1);
      expect(() => f.service.cancelWaiting("parent", "request", f.batch().revision)).toThrow(
        "shutting down",
      );
      await expect(f.enqueue()).rejects.toThrow("shutting down");
      const suspended = f.service.cancelWaitingForSuspension("parent", "request")!;
      expect(suspended.tasks.map((task) => task.phase)).toEqual(["running", "cancelled"]);
      expect(f.store.get("other-parent", "other-request")!.tasks[0].phase).toBe("running");
      expect(f.running).toHaveLength(2);
      f.service.dispose();
      expect(f.service.cancelWaitingForSuspension("parent", "request")).toBeNull();
      const reopened = new TaskQueueStore(f.storePath);
      try {
        expect(reopened.get("parent", "request")!.tasks.map((task) => task.phase)).toEqual([
          "running",
          "cancelled",
        ]);
        expect(reopened.get("other-parent", "other-request")!.tasks[0].phase).toBe("running");
      } finally {
        reopened.close();
      }
    } finally {
      await f.close();
    }
  });

  it("renews leases at their heartbeat deadline without early writes on agent state wakes", async () => {
    const f = await fixture();
    try {
      await f.enqueue();
      f.service.start();
      await vi.waitFor(() => expect(f.running).toHaveLength(2));
      const transition = vi.spyOn(f.store, "transition");
      const revision = f.batch().revision;
      for (const now of [1, 500, 9000, 9999]) {
        f.advance(now);
        await new Promise((resolve) => setImmediate(resolve));
      }
      expect(transition).not.toHaveBeenCalled();
      expect(f.batch().revision).toBe(revision);
      expect(f.batch().tasks.map((task) => task.lease?.expiresAt)).toEqual([30_000, 30_000]);
      f.advance(10_000);
      await new Promise((resolve) => setImmediate(resolve));
      expect(transition).toHaveBeenCalledTimes(2);
      expect(f.batch().tasks.map((task) => task.lease?.expiresAt)).toEqual([40_000, 40_000]);
      f.advance(10_001);
      await new Promise((resolve) => setImmediate(resolve));
      expect(transition).toHaveBeenCalledTimes(2);
    } finally {
      await f.close();
    }
  });

  it("cannot revive an expired admitted lease through a late heartbeat or completion", async () => {
    const f = await fixture();
    try {
      await f.enqueue(contracts(1));
      f.service.start();
      await vi.waitFor(() => expect(f.running).toHaveLength(1));
      f.advance(30_001);
      await new Promise((resolve) => setImmediate(resolve));
      expect(f.phases()).toEqual(["recovery_required"]);
      f.running[0].done.resolve({ success: true });
      await new Promise((resolve) => setImmediate(resolve));
      f.advance(90_000);
      await new Promise((resolve) => setImmediate(resolve));
      expect(f.phases()).toEqual(["recovery_required"]);
      expect(f.running).toHaveLength(1);
    } finally {
      await f.close();
    }
  });

  it("holds a failed initialization for inspection and never automatically repeats its provider start", async () => {
    let starts = 0;
    const f = await fixture({
      prepare: async (_batch, _task, assertCurrent, initialization) => {
        assertCurrent();
        initialization.begin();
        starts++;
        throw new Error("initialization outcome unknown");
      },
    });
    try {
      await f.enqueue(contracts(1));
      f.service.start();
      await vi.waitFor(() => expect(f.phases()).toEqual(["recovery_required"]));
      f.advance(90_000);
      await new Promise((resolve) => setImmediate(resolve));
      expect(starts).toBe(1);
      expect(f.batch().tasks[0].agentId).toBe("agent-0");
    } finally {
      await f.close();
    }
  });

  it("admits all ten independent tasks without waiting for the first task to finish", async () => {
    const f = await fixture();
    try {
      await f.enqueue(contracts(10));
      f.service.start();
      await vi.waitFor(() => expect(f.running).toHaveLength(10));
      expect(f.batch().tasks.every((task) => task.phase === "running")).toBe(true);
      expect(new Set(f.batch().tasks.map((task) => task.messageId)).size).toBe(10);
      for (const task of f.running) task.done.resolve({ success: true });
      await vi.waitFor(() => expect(f.phases()).toEqual(Array(10).fill("completed")));
    } finally {
      await f.close();
    }
  });

  it("starts a dependent only after prerequisites and supplies only its declared results", async () => {
    const f = await fixture();
    try {
      const tasks = contracts(3).map((task, index) =>
        Object.assign(task, { dependsOn: index === 2 ? ["task-0"] : [] }),
      );
      await f.enqueue(tasks);
      f.service.start();
      await vi.waitFor(() => expect(f.running).toHaveLength(2));
      f.running[0].done.resolve({ success: true, result: "dependency output" });
      await vi.waitFor(() => expect(f.running).toHaveLength(3));
      expect(f.running[2].prompt).toContain("dependency output");
      expect(f.running[2].prompt).not.toContain("task-1");
      expect(f.batch().tasks[1].phase).toBe("running");
    } finally {
      await f.close();
    }
  });

  it("queues configured saturation and retries pre-dispatch with backoff", async () => {
    let busy = true;
    const run = vi.fn(async () => ({ success: true }));
    const prepare = vi.fn(async () => {
      if (busy) throw new TaskQueueBusy();
      return { run, assertCanRun() {}, dispose() {} };
    });
    const f = await fixture({ prepare });
    try {
      await f.enqueue(contracts(1));
      f.service.start();
      await vi.waitFor(() => expect(f.batch().tasks[0].availableAt).toBe(500));
      expect(run).not.toHaveBeenCalled();
      busy = false;
      f.advance(499);
      await new Promise((resolve) => setImmediate(resolve));
      expect(prepare).toHaveBeenCalledTimes(1);
      f.advance(500);
      await vi.waitFor(() => expect(f.batch().tasks[0].phase).toBe("completed"));
      expect(run).toHaveBeenCalledTimes(1);
    } finally {
      await f.close();
    }
  });

  it("rechecks authority after preparation and blocks descendants without dispatching", async () => {
    const gate = deferred<void>();
    const run = vi.fn(async () => ({ success: true }));
    let allowed = true;
    const prepare = vi.fn(async () => {
      await gate.promise;
      return {
        run,
        dispose() {},
        assertCanRun() {
          if (!allowed) throw new Error("denied");
        },
      };
    });
    const f = await fixture({ prepare });
    try {
      await f.enqueue(
        contracts(2).map((task, index) =>
          Object.assign(task, { dependsOn: index ? ["task-0"] : [] }),
        ),
      );
      f.service.start();
      await vi.waitFor(() => expect(prepare).toHaveBeenCalledTimes(1));
      allowed = false;
      gate.resolve();
      await vi.waitFor(() => expect(f.phases()).toEqual(["failed", "blocked"]));
      expect(run).not.toHaveBeenCalled();
    } finally {
      gate.resolve();
      await f.close();
    }
  });

  it("does not replay an uncertain admitted task on lease expiry", async () => {
    const run = vi.fn(async () => {
      throw new Error("outcome unknown");
    });
    const f = await fixture({ prepare: async () => ({ run, assertCanRun() {}, dispose() {} }) });
    try {
      await f.enqueue(contracts(1));
      f.service.start();
      await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1));
      f.advance(30_001);
      await vi.waitFor(() => expect(f.batch().tasks[0].phase).toBe("recovery_required"));
      f.advance(90_000);
      await new Promise((resolve) => setImmediate(resolve));
      expect(run).toHaveBeenCalledTimes(1);
    } finally {
      await f.close();
    }
  });

  it("stops eligibility and removes subscriptions while an awaited preparation remains recoverable", async () => {
    const gate = deferred<void>();
    const run = vi.fn(async () => ({ success: true }));
    const prepare = vi.fn(async () => {
      await gate.promise;
      return { run, assertCanRun() {}, dispose() {} };
    });
    const f = await fixture({ prepare });
    try {
      await f.enqueue(contracts(1));
      f.service.start();
      await vi.waitFor(() => expect(prepare).toHaveBeenCalledTimes(1));
      f.service.stop();
      gate.resolve();
      await vi.waitFor(() => expect(f.batch().tasks[0].phase).toBe("queued"));
      expect(f.unsubscribe).toHaveBeenCalledTimes(1);
      expect(run).not.toHaveBeenCalled();
    } finally {
      gate.resolve();
      await f.close();
    }
  });

  it("does not persist an enqueue after authority changes during its await", async () => {
    const gate = deferred<void>();
    const f = await fixture({
      authorize: async () => {
        await gate.promise;
        return {
          key: "host",
          assertCanRun() {
            throw new Error("revoked");
          },
        };
      },
    });
    try {
      const queued = expect(f.enqueue()).rejects.toThrow("revoked");
      gate.resolve();
      await queued;
      expect(f.store.list()).toEqual([]);
    } finally {
      gate.resolve();
      await f.close();
    }
  });
});
