import { expect, test, vi } from "vitest";
import type { ScheduleRun, StoredSchedule } from "@getpaseo/protocol/schedule/types";
import { stopExactBotsScheduleRun, type BotsExactStopOptions } from "./exact-stop";
import {
  BotsScheduleOperationEpoch,
  BotsScheduleStopLatch,
  botsScheduleStopKey,
  botsScheduleStopLatch,
} from "./schedule-cancellation";

const target = {
  serverId: "host",
  workspaceId: "workspace",
  agentId: "cc46ac33-18ea-4021-b778-8bb2d70db3ea",
  dotId: "dot",
  draftId: "draft",
};
const original: ScheduleRun = {
  id: "run",
  scheduledFor: "2026-10-20T10:00:00Z",
  startedAt: "2026-10-20T10:00:01Z",
  endedAt: null,
  status: "running",
  agentId: target.agentId,
  workspaceId: target.workspaceId,
  output: null,
  error: null,
};
const reply = {
  requestId: "cancel-request",
  scheduleId: "schedule",
  runId: "run",
  status: "settled",
  error: null,
};
function schedule(run = original): StoredSchedule {
  return {
    id: "schedule",
    name: "Existing exact schedule",
    prompt: "Continue reviewed work",
    cadence: { type: "at", at: "2026-10-20T10:00:00Z" },
    target: { type: "agent", agentId: target.agentId },
    status: "active",
    createdAt: "2026-10-20T09:00:00Z",
    updatedAt: "2026-10-20T10:00:01Z",
    nextRunAt: null,
    lastRunAt: "2026-10-20T10:00:01Z",
    pausedAt: null,
    expiresAt: null,
    maxRuns: 1,
    runs: [{ ...run }],
  };
}
function fixture() {
  const events: string[] = [];
  const latch = new BotsScheduleStopLatch();
  let current = true;
  let advertised = true;
  let observed = schedule();
  const client = {
    scheduleInspect: vi.fn(async (_input: { id: string }) => {
      events.push("inspect");
      return { error: null, schedule: observed };
    }),
    scheduleCancelRun: vi.fn(
      async (_input: { scheduleId: string; runId: string }): Promise<unknown> => {
        events.push("cancel");
        return reply;
      },
    ),
    schedulePause: vi.fn(),
    getLastServerInfoMessage: () => ({ features: { scheduleRunCancellation: advertised } }),
  };
  const confirm = vi.fn(async (_input: Parameters<BotsExactStopOptions["confirm"]>[0]) => {
    events.push("confirm");
    return true;
  });
  const options: BotsExactStopOptions = {
    target,
    scheduleId: "schedule",
    runId: "run",
    client,
    isCurrent: () => current,
    confirm,
    latch,
  };
  return {
    options,
    client,
    events,
    confirm,
    latch,
    setCurrent: (value: boolean) => {
      current = value;
    },
    setAdvertised: (value: boolean) => {
      advertised = value;
    },
    observe: (value: StoredSchedule) => {
      observed = value;
    },
  };
}

test("inspects before and after exactly one confirmation, sends only original IDs and checks the final receipt", async () => {
  const f = fixture();
  const result = await stopExactBotsScheduleRun(f.options);
  expect(f.events).toEqual(["inspect", "confirm", "inspect", "cancel", "inspect"]);
  expect(f.client.scheduleInspect.mock.calls.map(([input]) => input)).toEqual([
    { id: "schedule" },
    { id: "schedule" },
    { id: "schedule" },
  ]);
  expect(f.client.scheduleCancelRun).toHaveBeenCalledTimes(1);
  expect(f.client.scheduleCancelRun).toHaveBeenCalledWith({ scheduleId: "schedule", runId: "run" });
  expect(f.client.schedulePause).not.toHaveBeenCalled();
  expect(result).toMatchObject({ kind: "observed", disposition: "settled", run: original });
  if (result.kind === "observed")
    expect(result.feedback).toContain("saved receipt still says Running");
});

test("declining leaves the recurrence and cancellation owner untouched", async () => {
  const f = fixture();
  f.confirm.mockResolvedValueOnce(false);
  expect(await stopExactBotsScheduleRun(f.options)).toEqual({ kind: "not_requested" });
  expect(f.client.scheduleCancelRun).not.toHaveBeenCalled();
  expect(f.client.schedulePause).not.toHaveBeenCalled();
  expect(f.latch.blocked(botsScheduleStopKey(target, "schedule", "run"))).toBe(false);
});

test.each(["feature", "method"])(
  "unsupported %s has no cancellation or confirmation",
  async (missing) => {
    const f = fixture();
    if (missing === "feature") f.setAdvertised(false);
    else Object.defineProperty(f.client, "scheduleCancelRun", { value: undefined });
    await expect(stopExactBotsScheduleRun(f.options)).rejects.toThrow(
      "SONG_SCHEDULE_STOP_UNAVAILABLE",
    );
    expect(f.confirm).not.toHaveBeenCalled();
    expect(f.client.scheduleInspect).not.toHaveBeenCalled();
  },
);

test.each([
  { scheduleId: "foreign-schedule" },
  { agentId: "foreign-agent" },
  { workspaceId: "foreign-workspace" },
])("foreign inspection %j cannot admit a stop", async (change) => {
  const f = fixture();
  const observed = schedule({ ...original, ...change });
  if (change.scheduleId) observed.id = change.scheduleId;
  f.observe(observed);
  await expect(stopExactBotsScheduleRun(f.options)).rejects.toThrow(
    /SONG_SCHEDULE_(?:RUN_)?TARGET_CHANGED/,
  );
  expect(f.confirm).not.toHaveBeenCalled();
  expect(f.client.scheduleCancelRun).not.toHaveBeenCalled();
});

test.each([{ startedAt: "2026-10-20T10:00:02Z" }, { scheduledFor: "2026-10-20T11:00:00Z" }])(
  "confirmation cannot stop a replacement receipt %j",
  async (change) => {
    const f = fixture();
    f.confirm.mockImplementationOnce(async () => {
      f.observe(schedule({ ...original, ...change }));
      return true;
    });
    await expect(stopExactBotsScheduleRun(f.options)).rejects.toThrow(
      "SONG_SCHEDULE_RUN_TARGET_CHANGED",
    );
    expect(f.client.scheduleCancelRun).not.toHaveBeenCalled();
  },
);

test("current-client or visibility loss during confirmation prevents dispatch", async () => {
  const f = fixture();
  f.confirm.mockImplementationOnce(async () => {
    f.setCurrent(false);
    return true;
  });
  await expect(stopExactBotsScheduleRun(f.options)).rejects.toThrow("SONG_WORKFLOW_TARGET_CHANGED");
  expect(f.client.scheduleCancelRun).not.toHaveBeenCalled();
});

test("same-key hide/reopen during initial inspection cannot revive the captured operation epoch", async () => {
  const f = fixture();
  const epochs = new BotsScheduleOperationEpoch();
  epochs.update("same", true);
  const captured = epochs.capture();
  f.options.isCurrent = () => epochs.current(captured);
  let finish!: (value: { error: null; schedule: StoredSchedule }) => void;
  f.client.scheduleInspect.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = stopExactBotsScheduleRun(f.options);
  epochs.update("same", false);
  epochs.update("same", true);
  finish({ error: null, schedule: schedule() });
  await expect(pending).rejects.toThrow("SONG_WORKFLOW_TARGET_CHANGED");
  expect(f.confirm).not.toHaveBeenCalled();
  expect(f.client.scheduleCancelRun).not.toHaveBeenCalled();
});

test("capability revocation after review remains unavailable with no stop request", async () => {
  const f = fixture();
  f.confirm.mockImplementationOnce(async () => {
    f.setAdvertised(false);
    return true;
  });
  await expect(stopExactBotsScheduleRun(f.options)).rejects.toThrow(
    "SONG_SCHEDULE_STOP_UNAVAILABLE",
  );
  expect(f.client.scheduleCancelRun).not.toHaveBeenCalled();
});

test("a lost stop acknowledgement stays latched, then a new call inspects without retrying", async () => {
  const f = fixture();
  f.client.scheduleCancelRun.mockRejectedValueOnce(new Error("lost after dispatch"));
  await expect(stopExactBotsScheduleRun(f.options)).rejects.toThrow(
    "SONG_SCHEDULE_STOP_OUTCOME_UNKNOWN",
  );
  const inspected = await stopExactBotsScheduleRun(f.options);
  expect(inspected.kind).toBe("inspected");
  expect(f.client.scheduleCancelRun).toHaveBeenCalledTimes(1);
  expect(f.confirm).toHaveBeenCalledTimes(1);
  await stopExactBotsScheduleRun(f.options);
  expect(f.client.scheduleCancelRun).toHaveBeenCalledTimes(2);
  expect(f.confirm).toHaveBeenCalledTimes(2);
});

test("an in-flight stop cannot be retried by a concurrent caller", async () => {
  const f = fixture();
  let finish!: (value: unknown) => void;
  f.client.scheduleCancelRun.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = stopExactBotsScheduleRun(f.options);
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  const second = await stopExactBotsScheduleRun(f.options);
  expect(second.kind).toBe("inspection_required");
  expect(f.client.scheduleCancelRun).toHaveBeenCalledTimes(1);
  expect(f.confirm).toHaveBeenCalledTimes(1);
  finish(reply);
  await pending;
});

test("an inspection started before a pending stop finishes cannot release that newer inspect token", async () => {
  const f = fixture();
  const key = botsScheduleStopKey(target, "schedule", "run");
  const write = f.latch.begin(key)!;
  let finish!: (value: { error: null; schedule: StoredSchedule }) => void;
  f.client.scheduleInspect.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = stopExactBotsScheduleRun(f.options);
  f.latch.finish(key, write);
  finish({ error: null, schedule: schedule() });
  expect((await pending).kind).toBe("inspection_required");
  expect(f.latch.blocked(key)).toBe(true);
  expect(f.client.scheduleCancelRun).not.toHaveBeenCalled();
});

test.each([
  { runId: "foreign-run" },
  { scheduleId: "foreign-schedule" },
  { error: "REQUESTER_REVOKED" },
])("an uncorrelated or denied stop reply %j remains unknown", async (change) => {
  const f = fixture();
  f.client.scheduleCancelRun.mockResolvedValueOnce({ ...reply, ...change });
  await expect(stopExactBotsScheduleRun(f.options)).rejects.toThrow(
    "SONG_SCHEDULE_STOP_OUTCOME_UNKNOWN",
  );
  expect(f.latch.blocked(botsScheduleStopKey(target, "schedule", "run"))).toBe(true);
});

test("a changed final receipt cannot become a successful stop observation", async () => {
  const f = fixture();
  f.client.scheduleCancelRun.mockImplementationOnce(async () => {
    f.observe(schedule({ ...original, startedAt: "2026-10-20T10:00:30Z" }));
    return reply;
  });
  await expect(stopExactBotsScheduleRun(f.options)).rejects.toThrow(
    "SONG_SCHEDULE_STOP_OUTCOME_UNKNOWN",
  );
  expect(f.latch.blocked(botsScheduleStopKey(target, "schedule", "run"))).toBe(true);
});

test("revocation after dispatch suppresses the saved receipt and retains the inspection guard", async () => {
  const f = fixture();
  f.client.scheduleCancelRun.mockImplementationOnce(async () => {
    f.setCurrent(false);
    return reply;
  });
  await expect(stopExactBotsScheduleRun(f.options)).rejects.toThrow(
    "SONG_SCHEDULE_STOP_OUTCOME_UNKNOWN",
  );
  expect(f.client.scheduleInspect).toHaveBeenCalledTimes(2);
  expect(f.latch.blocked(botsScheduleStopKey(target, "schedule", "run"))).toBe(true);
});

test("the default facade shares the existing Workflows latch across different panels", async () => {
  const f = fixture();
  const runId = "shared-default-run";
  const scheduleId = "shared-default-schedule";
  f.options.runId = runId;
  f.options.scheduleId = scheduleId;
  delete f.options.latch;
  const observed = { ...schedule({ ...original, id: runId }), id: scheduleId };
  f.observe(observed);
  f.client.scheduleCancelRun.mockResolvedValueOnce({ ...reply, runId, scheduleId });
  const key = botsScheduleStopKey(target, scheduleId, runId);
  try {
    await stopExactBotsScheduleRun(f.options);
    expect(botsScheduleStopLatch.blocked(key)).toBe(true);
    expect((await stopExactBotsScheduleRun(f.options)).kind).toBe("inspected");
    expect(botsScheduleStopLatch.blocked(key)).toBe(false);
    expect(f.client.scheduleCancelRun).toHaveBeenCalledTimes(1);
  } finally {
    botsScheduleStopLatch.inspect(key, botsScheduleStopLatch.snapshot().get(key));
  }
});

test("a separate panel releasing the earlier guard during inspection never turns inspection into an implicit retry", async () => {
  const f = fixture();
  const key = botsScheduleStopKey(target, "schedule", "run");
  const previous = f.latch.begin(key)!;
  f.latch.finish(key, previous);
  f.client.scheduleInspect.mockImplementationOnce(async () => {
    f.latch.inspect(key, previous);
    return { error: null, schedule: schedule() };
  });
  expect((await stopExactBotsScheduleRun(f.options)).kind).toBe("inspected");
  expect(f.confirm).not.toHaveBeenCalled();
  expect(f.client.scheduleCancelRun).not.toHaveBeenCalled();
});

test("shared receipt capacity blocks another request without evicting unrelated unresolved work", async () => {
  const f = fixture();
  const latch = new BotsScheduleStopLatch(1);
  const existing = latch.begin("other-original-run")!;
  f.options.latch = latch;
  await expect(stopExactBotsScheduleRun(f.options)).rejects.toThrow(
    "SONG_SCHEDULE_STOP_INSPECTION_REQUIRED",
  );
  expect(f.client.scheduleCancelRun).not.toHaveBeenCalled();
  latch.finish("other-original-run", existing);
  expect(latch.blocked("other-original-run")).toBe(true);
});
