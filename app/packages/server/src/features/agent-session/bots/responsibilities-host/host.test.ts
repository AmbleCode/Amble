import { expect, test, vi } from "vitest";
import { scheduleRunClientMessageId } from "../../../../server/schedule/live-run-cancellation.js";
import { BotsConnectionsError } from "../connections/index.js";
import { BotsRuntimeError } from "../runtime/index.js";
import { assertBotsResponsibilityToolDispatch } from "../responsibilities/index.js";
import { createManagedGoal } from "../../agent-goals/index.js";
import { fixture, target, agentId } from "./fixture.test-support.js";

test("owner creation binds exact sources through the nonrecursive validator and preserves one reserved schedule", async () => {
  const f = fixture(),
    host = await f.create();
  try {
    const input = f.request();
    const result = await host.execute(f.owner, input);
    expect(result.type).toBe("responsibility");
    expect(f.rows.size).toBe(1);
    expect(await host.execute(f.owner, input)).toEqual(result);
    expect(f.rows.size).toBe(1);
    expect(f.ports.connections.validatePrelaunchMonitorSources).toHaveBeenCalled();
    expect(await host.tools.resolveAccess(agentId)).toMatchObject({ agentId, actor: "agent" });
    expect(await host.monitorContext(agentId)).toBeNull();
    expect(await host.permitsAgentRestart(agentId)).toBe(true);
  } finally {
    host.dispose();
    f.runtime.dispose();
  }
});
test("foreign source target is denied before source validation or scheduler effects", async () => {
  const f = fixture(),
    host = await f.create();
  try {
    const input = f.request();
    input.sourceCeiling[0].target.workspaceId = "foreign";
    await expect(host.execute(f.owner, input)).rejects.toThrow("SONG_RESPONSIBILITY_DENIED");
    expect(f.ports.connections.validatePrelaunchMonitorSources).not.toHaveBeenCalled();
    expect(f.ports.schedules.reserveResponsibilityWake).not.toHaveBeenCalled();
  } finally {
    host.dispose();
    f.runtime.dispose();
  }
});
test("busy work defers and only the manager-observed schedule identity admits current wake tools", async () => {
  const f = fixture(),
    host = await f.create();
  try {
    const result = await host.execute(f.owner, f.request());
    if (result.type !== "responsibility" || !result.record.scheduleId) throw new Error("fixture");
    const schedule = f.rows.get(result.record.scheduleId)!;
    f.busy(true);
    expect(await f.admission().beforeClaim(schedule)).toBe("defer");
    f.busy(false);
    expect(await f.admission().beforeClaim(schedule)).toBe("run");
    schedule.runs = f.createSchedule(schedule.id, "exact-run").runs;
    const lease = await f.admission().begin(schedule, "exact-run");
    expect(lease.runOptions).toEqual({
      restartPrincipalId: "original-device",
      isRestartRecovery: true,
    });
    expect(await host.monitorContext(agentId)).toBeNull();
    f.observe(scheduleRunClientMessageId(schedule.id, "exact-run"));
    f.replace({
      ...f.record(),
      restartRecovery: {
        principalId: "original-device",
        requiresLiveSession: false,
        clientMessageId: scheduleRunClientMessageId(schedule.id, "exact-run"),
      },
    });
    expect(await host.monitorContext(agentId)).toMatchObject({ runId: "exact-run", target });
    await lease.initializationAdmission.recheck?.(f.context());
    lease.initializationAdmission.assertCurrent(f.context());
    host.invalidateAgent(agentId);
    expect(lease.assertCanRun).toThrow();
    await expect(host.monitorContext(agentId)).rejects.toThrow();
    lease.release();
  } finally {
    host.dispose();
    f.runtime.dispose();
  }
});
test("existing Music pause aborts native initialization synchronously and disposal leaves due work deferred", async () => {
  const f = fixture(),
    host = await f.create();
  try {
    const result = await host.execute(f.owner, f.request());
    if (result.type !== "responsibility" || !result.record.scheduleId) throw new Error("fixture");
    const schedule = f.rows.get(result.record.scheduleId)!;
    schedule.runs = f.createSchedule(schedule.id, "run").runs;
    const lease = await f.admission().begin(schedule, "run");
    await f.runtime.execute(f.owner, {
      action: "set_paused",
      paused: true,
      expectedRevision: 0,
      requestId: "pause",
    });
    expect(lease.assertCanRun).toThrow();
    host.dispose();
    expect(await f.admission().beforeClaim(schedule)).toBe("defer");
  } finally {
    host.dispose();
    f.runtime.dispose();
  }
});
test("persisted reserved run is recognized before ordinary restart recovery and cannot become a broader turn", async () => {
  const f = fixture();
  const schedule = f.createSchedule("song-responsibility-persisted", "lost-run");
  f.rows.set(schedule.id, schedule);
  f.replace({
    ...f.record(),
    restartRecovery: {
      clientMessageId: scheduleRunClientMessageId(schedule.id, "lost-run"),
      principalId: "original-device",
    },
  });
  const host = await f.create();
  try {
    expect(await host.permitsAgentRestart(agentId)).toBe(false);
    f.observe(scheduleRunClientMessageId(schedule.id, "lost-run"));
    await expect(host.monitorContext(agentId)).rejects.toThrow("SONG_RESPONSIBILITY_STALE");
    const handler = vi.fn();
    const dispatch = async (name: string) => {
      await assertBotsResponsibilityToolDispatch(host, agentId, name, {});
      handler();
    };
    for (const name of ["create_schedule", "create_heartbeat"])
      await expect(dispatch(name)).rejects.toThrow("SONG_RESPONSIBILITY_STALE");
    expect(handler).not.toHaveBeenCalled();
    f.observe("ordinary-user-turn");
    expect(await host.monitorContext(agentId)).toBeNull();
    await dispatch("create_heartbeat");
    expect(handler).toHaveBeenCalledOnce();
  } finally {
    host.dispose();
    f.runtime.dispose();
  }
});
test("held source qualification loses session authority before any durable reservation", async () => {
  const f = fixture(),
    host = await f.create();
  try {
    f.ports.connections.validatePrelaunchMonitorSources = vi.fn(
      async (_access, _sources, check) => {
        f.denySession();
        check?.();
        return () => check?.();
      },
    );
    await expect(host.execute(f.owner, f.request())).rejects.toThrow();
    expect(f.rows.size).toBe(0);
  } finally {
    host.dispose();
    f.runtime.dispose();
  }
});

test.each(["original", "source"] as const)(
  "%s revocation after async delivery validation still fences the synchronous write without recursion",
  async (boundary) => {
    const f = fixture();
    let sourceAllowed = true;
    let sourceChecks = 0;
    const writes = vi.fn();
    f.ports.connections.validatePrelaunchMonitorSources = vi.fn(
      async (_access, _sources, baseCheck) => {
        const checkSource = () => {
          if (!sourceAllowed) throw new BotsConnectionsError("SONG_CONNECTIONS_CHANGED");
        };
        baseCheck?.();
        checkSource();
        return () => {
          sourceChecks++;
          if (sourceChecks > 5000) throw new Error("Source guard recursively invoked itself");
          // This is the immutable base fence, never the composed returned guard.
          baseCheck?.();
          checkSource();
        };
      },
    );
    f.ports.delivery.deliver = vi.fn(async (_record, _update, checkAsync, check) => {
      await checkAsync();
      // Revoke in the caller's continuation after validation, before any write.
      if (boundary === "original") f.revoke();
      else sourceAllowed = false;
      check();
      writes();
    });
    const host = await f.create();
    try {
      const created = await host.execute(f.owner, f.request());
      if (created.type !== "responsibility" || !created.record.scheduleId)
        throw new Error("fixture");
      const schedule = f.rows.get(created.record.scheduleId)!;
      schedule.runs = f.createSchedule(schedule.id, "held-delivery").runs;
      await f.admission().begin(schedule, "held-delivery");
      f.observe(scheduleRunClientMessageId(schedule.id, "held-delivery"));
      const access = await host.tools.resolveAccess(agentId);
      if (!access) throw new Error("fixture access");
      await expect(
        host.service.report(access, {
          id: created.record.id,
          expectedRevision: 1,
          requestId: "2",
          report: {
            kind: "quiet",
            summary: "Held private update",
            progress: "Checked",
            coverage: null,
          },
        }),
      ).rejects.toThrow(
        boundary === "original" ? "SONG_RESPONSIBILITY_DENIED" : "SONG_CONNECTIONS_CHANGED",
      );
      expect(writes).not.toHaveBeenCalled();
      expect(f.ports.delivery.deliver).toHaveBeenCalledOnce();
      expect(sourceChecks).toBeGreaterThan(0);
      expect(sourceChecks).toBeLessThan(5000);
      expect(await f.persistence.load("owner")).toMatchObject({
        outbox: [{ phase: "blocked", report: { summary: "Held private update" } }],
      });
    } finally {
      host.dispose();
      f.runtime.dispose();
    }
  },
);

test("withdrawn session is denied before target reads and native or scheduler effects", async () => {
  const f = fixture(),
    host = await f.create();
  try {
    f.storage.get.mockClear();
    f.denySession();
    await expect(host.execute(f.owner, f.request())).rejects.toThrow("SONG_RESPONSIBILITY_DENIED");
    expect(f.storage.get).not.toHaveBeenCalled();
    expect(f.ports.schedules.reserveResponsibilityWake).not.toHaveBeenCalled();
  } finally {
    host.dispose();
    f.runtime.dispose();
  }
});

test("current owner receives only restricted controls and exact cleanup receipts after original device revocation", async () => {
  const f = fixture(),
    host = await f.create();
  try {
    const result = await host.execute(f.owner, f.request());
    if (result.type !== "responsibility") throw new Error("fixture");
    f.revoke();
    await expect(host.execute(f.owner, { action: "snapshot", target })).rejects.toThrow(
      "SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE",
    );
    const controls = await host.execute(f.owner, { action: "control_snapshot", target });
    expect(controls).toEqual({
      type: "controls",
      controls: [
        {
          id: result.record.id,
          target,
          revision: 1,
          status: "waiting",
          desiredState: "active",
          code: "SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE",
        },
      ],
      nextRequestId: "2",
    });
    const pause = {
      action: "pause" as const,
      id: result.record.id,
      requestId: "2",
      expectedRevision: 1,
    };
    const receipt = await host.execute(f.owner, pause);
    if (receipt.type !== "control_receipt") throw new Error("fixture control receipt");
    expect(receipt).toEqual({
      type: "control_receipt",
      requestId: "2",
      digest: expect.stringMatching(/^[a-f0-9]{64}$/),
      status: "committed",
      control: {
        id: result.record.id,
        target,
        revision: 2,
        status: "paused",
        desiredState: "paused",
        code: "SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE",
      },
      nextRequestId: "3",
    });
    await host.assertDelivery(f.owner, pause, receipt);
    const recovery = {
      action: "recover" as const,
      target,
      requestId: "2",
      expectedDigest: receipt.digest,
    };
    expect(await host.execute(f.owner, recovery)).toEqual(receipt);
    await expect(
      host.execute(f.owner, { ...recovery, expectedDigest: "f".repeat(64) }),
    ).rejects.toThrow("SONG_RESPONSIBILITY_CONFLICT");
    expect(await f.persistence.load("owner")).toMatchObject({
      records: [
        { id: result.record.id, desiredState: "paused", status: "paused", nextWakeAt: null },
      ],
    });
    expect(f.ports.schedules.pause).toHaveBeenCalledWith(result.record.scheduleId);
    expect(f.ports.schedules.reserveResponsibilityWake).toHaveBeenCalledOnce();
    f.denySession();
    await expect(host.assertDelivery(f.owner, pause, receipt)).rejects.toThrow(
      "SONG_RESPONSIBILITY_DENIED",
    );
    await expect(host.execute(f.owner, { action: "control_snapshot", target })).rejects.toThrow(
      "SONG_RESPONSIBILITY_DENIED",
    );
  } finally {
    host.dispose();
    f.runtime.dispose();
  }
});

test.each(["principal", "storage", "page", "source", "message-only", "forged-code"])(
  "unexpected %s failure cannot become a restricted control result",
  async (dependency) => {
    const f = fixture(),
      host = await f.create();
    try {
      await host.execute(f.owner, f.request());
      const failure =
        dependency === "message-only"
          ? new Error("SONG_CONNECTIONS_DENIED")
          : new Error(`UNEXPECTED_${dependency}`);
      if (dependency === "forged-code") Object.assign(failure, { code: "SONG_CONNECTIONS_DENIED" });
      if (dependency === "principal")
        f.principal.mockImplementation(() => {
          throw failure;
        });
      if (dependency === "storage") f.storage.get.mockRejectedValue(failure);
      if (dependency === "page") vi.mocked(f.ports.pages.execute).mockRejectedValue(failure);
      if (["source", "message-only", "forged-code"].includes(dependency))
        vi.mocked(f.ports.connections.validatePrelaunchMonitorSources).mockRejectedValue(failure);
      await expect(host.execute(f.owner, { action: "control_snapshot", target })).rejects.toThrow(
        "SONG_RESPONSIBILITY_UNKNOWN",
      );
    } finally {
      host.dispose();
      f.runtime.dispose();
    }
  },
);

test.each([
  new BotsConnectionsError("SONG_CONNECTIONS_DENIED"),
  new BotsConnectionsError("SONG_CONNECTIONS_CHANGED"),
  new BotsConnectionsError("SONG_CONNECTIONS_EXPIRED"),
  new BotsConnectionsError("SONG_CONNECTIONS_AUTHENTICATION"),
  new BotsConnectionsError("SONG_CONNECTIONS_APPROVAL_REQUIRED"),
  new BotsRuntimeError("SONG_RUNTIME_DENIED"),
  new BotsRuntimeError("SONG_RUNTIME_PAUSED"),
  new BotsRuntimeError("SONG_RUNTIME_CANCELLED"),
])("known typed source denial $code permits only minimal owner controls", async (failure) => {
  const f = fixture(),
    host = await f.create();
  try {
    const created = await host.execute(f.owner, f.request());
    if (created.type !== "responsibility") throw new Error("fixture");
    vi.mocked(f.ports.connections.validatePrelaunchMonitorSources).mockRejectedValue(failure);
    expect(await host.execute(f.owner, { action: "control_snapshot", target })).toEqual({
      type: "controls",
      controls: [
        {
          id: created.record.id,
          target,
          revision: 1,
          status: "waiting",
          desiredState: "active",
          code: "SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE",
        },
      ],
      nextRequestId: "2",
    });
    await expect(host.execute(f.owner, { action: "snapshot", target })).rejects.toThrow(
      "SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE",
    );
  } finally {
    host.dispose();
    f.runtime.dispose();
  }
});

test.each([
  new BotsConnectionsError("SONG_CONNECTIONS_UNAVAILABLE"),
  new BotsConnectionsError("SONG_CONNECTIONS_UNKNOWN"),
  new BotsRuntimeError("SONG_RUNTIME_UNAVAILABLE"),
])(
  "typed unavailable/unknown dependency $code cannot enable a controls fallback",
  async (failure) => {
    const f = fixture(),
      host = await f.create();
    try {
      await host.execute(f.owner, f.request());
      vi.mocked(f.ports.connections.validatePrelaunchMonitorSources).mockRejectedValue(failure);
      await expect(host.execute(f.owner, { action: "control_snapshot", target })).rejects.toThrow(
        "SONG_RESPONSIBILITY_UNKNOWN",
      );
    } finally {
      host.dispose();
      f.runtime.dispose();
    }
  },
);

test("ordinary interrupted stored work defers a wake until canonical restart recovery reconciles it", async () => {
  const f = fixture(),
    host = await f.create();
  try {
    const result = await host.execute(f.owner, f.request());
    if (result.type !== "responsibility" || !result.record.scheduleId) throw new Error("fixture");
    const schedule = f.rows.get(result.record.scheduleId)!;
    f.replace({
      ...f.record(),
      lastStatus: "running",
      restartRecovery: { principalId: "original-device", clientMessageId: "ordinary-interrupted" },
    });
    expect(await f.admission().beforeClaim(schedule)).toBe("defer");
    expect(schedule.runs).toHaveLength(0);
    f.replace({ ...f.record(), lastStatus: "closed", restartRecovery: undefined });
    expect(await f.admission().beforeClaim(schedule)).toBe("run");
  } finally {
    host.dispose();
    f.runtime.dispose();
  }
});

test.each(["active", "paused", "blocked", "usageLimited", "budgetLimited"] as const)(
  "retained %s goal defers a wake without spending its budget or altering the goal",
  async (status) => {
    const f = fixture(),
      host = await f.create();
    try {
      const created = await host.execute(f.owner, f.request());
      if (created.type !== "responsibility" || !created.record.scheduleId)
        throw new Error("fixture");
      const schedule = f.rows.get(created.record.scheduleId)!;
      const goal = createManagedGoal("Preserve existing owner work", "agent");
      goal.goal.status = status;
      f.replace({ ...f.record(), managedGoal: goal });
      expect(await f.admission().beforeClaim(schedule)).toBe("defer");
      schedule.runs = f.createSchedule(schedule.id, "contending-run").runs;
      await expect(f.admission().begin(schedule, "contending-run")).rejects.toThrow(
        "SONG_RESPONSIBILITY_DEFERRED",
      );
      expect(f.record().managedGoal).toEqual(goal);
      expect(await f.persistence.load("owner")).toMatchObject({
        records: [{ wakesUsed: 0, status: "waiting" }],
      });
      f.replace({
        ...f.record(),
        managedGoal: { ...goal, goal: { ...goal.goal, status: "complete" } },
      });
      schedule.runs = [];
      expect(await f.admission().beforeClaim(schedule)).toBe("run");
    } finally {
      host.dispose();
      f.runtime.dispose();
    }
  },
);

test("a retained goal appearing after admission fences native initialization and final dispatch", async () => {
  const f = fixture(),
    host = await f.create();
  try {
    const created = await host.execute(f.owner, f.request());
    if (created.type !== "responsibility" || !created.record.scheduleId) throw new Error("fixture");
    const schedule = f.rows.get(created.record.scheduleId)!;
    schedule.runs = f.createSchedule(schedule.id, "late-goal").runs;
    const lease = await f.admission().begin(schedule, "late-goal");
    const goal = createManagedGoal("Retain the newly selected goal", "agent");
    f.replace({ ...f.record(), managedGoal: goal });
    await expect(lease.initializationAdmission.recheck?.(f.context())).rejects.toThrow(
      "SONG_RESPONSIBILITY_DEFERRED",
    );
    await expect(lease.assertAdmissionCurrent()).rejects.toThrow("SONG_RESPONSIBILITY_DEFERRED");
    f.live({
      ...f.record(),
      config: { ...f.record().config, cwd: f.record().cwd },
      lifecycle: "idle",
      pendingPermissions: new Map(),
      managedGoal: goal,
    } as unknown as NonNullable<ReturnType<typeof f.ports.manager.getAgent>>);
    expect(lease.assertCanRun).toThrow("SONG_RESPONSIBILITY_DEFERRED");
    expect(f.record().managedGoal).toEqual(goal);
    await lease.deferred?.();
    lease.release();
    expect(await f.persistence.load("owner")).toMatchObject({
      records: [{ wakesUsed: 0, status: "waiting" }],
    });
  } finally {
    host.dispose();
    f.runtime.dispose();
  }
});

test("pending system work defers a wake without spending budget or denying private owner reads", async () => {
  const f = fixture(),
    host = await f.create();
  try {
    const created = await host.execute(f.owner, f.request());
    if (created.type !== "responsibility" || !created.record.scheduleId) throw new Error("fixture");
    const schedule = f.rows.get(created.record.scheduleId)!;
    f.pendingBackground(true);
    expect(await f.admission().beforeClaim(schedule)).toBe("defer");
    expect(schedule.runs).toHaveLength(0);
    schedule.runs = f.createSchedule(schedule.id, "queued-work-conflict").runs;
    await expect(f.admission().begin(schedule, "queued-work-conflict")).rejects.toThrow(
      "SONG_RESPONSIBILITY_DEFERRED",
    );
    expect(await f.persistence.load("owner")).toMatchObject({
      records: [{ wakesUsed: 0, status: "waiting" }],
    });
    const snapshotRequest = { action: "snapshot" as const, target };
    const snapshot = await host.execute(f.owner, snapshotRequest);
    expect(snapshot).toMatchObject({
      type: "snapshot",
      records: [{ id: created.record.id, objective: created.record.objective }],
    });
    await host.assertDelivery(f.owner, snapshotRequest, snapshot);
    expect(f.ports.manager.hasPendingBackgroundWork(agentId)).toBe(true);
    f.pendingBackground(false);
    schedule.runs = [];
    expect(await f.admission().beforeClaim(schedule)).toBe("run");
  } finally {
    host.dispose();
    f.runtime.dispose();
  }
});

test("late queued work fences native/final admission while the wake's own foreground reservation stays eligible", async () => {
  const f = fixture(),
    host = await f.create();
  try {
    const created = await host.execute(f.owner, f.request());
    if (created.type !== "responsibility" || !created.record.scheduleId) throw new Error("fixture");
    const schedule = f.rows.get(created.record.scheduleId)!;
    schedule.runs = f.createSchedule(schedule.id, "late-queued-work").runs;
    const lease = await f.admission().begin(schedule, "late-queued-work");
    f.observe(scheduleRunClientMessageId(schedule.id, "late-queued-work"));
    f.busy(true);
    await lease.initializationAdmission.recheck?.(f.context());
    expect(lease.assertCanRun).not.toThrow();
    await lease.assertAdmissionCurrent();
    f.storage.get.mockImplementationOnce(async () => {
      f.pendingBackground(true);
      return structuredClone(f.record());
    });
    await expect(lease.initializationAdmission.recheck?.(f.context())).rejects.toThrow(
      "SONG_RESPONSIBILITY_DEFERRED",
    );
    expect(() => lease.initializationAdmission.assertCurrent(f.context())).toThrow(
      "SONG_RESPONSIBILITY_DEFERRED",
    );
    expect(lease.assertCanRun).toThrow("SONG_RESPONSIBILITY_DEFERRED");
    await expect(lease.assertAdmissionCurrent()).rejects.toThrow("SONG_RESPONSIBILITY_DEFERRED");
    await lease.deferred?.();
    lease.release();
    expect(await f.persistence.load("owner")).toMatchObject({
      records: [{ wakesUsed: 0, status: "waiting" }],
    });
    expect(f.ports.manager.hasPendingBackgroundWork(agentId)).toBe(true);
  } finally {
    host.dispose();
    f.runtime.dispose();
  }
});

test("a completed exact schedule needs no pause mutation during durable responsibility cleanup", async () => {
  const f = fixture(),
    host = await f.create();
  try {
    const created = await host.execute(f.owner, f.request());
    if (created.type !== "responsibility" || !created.record.scheduleId) throw new Error("fixture");
    f.rows.get(created.record.scheduleId)!.status = "completed";
    expect(
      await host.execute(f.owner, {
        action: "pause",
        id: created.record.id,
        requestId: "2",
        expectedRevision: 1,
      }),
    ).toMatchObject({ record: { desiredState: "paused" } });
    expect(f.ports.schedules.pause).not.toHaveBeenCalled();
  } finally {
    host.dispose();
    f.runtime.dispose();
  }
});

test("genuine local owner continuation carries no fabricated principal and original session-only stays denied", async () => {
  const f = fixture();
  f.replace({ ...f.record(), owner: undefined });
  const host = await f.create();
  try {
    const created = await host.execute(f.owner, f.request());
    if (created.type !== "responsibility" || !created.record.scheduleId) throw new Error("fixture");
    const schedule = f.rows.get(created.record.scheduleId)!;
    schedule.runs = f.createSchedule(schedule.id, "local-run").runs;
    const lease = await f.admission().begin(schedule, "local-run");
    expect(lease.runOptions).toEqual({ restartPrincipalId: undefined, isRestartRecovery: true });
    expect(f.principal).not.toHaveBeenCalled();
    lease.release();
    f.replace({ ...f.record(), restartRecovery: { requiresLiveSession: true } });
    expect(await host.tools.resolveAccess(agentId)).toBeNull();
  } finally {
    host.dispose();
    f.runtime.dispose();
  }
});

test("replacing distinct owner cannot retain a wake by keeping the same effective restart principal", async () => {
  const f = fixture(),
    host = await f.create();
  try {
    const created = await host.execute(f.owner, f.request());
    if (created.type !== "responsibility" || !created.record.scheduleId) throw new Error("fixture");
    const schedule = f.rows.get(created.record.scheduleId)!;
    schedule.runs = f.createSchedule(schedule.id, "owner-run").runs;
    const lease = await f.admission().begin(schedule, "owner-run");
    f.observe(scheduleRunClientMessageId(schedule.id, "owner-run"));
    f.replace({
      ...f.record(),
      owner: { kind: "device", principalId: "replacement-device" },
      restartRecovery: { principalId: "original-device" },
    });
    await expect(host.monitorContext(agentId)).rejects.toThrow();
    lease.release();
  } finally {
    host.dispose();
    f.runtime.dispose();
  }
});

test("complete report coverage requires committed source-owner proof before any checkpoint or delivery", async () => {
  const f = fixture(),
    host = await f.create();
  try {
    const created = await host.execute(f.owner, f.request());
    if (created.type !== "responsibility" || !created.record.scheduleId) throw new Error("fixture");
    const schedule = f.rows.get(created.record.scheduleId)!;
    schedule.runs = f.createSchedule(schedule.id, "coverage-run").runs;
    const lease = await f.admission().begin(schedule, "coverage-run");
    f.observe(scheduleRunClientMessageId(schedule.id, "coverage-run"));
    const access = await host.tools.resolveAccess(agentId);
    if (!access) throw new Error("fixture access");
    const request = {
      id: created.record.id,
      expectedRevision: 1,
      requestId: "2",
      report: {
        kind: "meaningful" as const,
        summary: "Relevant update",
        progress: "Checked sources",
        coverage: {
          complete: true,
          checkedAt: new Date().toISOString(),
          cursor: null,
          evidence: ["Reported evidence"],
        },
      },
    };
    vi.mocked(f.ports.connections.assertMonitorCoverage).mockRejectedValueOnce(
      new Error("SOURCE_RECEIPT_MISSING"),
    );
    await expect(host.service.report(access, request)).rejects.toThrow("SOURCE_RECEIPT_MISSING");
    expect(await f.persistence.load("owner")).toMatchObject({
      records: [{ lastSuccessfulCoverage: null, lastReport: null }],
      outbox: [],
    });
    expect(f.ports.delivery.deliver).not.toHaveBeenCalled();
    const accepted = await host.service.report(access, request);
    expect(accepted).toMatchObject({ record: { lastSuccessfulCoverage: { complete: true } } });
    expect(f.ports.connections.assertMonitorCoverage).toHaveBeenCalledTimes(2);
    expect(f.ports.delivery.deliver).toHaveBeenCalledOnce();
    lease.release();
  } finally {
    host.dispose();
    f.runtime.dispose();
  }
});

test("source-free current-wake completion needs no Connections authority and still rejects another foreground run", async () => {
  const f = fixture();
  vi.mocked(f.ports.connections.validatePrelaunchMonitorSources).mockRejectedValue(
    new Error("NO_CONNECTIONS_AUTHORITY"),
  );
  vi.mocked(f.ports.connections.assertMonitorCoverage).mockRejectedValue(
    new Error("NO_CONNECTIONS_AUTHORITY"),
  );
  const host = await f.create();
  try {
    const input = { ...f.request(), sourceCeiling: [] };
    const created = await host.execute(f.owner, input);
    if (created.type !== "responsibility" || !created.record.scheduleId) throw new Error("fixture");
    const schedule = f.rows.get(created.record.scheduleId)!;
    schedule.runs = f.createSchedule(schedule.id, "generic-run").runs;
    const lease = await f.admission().begin(schedule, "generic-run");
    f.observe(scheduleRunClientMessageId(schedule.id, "generic-run"));
    const access = await host.tools.resolveAccess(agentId);
    if (!access) throw new Error("fixture access");
    const request = {
      id: created.record.id,
      expectedRevision: 1,
      requestId: "2",
      report: {
        kind: "final" as const,
        summary: "Canonical task complete",
        progress: "Task finished",
        coverage: {
          complete: true,
          checkedAt: new Date().toISOString(),
          cursor: null,
          evidence: ["Confirmed canonical turn evidence"],
        },
      },
    };
    f.observe("another-foreground-run");
    await expect(host.service.report(access, request)).rejects.toThrow("SONG_RESPONSIBILITY_STALE");
    f.observe(scheduleRunClientMessageId(schedule.id, "generic-run"));
    expect(await host.service.report(access, request)).toMatchObject({
      record: {
        status: "complete",
        desiredState: "complete",
        lastSuccessfulCoverage: { complete: true },
      },
    });
    expect(f.ports.connections.validatePrelaunchMonitorSources).not.toHaveBeenCalled();
    expect(f.ports.connections.assertMonitorCoverage).not.toHaveBeenCalled();
    expect(f.ports.delivery.deliver).toHaveBeenCalledOnce();
    lease.release();
  } finally {
    host.dispose();
    f.runtime.dispose();
  }
});
