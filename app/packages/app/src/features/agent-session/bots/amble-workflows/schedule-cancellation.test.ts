import { expect, test, vi } from "vitest";
import type { ScheduleRun } from "@getpaseo/protocol/schedule/types";
import {
  assertBotsStoppableRun,
  BotsScheduleOperationEpoch,
  BotsScheduleStopLatch,
  botsScheduleStopAdvertised,
  botsScheduleStopFeedback,
  botsScheduleStopKey,
  botsScheduleStopMethod,
  botsScheduleStopReply,
} from "./schedule-cancellation";

const target = {
  serverId: "host",
  workspaceId: "work",
  agentId: "agent",
  draftId: "draft",
  dotId: "dot",
};
const schedule = { id: "schedule", target: { type: "agent" as const, agentId: "agent" } };
const run: ScheduleRun = {
  id: "run",
  scheduledFor: "2026-10-18T10:00:00.000Z",
  startedAt: "2026-10-18T10:00:01.000Z",
  endedAt: null,
  status: "running",
  agentId: "agent",
  workspaceId: "work",
  output: null,
  error: null,
};
const reply = {
  requestId: "request",
  scheduleId: "schedule",
  runId: "run",
  status: "settled",
  error: null,
};

test.each([undefined, false, 1, "true"])(
  "only literal true advertises cancellation, not %j",
  (flag) => {
    expect(botsScheduleStopAdvertised({ features: { scheduleRunCancellation: flag } })).toBe(false);
    expect(botsScheduleStopAdvertised({ features: { scheduleRunCancellation: true } })).toBe(true);
    const cancel = vi.fn();
    expect(botsScheduleStopMethod({ scheduleCancelRun: cancel }, false)).toBeNull();
    expect(cancel).not.toHaveBeenCalled();
  },
);

test.each([null, {}, { scheduleCancelRun: "unavailable" }])(
  "old installed client %j exposes no stop action",
  (client) => {
    expect(botsScheduleStopMethod(client, true)).toBeNull();
  },
);

test("the runtime method keeps its client receiver and sends only schedule/run IDs", async () => {
  const client = {
    scheduleCancelRun: vi.fn(async function (this: unknown, input: object) {
      expect(this).toBe(client);
      expect(input).toEqual({ scheduleId: "schedule", runId: "run" });
      return reply;
    }),
  };
  expect(
    await botsScheduleStopMethod(client, true)!({ scheduleId: "schedule", runId: "run" }),
  ).toEqual(reply);
  expect(client.scheduleCancelRun).toHaveBeenCalledOnce();
});

test.each([
  { status: "failed" },
  { endedAt: "2026-10-18T10:01:00.000Z" },
  { agentId: null },
  { workspaceId: undefined },
  { agentId: "other-agent" },
  { workspaceId: "other-workspace" },
] satisfies Partial<ScheduleRun>[])(
  "a nonexact or ended receipt %j cannot be stopped",
  (changed) => {
    expect(() => assertBotsStoppableRun(schedule, { ...run, ...changed }, target)).toThrow(
      "SONG_SCHEDULE_RUN_TARGET_CHANGED",
    );
  },
);

test.each([
  { id: "replacement" },
  { startedAt: "2026-10-18T10:00:02.000Z" },
  { scheduledFor: "2026-10-18T10:00:02.000Z" },
])("confirmation cannot carry an earlier receipt into changed identity %j", (changed) => {
  expect(() => assertBotsStoppableRun(schedule, { ...run, ...changed }, target, run)).toThrow(
    "SONG_SCHEDULE_RUN_TARGET_CHANGED",
  );
});

test.each([
  { error: "REQUESTER_REVOKED" },
  { runId: "other" },
  { scheduleId: "other" },
  { status: "success" },
  { requestId: "" },
])("a denied or uncorrelated reply %j has no positive disposition", (changed) => {
  expect(() => botsScheduleStopReply({ ...reply, ...changed }, "schedule", "run")).toThrow(
    "SONG_SCHEDULE_STOP_OUTCOME_UNKNOWN",
  );
});

test.each(["refused", "not_current", "not_running", "unavailable"] as const)(
  "%s remains an inspection disposition",
  (status) => {
    expect(botsScheduleStopReply({ ...reply, status }, "schedule", "run")).toBe(status);
    const text = botsScheduleStopFeedback(status, run);
    expect(text).not.toContain("success");
    expect(text).not.toContain("was stopped");
    expect(text).toContain("original conversation");
  },
);

test.each(["running", "failed"] as const)(
  "settled does not fabricate a %s receipt or cancellation causality",
  (status) => {
    const saved = { ...run, status };
    const text = botsScheduleStopFeedback("settled", saved);
    expect(saved.status).toBe(status);
    expect(text).not.toContain("was stopped");
    expect(text).toContain(
      status === "running" ? "saved receipt still says Running" : "may have completed naturally",
    );
  },
);

test("changing selection and returning to the same key does not revive an old operation", () => {
  const epoch = new BotsScheduleOperationEpoch();
  epoch.update("first", true);
  const first = epoch.capture();
  epoch.update("second", true);
  epoch.update("first", true);
  expect(epoch.current(first)).toBe(false);
  expect(epoch.current(epoch.capture())).toBe(true);
});

test("hiding and reopening the retained same-key panel invalidates confirmation awaits", () => {
  const epoch = new BotsScheduleOperationEpoch();
  epoch.update("first", true);
  const first = epoch.capture();
  epoch.update("first", false);
  epoch.update("first", true);
  expect(epoch.current(first)).toBe(false);
});

test("unmount/reopen invalidates old responses even at the same target key", () => {
  const epoch = new BotsScheduleOperationEpoch();
  epoch.update("first", true);
  const first = epoch.capture();
  epoch.close();
  epoch.mount();
  expect(epoch.current(first)).toBe(false);
});

test("pending inspection cannot unlock a write, and late owners cannot clear a newer write", () => {
  const latch = new BotsScheduleStopLatch();
  const key = botsScheduleStopKey(target, "schedule", "run");
  const first = latch.begin(key)!;
  const before = latch.snapshot();
  expect(before.has(key)).toBe(false);
  latch.inspect(key, before.get(key));
  expect(latch.blocked(key)).toBe(true);
  latch.finish(key, first);
  latch.inspect(key, before.get(key));
  expect(latch.blocked(key)).toBe(true);
  const after = latch.snapshot();
  latch.inspect(key, after.get(key));
  expect(latch.blocked(key)).toBe(false);
  const newer = latch.begin(key)!;
  latch.finish(key, first);
  latch.inspect(key, first);
  expect(latch.blocked(key)).toBe(true);
  latch.finish(key, newer);
  latch.inspect(key, first);
  expect(latch.blocked(key)).toBe(true);
  latch.inspect(key, newer);
  expect(latch.blocked(key)).toBe(false);
  expect(
    botsScheduleStopKey(
      { ...target, draftId: "another-draft", dotId: "another-dot" },
      "schedule",
      "run",
    ),
  ).toBe(key);
});

test("capacity denies new writes without evicting unresolved requests", () => {
  const latch = new BotsScheduleStopLatch(1);
  const first = latch.begin("first")!;
  expect(latch.begin("other")).toBeNull();
  expect(latch.blocked("first")).toBe(true);
  latch.finish("first", first);
  expect(latch.begin("other")).toBeNull();
  latch.inspect("first", first);
  expect(latch.begin("other")).not.toBeNull();
});
