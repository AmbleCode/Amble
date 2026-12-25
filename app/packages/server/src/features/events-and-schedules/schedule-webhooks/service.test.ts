import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { Webhook } from "standardwebhooks";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";
import { ScheduleWebhookService, scheduleWebhookReviewHash } from "./service.js";
import { createScheduleWebhookStore } from "./store.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(() => roots.splice(0).forEach((root) => removeTempDirSync(root)));
export function scheduleFixture(): StoredSchedule {
  return {
    id: "task-1",
    name: "Check project",
    prompt: "Run the approved checks",
    target: { type: "new-agent", config: { provider: "claude", cwd: "/approved" } },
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
async function setup() {
  const root = createTempDirSync("amble-webhooks-", { cleanup: "manual" });
  roots.push(root);
  const file = join(root, "hooks.json");
  const schedule = scheduleFixture();
  const store = createScheduleWebhookStore(file);
  const run = vi.fn(async (_id: string, authorize: (task: StoredSchedule) => void) => {
    authorize(schedule);
  });
  const ports = { ...store, inspect: async () => structuredClone(schedule), run };
  const service = new ScheduleWebhookService(ports);
  const binding = await service.create(
    schedule.id,
    scheduleWebhookReviewHash(schedule),
    new Date(Date.now() + 60_000).toISOString(),
  );
  return {
    root,
    file,
    store,
    schedule,
    run,
    service,
    binding,
    ports,
    enable: () => service.enable(binding.id, true, binding.reviewHash),
    auth: () => service.authenticate(binding.id, `Bearer ${binding.token}`),
  };
}
it("requires separate owner enable, hides credentials and dispatches only the saved task", async () => {
  const f = await setup();
  expect(() => f.auth()).toThrow("REVOKED");
  await f.enable();
  await f.service.accept(f.binding.id, f.auth(), "delivery-1", {
    prompt: "replace the task",
    projectId: "another-project",
  });
  await f.service.drain();
  expect(f.run).toHaveBeenCalledOnce();
  expect(f.run.mock.calls[0]?.[0]).toBe(f.schedule.id);
  expect(f.schedule.prompt).toBe("Run the approved checks");
  expect(JSON.stringify(f.service.list())).not.toContain(f.binding.token);
  expect(JSON.stringify(f.service.list())).not.toContain(f.binding.signingSecret);
});
it("deduplicates concurrent deliveries and restart replay without silently repeating a run", async () => {
  const f = await setup();
  await f.enable();
  const auth = f.auth();
  const results = await Promise.all(
    Array.from({ length: 8 }, () =>
      f.service.accept(f.binding.id, auth, "same-event", { value: 1 }),
    ),
  );
  await f.service.drain();
  expect(results.filter((result) => !result.duplicate)).toHaveLength(1);
  expect(f.run).toHaveBeenCalledOnce();
  const restarted = new ScheduleWebhookService(f.ports);
  expect(await restarted.accept(f.binding.id, auth, "same-event", { value: 1 })).toMatchObject({
    duplicate: true,
  });
  await restarted.drain();
  expect(f.run).toHaveBeenCalledOnce();
  await expect(restarted.accept(f.binding.id, auth, "same-event", { value: 2 })).rejects.toThrow(
    "CONFLICT",
  );
});
it("does not retry an uncertain scheduler outcome", async () => {
  const f = await setup();
  await f.enable();
  f.run.mockRejectedValueOnce(new Error("delivery unknown"));
  await f.service.accept(f.binding.id, f.auth(), "uncertain", {});
  await f.service.drain();
  const restarted = new ScheduleWebhookService(f.ports);
  expect(await restarted.accept(f.binding.id, f.auth(), "uncertain", {})).toMatchObject({
    duplicate: true,
    state: "unknown",
  });
  expect(f.run).toHaveBeenCalledOnce();
});
it.each(["prompt", "target", "taskMode", "paused"])(
  "rejects a changed %s before execution",
  async (change) => {
    const f = await setup();
    await f.enable();
    if (change === "prompt") f.schedule.prompt = "Different work";
    if (change === "target")
      f.schedule.target = {
        type: "new-agent",
        config: { provider: "claude", cwd: "/another-project" },
      };
    if (change === "taskMode") f.schedule.taskMode = "plan";
    if (change === "paused") f.schedule.status = "paused";
    await expect(f.service.accept(f.binding.id, f.auth(), "changed", {})).rejects.toThrow(
      "REVIEW_REQUIRED",
    );
    expect(f.run).not.toHaveBeenCalled();
  },
);
it("denies a queued admission after rotation and refuses deleted bindings", async () => {
  const f = await setup();
  await f.enable();
  let release = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  let entered = () => {};
  const entering = new Promise<void>((resolve) => {
    entered = resolve;
  });
  f.run.mockImplementationOnce(async (_id, authorize) => {
    entered();
    await wait;
    authorize(f.schedule);
  });
  await f.service.accept(f.binding.id, f.auth(), "queued", {});
  await entering;
  const replacement = f.service.rotate(f.binding.id);
  expect(() => f.auth()).toThrow("UNAUTHORIZED");
  expect(() => f.service.authenticate(f.binding.id, `Bearer ${replacement.token}`)).toThrow(
    "REVOKED",
  );
  release();
  await f.service.drain();
  expect(f.store.load().receipts[0]?.state).toBe("unknown");
  f.service.remove(f.binding.id);
  expect(() => f.service.authenticate(f.binding.id, `Bearer ${replacement.token}`)).toThrow(
    "NOT_FOUND",
  );
});
it("bounds task concurrency across bindings without losing receipt protection", async () => {
  const f = await setup();
  await f.enable();
  const second = await f.service.create(f.schedule.id, f.binding.reviewHash, f.binding.expiresAt);
  await f.service.enable(second.id, true, second.reviewHash);
  let release = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  f.run.mockImplementationOnce(async (_id, authorize) => {
    await wait;
    authorize(f.schedule);
  });
  await f.service.accept(f.binding.id, f.auth(), "first", {});
  const auth = f.service.authenticate(second.id, `Bearer ${second.token}`);
  await expect(f.service.accept(second.id, auth, "second", {})).rejects.toThrow("CAPACITY");
  expect(f.store.load().receipts).toHaveLength(1);
  release();
  await f.service.drain();
  await f.service.accept(second.id, auth, "second", {});
  await f.service.drain();
  expect(f.run).toHaveBeenCalledTimes(2);
});
it.each(["disable", "delete", "close"])("fences queued execution after %s", async (operation) => {
  const f = await setup();
  await f.enable();
  let release = () => {};
  let entered = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  const entering = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const execution = vi.fn();
  f.run.mockImplementationOnce(async (_id, authorize) => {
    entered();
    await wait;
    authorize(f.schedule);
    execution();
  });
  await f.service.accept(f.binding.id, f.auth(), "queued", {});
  await entering;
  if (operation === "disable") await f.service.enable(f.binding.id, false, f.binding.reviewHash);
  if (operation === "delete") f.service.remove(f.binding.id);
  if (operation === "close") f.service.close();
  release();
  await f.service.drain();
  expect(execution).not.toHaveBeenCalled();
});
it("rejects expired credentials and corrupt journals without resetting receipts", async () => {
  const f = await setup();
  await f.enable();
  const state = f.store.load();
  state.bindings[0]!.expiresAt = "2020-01-01T00:00:00.000Z";
  f.store.save(state);
  expect(() => f.auth()).toThrow("REVOKED");
  writeFileSync(f.file, "invalid JSON");
  expect(() => f.service.list()).toThrow("STORAGE_UNAVAILABLE");
});
it("uses the installed Standard Webhooks verifier for signed payloads and timestamp replay protection", async () => {
  const f = await setup();
  await f.enable();
  const body = Buffer.from('{ "message": "✓" }');
  const now = new Date();
  const signer = new Webhook(f.binding.signingSecret);
  const headers = {
    "webhook-id": "signed-1",
    "webhook-timestamp": String(Math.floor(now.getTime() / 1000)),
    "webhook-signature": signer.sign("signed-1", now, body),
  };
  const verified = f.service.verifySigned(f.binding.id, body, headers);
  expect(verified.payload).toEqual({ message: "✓" });
  expect(() => f.service.verifySigned(f.binding.id, Buffer.from("tampered"), headers)).toThrow(
    "UNAUTHORIZED",
  );
  const malformedUtf8 = Buffer.from([123, 34, 120, 34, 58, 34, 255, 34, 125]);
  expect(() =>
    f.service.verifySigned(f.binding.id, malformedUtf8, {
      ...headers,
      "webhook-signature": signer.sign("signed-1", now, malformedUtf8),
    }),
  ).toThrow("UNAUTHORIZED");
  const old = new Date(Date.now() - 600_000);
  expect(() =>
    f.service.verifySigned(f.binding.id, body, {
      ...headers,
      "webhook-timestamp": String(Math.floor(old.getTime() / 1000)),
      "webhook-signature": signer.sign("signed-1", old, body),
    }),
  ).toThrow("UNAUTHORIZED");
});
