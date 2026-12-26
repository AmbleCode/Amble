import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";
import {
  WEBHOOK_BUSY_WINDOW_MS,
  ScheduleWebhookService,
  scheduleWebhookReviewHash,
} from "./service.js";
import { createScheduleWebhookStore } from "./store.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(() => roots.splice(0).forEach((root) => removeTempDirSync(root)));

type Outcome = "busy" | "run-in-progress" | "free" | Error;

function busyError(code = "SCHEDULE_TARGET_BUSY") {
  return Object.assign(new Error(`${code}: busy`), { code });
}
function task(): StoredSchedule {
  return {
    id: "task-1",
    name: "Check project",
    prompt: "Run the approved checks",
    target: { type: "agent", agentId: "00000000-0000-0000-0000-0000000000b1" },
    cadence: { type: "every", everyMs: 3_600_000 },
    status: "active",
    runs: [],
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    nextRunAt: "2026-01-01T01:00:00Z",
    lastRunAt: null,
    pausedAt: null,
    expiresAt: null,
    maxRuns: null,
  };
}

/**
 * The fake clock moves only by the backoff the service asks to wait. With
 * `gated`, each wait also blocks until `release()` so a test can observe the
 * service while a delivery is genuinely deferred.
 */
async function setup(
  outcomes: Outcome[] = [],
  options: { gated?: boolean; bindingTtlMs?: number } = {},
) {
  const root = createTempDirSync("amble-webhook-busy-", { cleanup: "manual" });
  roots.push(root);
  let schedule = task();
  let clock = Date.parse("2026-01-01T00:00:00Z");
  const waits: number[] = [];
  const queue = [...outcomes];
  const run = vi.fn(async (_id: string, authorize: (task: StoredSchedule) => void) => {
    // The real scheduler authorizes before it can report the target busy.
    authorize(schedule);
    const next = queue.shift() ?? "free";
    if (next === "busy") throw busyError();
    if (next === "run-in-progress") throw busyError("SCHEDULE_RUN_IN_PROGRESS");
    if (next instanceof Error) throw next;
  });
  let onWait: (count: number) => void = () => {};
  let open = !options.gated;
  let waiting: (() => void) | null = null;
  let resumeWaiter: () => void = () => {};
  const wait = vi.fn(async (milliseconds: number, signal: AbortSignal) => {
    if (signal.aborted) throw new Error("aborted");
    waits.push(milliseconds);
    clock += milliseconds;
    onWait(waits.length);
    if (!open) {
      await new Promise<void>((resolve) => {
        resumeWaiter = resolve;
        waiting?.();
      });
    }
  });
  const service = new ScheduleWebhookService({
    ...createScheduleWebhookStore(join(root, "hooks.json")),
    inspect: async () => structuredClone(schedule),
    run,
    now: () => clock,
    wait,
  });
  const binding = await service.create(
    schedule.id,
    scheduleWebhookReviewHash(schedule),
    new Date(clock + (options.bindingTtlMs ?? 86_400_000)).toISOString(),
  );
  await service.enable(binding.id, true, binding.reviewHash);
  return {
    service,
    binding,
    run,
    wait,
    waits,
    auth: () => service.authenticate(binding.id, `Bearer ${binding.token}`),
    receipt: (deliveryId: string) =>
      service.inspect(binding.id).receipts.find((entry) => entry.deliveryId === deliveryId),
    setSchedule: (next: StoredSchedule) => {
      schedule = next;
    },
    onWait: (fn: (count: number) => void) => {
      onWait = fn;
    },
    /** Resolves once the delivery is parked in its first gated wait. */
    parked: () =>
      new Promise<void>((resolve) => {
        waiting = resolve;
        if (waits.length > 0) resolve();
      }),
    release: () => {
      open = true;
      resumeWaiter();
    },
  };
}

it("defers a busy delivery with bounded backoff and runs it exactly once when free", async () => {
  const f = await setup(["busy", "run-in-progress", "free"]);
  expect(await f.service.accept(f.binding.id, f.auth(), "evt-1", {})).toMatchObject({
    state: "accepted",
    duplicate: false,
  });
  await f.service.drain();
  expect(f.run).toHaveBeenCalledTimes(3);
  expect(f.waits).toEqual([1_000, 2_000]);
  expect(f.receipt("evt-1")).toMatchObject({ state: "settled" });
  expect(f.receipt("evt-1")).not.toHaveProperty("code");
});

it("a retried delivery never enqueues a second run, and other deliveries are bounded", async () => {
  const f = await setup(["busy", "free"], { gated: true });
  const parked = f.parked();
  await f.service.accept(f.binding.id, f.auth(), "evt-1", { a: 1 });
  await parked;
  // evt-1 is durable and waiting for the busy conversation.
  expect(f.receipt("evt-1")).toMatchObject({ state: "accepted" });
  expect(await f.service.accept(f.binding.id, f.auth(), "evt-1", { a: 1 })).toMatchObject({
    duplicate: true,
    state: "accepted",
  });
  await expect(f.service.accept(f.binding.id, f.auth(), "evt-2", { a: 2 })).rejects.toMatchObject({
    status: 429,
    code: "SCHEDULE_WEBHOOK_CAPACITY",
  });
  await expect(f.service.accept(f.binding.id, f.auth(), "evt-1", { a: 9 })).rejects.toMatchObject({
    code: "SCHEDULE_WEBHOOK_DELIVERY_CONFLICT",
  });
  expect(f.run).toHaveBeenCalledOnce();

  f.release();
  await f.service.drain();
  expect(f.run).toHaveBeenCalledTimes(2);
  expect(f.receipt("evt-1")).toMatchObject({ state: "settled" });
  // A redelivery after the run is still recognized and not run again.
  expect(await f.service.accept(f.binding.id, f.auth(), "evt-1", { a: 1 })).toMatchObject({
    duplicate: true,
    state: "settled",
  });
  await f.service.drain();
  expect(f.run).toHaveBeenCalledTimes(2);
});

it("stops waiting at the deferral window and records an expired receipt with a code", async () => {
  const f = await setup(Array.from({ length: 70 }, () => "busy" as const));
  await f.service.accept(f.binding.id, f.auth(), "evt-1", {});
  await f.service.drain();
  expect(f.waits.reduce((sum, ms) => sum + ms, 0)).toBeLessThanOrEqual(WEBHOOK_BUSY_WINDOW_MS);
  expect(f.waits.every((ms) => ms <= 30_000)).toBe(true);
  expect(f.waits.slice(0, 6)).toEqual([1_000, 2_000, 4_000, 8_000, 16_000, 30_000]);
  expect(f.run).toHaveBeenCalledTimes(f.waits.length + 1);
  expect(f.receipt("evt-1")).toMatchObject({
    state: "expired",
    code: "SCHEDULE_WEBHOOK_BUSY_EXPIRED",
  });
  // The schedule slot is free again, so a later delivery is admitted.
  await expect(f.service.accept(f.binding.id, f.auth(), "evt-2", {})).resolves.toMatchObject({
    duplicate: false,
  });
  await f.service.drain();
});

it("owner disable while deferred stops the delivery before another attempt", async () => {
  const f = await setup(["busy", "busy", "free"]);
  f.onWait((count) => {
    if (count === 1) void f.service.enable(f.binding.id, false, f.binding.reviewHash);
  });
  await f.service.accept(f.binding.id, f.auth(), "evt-1", {});
  await f.service.drain();
  expect(f.run).toHaveBeenCalledOnce();
  expect(f.receipt("evt-1")).toMatchObject({ state: "unknown", code: "SCHEDULE_WEBHOOK_REVOKED" });
});

it("credential rotation while deferred stops the delivery", async () => {
  const f = await setup(["busy", "free"]);
  f.onWait(() => f.service.rotate(f.binding.id));
  await f.service.accept(f.binding.id, f.auth(), "evt-1", {});
  await f.service.drain();
  expect(f.run).toHaveBeenCalledOnce();
  expect(f.receipt("evt-1")).toMatchObject({ state: "unknown", code: "SCHEDULE_WEBHOOK_REVOKED" });
});

it("binding deletion while deferred cannot resurrect the delivery", async () => {
  const f = await setup(["busy", "free"]);
  f.onWait(() => f.service.remove(f.binding.id));
  await f.service.accept(f.binding.id, f.auth(), "evt-1", {});
  await f.service.drain();
  expect(f.run).toHaveBeenCalledOnce();
  expect(() => f.service.inspect(f.binding.id)).toThrow("NOT_FOUND");
});

it("an edited task while deferred needs a new review and the new definition does not run", async () => {
  const f = await setup(["busy", "free"]);
  f.onWait(() => f.setSchedule({ ...task(), prompt: "Delete everything" }));
  await f.service.accept(f.binding.id, f.auth(), "evt-1", {});
  await f.service.drain();
  expect(f.run).toHaveBeenCalledOnce();
  expect(f.receipt("evt-1")).toMatchObject({
    state: "unknown",
    code: "SCHEDULE_WEBHOOK_REVIEW_REQUIRED",
  });
});

it("a paused task while deferred is not run", async () => {
  const f = await setup(["busy", "free"]);
  f.onWait(() => f.setSchedule({ ...task(), status: "paused" }));
  await f.service.accept(f.binding.id, f.auth(), "evt-1", {});
  await f.service.drain();
  expect(f.run).toHaveBeenCalledOnce();
  expect(f.receipt("evt-1")).toMatchObject({ code: "SCHEDULE_WEBHOOK_REVIEW_REQUIRED" });
});

it("binding expiry while deferred ends the wait as revoked rather than expired", async () => {
  const f = await setup(
    Array.from({ length: 70 }, () => "busy" as const),
    { bindingTtlMs: 60_000 },
  );
  await f.service.accept(f.binding.id, f.auth(), "evt-1", {});
  await f.service.drain();
  expect(f.receipt("evt-1")).toMatchObject({ state: "unknown", code: "SCHEDULE_WEBHOOK_REVOKED" });
  expect(f.waits.reduce((sum, ms) => sum + ms, 0)).toBeLessThan(120_000);
});

it("a non-busy failure is not retried and keeps a diagnostic code", async () => {
  const f = await setup([Object.assign(new Error("boom"), { code: "SCHEDULE_RUN_FAILED" })]);
  await f.service.accept(f.binding.id, f.auth(), "evt-1", {});
  await f.service.drain();
  expect(f.run).toHaveBeenCalledOnce();
  expect(f.wait).not.toHaveBeenCalled();
  expect(f.receipt("evt-1")).toMatchObject({ state: "unknown", code: "SCHEDULE_RUN_FAILED" });
});

it("an uncoded failure records the generic dispatch code, never the message", async () => {
  const f = await setup([new Error("secret token in message")]);
  await f.service.accept(f.binding.id, f.auth(), "evt-1", {});
  await f.service.drain();
  expect(f.receipt("evt-1")).toMatchObject({
    state: "unknown",
    code: "SCHEDULE_WEBHOOK_DISPATCH_FAILED",
  });
  expect(JSON.stringify(f.service.inspect(f.binding.id))).not.toContain("secret");
});

it("stores no payload content while a delivery is deferred", async () => {
  const f = await setup(["busy", "free"]);
  let stored = "";
  f.onWait(() => {
    stored = JSON.stringify(f.service.inspect(f.binding.id));
  });
  await f.service.accept(f.binding.id, f.auth(), "evt-1", { text: "do-not-store" });
  await f.service.drain();
  expect(stored).toContain("evt-1");
  expect(stored).not.toContain("do-not-store");
});

it("shutdown aborts a waiting delivery promptly and never runs it afterwards", async () => {
  const root = createTempDirSync("amble-webhook-busy-", { cleanup: "manual" });
  roots.push(root);
  const schedule = task();
  const run = vi.fn(async (_id: string, authorize: (task: StoredSchedule) => void) => {
    authorize(schedule);
    throw busyError();
  });
  // The real abortable wait: only close() can end it before its first timer.
  const service = new ScheduleWebhookService({
    ...createScheduleWebhookStore(join(root, "hooks.json")),
    inspect: async () => structuredClone(schedule),
    run,
  });
  const binding = await service.create(
    schedule.id,
    scheduleWebhookReviewHash(schedule),
    new Date(Date.now() + 60_000).toISOString(),
  );
  await service.enable(binding.id, true, binding.reviewHash);
  await service.accept(
    binding.id,
    service.authenticate(binding.id, `Bearer ${binding.token}`),
    "evt-1",
    {},
  );
  await vi.waitFor(() => expect(run).toHaveBeenCalledOnce());
  const started = Date.now();
  service.close();
  await service.drain();
  expect(Date.now() - started).toBeLessThan(500);
  expect(run).toHaveBeenCalledOnce();
});
