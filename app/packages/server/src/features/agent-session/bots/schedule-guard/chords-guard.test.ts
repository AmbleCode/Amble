import { expect, test } from "vitest";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";
import { createChordsScheduleGuard, type ChordsScheduleGuardStore } from "./chords-guard.js";

function store(): ChordsScheduleGuardStore {
  let streaks: Record<string, unknown> = {};
  let beat: { lastSweepAt: string; sweepCount: number } | null = null;
  let policy: { exemptScheduleIds: string[] } | null = null;
  return {
    streaks: { load: async () => streaks, save: async (next) => void (streaks = next) },
    heartbeat: { load: async () => beat, save: async (next) => void (beat = next) },
    policy: { load: async () => policy, save: async (next) => void (policy = next) },
  };
}
const notices: string[] = [];
function guard(isChords = true, audit?: Parameters<typeof createChordsScheduleGuard>[0]["audit"]) {
  return createChordsScheduleGuard({
    audit,
    isChordsAgent: async () => isChords,
    store: store(),
    notify: async (_id, text) => void notices.push(text),
    now: () => new Date("2026-11-02T12:00:00Z"),
  });
}
const agentTarget = { type: "agent", agentId: "bot" } as const;
const schedule = () =>
  ({
    id: "s1",
    cadence: { type: "cron", expression: "0 * * * *" },
    target: agentTarget,
    status: "active",
    nextRunAt: "2026-11-02T11:00:00Z",
  }) as StoredSchedule;

test("a Chords cadence below the floor is rejected on create; other agents are unchanged", async () => {
  const cadence = { type: "every", everyMs: 60_000 } as const;
  await expect(
    guard().assertCreate({ cadence, target: agentTarget, schedules: [] }),
  ).rejects.toThrow(/at most once every 15 minutes/);
  await expect(
    guard(false).assertCreate({ cadence, target: agentTarget, schedules: [] }),
  ).resolves.toBeUndefined();
});

test("a Chords window missed past the tolerance is skipped, a recent one is not", async () => {
  expect(await guard().resolveMissed(schedule(), new Date("2026-11-02T12:00:00Z"))).toMatchObject({
    nextRunAt: new Date("2026-11-02T13:00:00Z"),
  });
  expect(await guard().resolveMissed(schedule(), new Date("2026-11-02T11:02:00Z"))).toBeNull();
});

test("ten consecutive scheduled failures pause once; manual runs never count", async () => {
  notices.length = 0;
  const g = guard();
  const fail = (runId: string, manual = false) =>
    g.afterRun(schedule(), runId, { manual, outcome: "failed", error: "x" });
  for (let i = 0; i < 9; i += 1) expect(await fail(`r${i}`)).toEqual({ pause: false });
  expect(await fail("m", true)).toEqual({ pause: false });
  expect(await fail("r9")).toEqual({ pause: true });
  expect(notices).toHaveLength(2);
});

test("an owner-stopped scheduled run does not change the failure streak", async () => {
  notices.length = 0;
  const g = guard();
  const settle = (runId: string, error: string) =>
    g.afterRun(schedule(), runId, { manual: false, outcome: "failed", error });
  expect(await settle("cancel-first", "SCHEDULE_RUN_CANCELED")).toEqual({ pause: false });
  expect(notices).toHaveLength(0);

  for (let i = 0; i < 9; i += 1) {
    expect(await settle(`r${i}`, "failure")).toEqual({ pause: false });
  }
  expect(await settle("cancel-at-threshold", "SCHEDULE_RUN_CANCELED")).toEqual({ pause: false });
  expect(notices).toHaveLength(1);
  expect(await settle("r9", "failure")).toEqual({ pause: true });
  expect(notices).toHaveLength(2);
});

test("a busy or paused deferral is never a missed window, and a one-shot always runs late", async () => {
  const g = guard();
  const late = new Date("2026-11-02T12:00:00Z");
  g.deferred(schedule());
  expect(await g.resolveMissed(schedule(), late)).toBeNull();
  // A later slot is judged on its own.
  const next = { ...schedule(), nextRunAt: "2026-11-02T10:00:00Z" } as StoredSchedule;
  expect(await g.resolveMissed(next, late)).not.toBeNull();
  const oneShot = {
    ...schedule(),
    cadence: { type: "at", at: "2026-11-02T01:00:00Z" },
  } as StoredSchedule;
  expect(await g.resolveMissed(oneShot, late)).toBeNull();
});

test("manual runs are audited with the host-supplied initiator", async () => {
  const kinds: string[] = [];
  const audit = {
    startRun: async (binding: { initiator: { kind: string } }) => {
      kinds.push(binding.initiator.kind);
      return `a${kinds.length}`;
    },
    failRun: async () => {},
  };
  const g = guard(true, audit as never);
  await g.beforeRun(schedule(), "r1", { manual: true, initiator: "agent" });
  await g.beforeRun(schedule(), "r2", { manual: true });
  await g.beforeRun(schedule(), "r3", { manual: false });
  expect(kinds).toEqual(["agent", "person", "schedule"]);
});

test("an unwritable audit fails the run once-noticed and never counts toward auto-pause", async () => {
  notices.length = 0;
  const audit = {
    startRun: async () => {
      throw new Error("BOT_RUN_AUDIT_UNAVAILABLE");
    },
    failRun: async () => {},
  };
  const g = guard(true, audit as never);
  for (let i = 0; i < 12; i += 1) {
    await expect(g.beforeRun(schedule(), `r${i}`, { manual: false })).rejects.toThrow(
      "BOT_RUN_AUDIT_UNAVAILABLE",
    );
    expect(
      await g.afterRun(schedule(), `r${i}`, { manual: false, outcome: "failed", error: "x" }),
    ).toEqual({ pause: false });
  }
  expect(notices).toHaveLength(1);
});

test("a failed pause is retried past the threshold without repeating the notice", async () => {
  notices.length = 0;
  const g = guard();
  const fail = (id: string) =>
    g.afterRun(schedule(), id, { manual: false, outcome: "failed", error: "x" });
  for (let i = 0; i < 10; i += 1) await fail(`r${i}`);
  expect(await fail("r10")).toEqual({ pause: true });
  expect(notices).toHaveLength(2);
});

test("deleting a schedule drops its failure streak", async () => {
  const g = guard();
  for (let i = 0; i < 9; i += 1) {
    await g.afterRun(schedule(), `r${i}`, { manual: false, outcome: "failed", error: "x" });
  }
  await g.forget("s1");
  expect(
    await g.afterRun(schedule(), "again", { manual: false, outcome: "failed", error: "x" }),
  ).toEqual({ pause: false });
});

test("schedules that predate the guard keep running exactly as before", async () => {
  notices.length = 0;
  const shared = store();
  const g = createChordsScheduleGuard({
    isChordsAgent: async () => true,
    store: shared,
    notify: async (_id, text) => void notices.push(text),
    now: () => new Date("2026-11-02T12:00:00Z"),
    grandfatheredScheduleIds: ["old"],
  });
  const old = { ...schedule(), id: "old", nextRunAt: "2026-11-02T09:00:00Z" } as StoredSchedule;
  const fresh = { ...schedule(), id: "new", nextRunAt: "2026-11-02T09:00:00Z" } as StoredSchedule;
  // Replacing the grandfathered row is an edit, not a new schedule, so the floor does not apply.
  await expect(
    g.assertCreate({
      cadence: { type: "every", everyMs: 60_000 },
      target: agentTarget,
      schedules: [old],
      excludeScheduleId: "old",
    }),
  ).resolves.toBeUndefined();
  // An overdue grandfathered window still runs late; only a new schedule is skipped.
  expect(await g.resolveMissed(old, new Date("2026-11-02T12:00:00Z"))).toBeNull();
  expect(await g.resolveMissed(fresh, new Date("2026-11-02T12:00:00Z"))).not.toBeNull();
  // Fatigue never pauses a grandfathered schedule, even after many failures.
  for (let i = 0; i < 12; i += 1)
    expect(
      await g.afterRun(old, `old-${i}`, { manual: false, outcome: "failed", error: "x" }),
    ).toEqual({ pause: false });
  expect(notices).toHaveLength(0);
  // A new schedule still reaches the pause threshold.
  for (let i = 0; i < 9; i += 1)
    await g.afterRun(fresh, `new-${i}`, {
      manual: false,
      outcome: "failed",
      error: "x",
    });
  expect(
    await g.afterRun(fresh, "new-9", { manual: false, outcome: "failed", error: "x" }),
  ).toEqual({ pause: true });
});

test("the exemption list is persisted once, so schedules created later stay guarded", async () => {
  const shared = store();
  await createChordsScheduleGuard({
    isChordsAgent: async () => true,
    store: shared,
    notify: async () => {},
    now: () => new Date("2026-11-02T12:00:00Z"),
    grandfatheredScheduleIds: ["old"],
  }).assertCreate({
    cadence: { type: "every", everyMs: 15 * 60_000 },
    target: agentTarget,
    schedules: [],
  });
  // A restart passes the then-current schedule list; the persisted first-install list wins.
  const restarted = createChordsScheduleGuard({
    isChordsAgent: async () => true,
    store: shared,
    notify: async () => {},
    now: () => new Date("2026-11-02T12:00:00Z"),
    grandfatheredScheduleIds: ["old", "created-after-install"],
  });
  const createdAfter = {
    ...schedule(),
    id: "created-after-install",
    nextRunAt: "2026-11-02T09:00:00Z",
  } as StoredSchedule;
  expect(
    await restarted.resolveMissed(createdAfter, new Date("2026-11-02T12:00:00Z")),
  ).not.toBeNull();
});

test("a mixed fixture keeps ordinary and pre-existing Bot schedules unchanged", async () => {
  const late = new Date("2026-11-02T12:00:00Z");
  const g = createChordsScheduleGuard({
    isChordsAgent: async (agentId) => agentId === "bot",
    store: store(),
    notify: async () => {},
    now: () => late,
    grandfatheredScheduleIds: ["bot-existing", "ordinary-existing"],
  });
  const ordinary = {
    ...schedule(),
    id: "ordinary-existing",
    cadence: { type: "every", everyMs: 30 * 60_000 },
    target: { type: "agent", agentId: "plain" },
    nextRunAt: "2026-11-02T09:00:00Z",
  } as StoredSchedule;
  const botExisting = {
    ...schedule(),
    id: "bot-existing",
    cadence: { type: "cron", expression: "*/30 * * * *" },
    target: { type: "agent", agentId: "bot" },
    nextRunAt: "2026-11-02T09:00:00Z",
  } as StoredSchedule;
  // Both keep the old "run late" behavior.
  expect(await g.resolveMissed(ordinary, late)).toBeNull();
  expect(await g.resolveMissed(botExisting, late)).toBeNull();
  for (let i = 0; i < 12; i += 1) {
    expect(
      await g.afterRun(ordinary, `o${i}`, { manual: false, outcome: "failed", error: "x" }),
    ).toEqual({ pause: false });
    expect(
      await g.afterRun(botExisting, `b${i}`, { manual: false, outcome: "failed", error: "x" }),
    ).toEqual({ pause: false });
  }
  // A new Bot schedule at the owner's 30-minute cadence is allowed; its missed window is skipped.
  await expect(
    g.assertCreate({
      cadence: { type: "every", everyMs: 30 * 60_000 },
      target: { type: "agent", agentId: "bot" },
      schedules: [ordinary, botExisting],
    }),
  ).resolves.toBeUndefined();
  const newBot = {
    ...botExisting,
    id: "bot-new",
  } as StoredSchedule;
  expect(await g.resolveMissed(newBot, late)).not.toBeNull();
});

test("the enabled cap counts grandfathered schedules but never rejects an existing one", async () => {
  const g = createChordsScheduleGuard({
    isChordsAgent: async () => true,
    store: store(),
    notify: async () => {},
    now: () => new Date("2026-11-02T12:00:00Z"),
    grandfatheredScheduleIds: ["old-1", "old-2"],
    config: { maxEnabledPerOwner: 2 },
  });
  const existing = [
    { ...schedule(), id: "old-1", status: "active" } as StoredSchedule,
    { ...schedule(), id: "old-2", status: "active" } as StoredSchedule,
  ];
  // Resuming an old schedule is not blocked even at the cap.
  await expect(g.assertResume(existing[0]!, existing)).resolves.toBeUndefined();
  // A new schedule cannot exceed the cap, because the old ones still count.
  await expect(
    g.assertCreate({
      cadence: { type: "every", everyMs: 15 * 60_000 },
      target: agentTarget,
      schedules: existing,
    }),
  ).rejects.toThrow(/already has 2 enabled/);
});
