import { expect, test, vi } from "vitest";
import { fixture, agentId, target } from "./fixture.test-support.js";
import { scheduleRunClientMessageId } from "../../../../server/schedule/live-run-cancellation.js";
import { BotsConnectionsError } from "../connections/index.js";
import { BotsRuntimeService } from "../runtime/index.js";
import type { BotsConnectionRuleCheckResult } from "../connections/index.js";
import {
  registerBotsResponsibilityToolsInScope,
  assertBotsResponsibilityToolDispatch,
} from "../responsibilities/index.js";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";

function ruleFixture() {
  const f = fixture();
  f.owner.sourceRulesSupported = true;
  let fingerprint = "a".repeat(64),
    allowed = true,
    epoch = 0;
  const assigned = new Map<string, BotsConnectionRuleCheckResult>();
  const sourceCurrent = () => {
    if (!allowed) throw new BotsConnectionsError("SONG_CONNECTIONS_CHANGED");
  };
  f.ports.connections.validatePrelaunchMonitorSources = vi.fn(async (_a, _s, base) => {
    base?.();
    sourceCurrent();
    const captured = epoch;
    return () => {
      base?.();
      sourceCurrent();
      if (captured !== epoch) throw new BotsConnectionsError("SONG_CONNECTIONS_CHANGED");
    };
  });
  f.ports.connections.checkRuleSources = vi.fn(async (_access, context) => {
    context.assertCurrent();
    sourceCurrent();
    const rule = context.rule!;
    const old = assigned.get(rule.checkId);
    if (!old) {
      epoch++;
      assigned.set(rule.checkId, {
        check: {
          responsibilityId: context.responsibilityId,
          revision: context.revision,
          wakeId: context.wakeId,
          runId: rule.runId,
          policyDigest: rule.policyDigest,
          checkId: rule.checkId,
        },
        observations: rule.sourceSlots.map(({ slot, sourceSeal }) => ({
          slot,
          seal: sourceSeal,
          actionId: `assigned-${rule.checkId}-${slot}`,
          effectSequence: assigned.size + 1,
          fingerprint,
          result: { text: `snapshot:${fingerprint}`, isError: false, truncated: false },
          assertCurrent: () => {},
        })),
        assertCurrent: () => {},
      });
    }
    const row = assigned.get(rule.checkId)!,
      captured = epoch;
    const check = () => {
      context.assertCurrent();
      sourceCurrent();
      if (captured !== epoch) throw new BotsConnectionsError("SONG_CONNECTIONS_CHANGED");
    };
    return {
      ...row,
      observations: row.observations.map((observation) =>
        Object.assign({}, observation, { assertCurrent: check }),
      ),
      assertCurrent: check,
    };
  });
  f.ports.connections.acknowledgeRuleCheck = vi.fn(async (_access, receipt) => {
    receipt.assertCommitted();
    epoch++;
    receipt.assertCommitted();
  });
  const request = () => ({
    ...f.request(),
    sourceRule: {
      mode: "scheduled-source-change" as const,
      comparisonVersion: 1 as const,
      everyMs: 60_000,
      maxUnchangedEveryMs: 240_000,
      maxCheckMs: 120_000,
    },
  });
  return {
    ...f,
    assigned,
    request,
    change: () => {
      fingerprint = "c".repeat(64);
    },
    revokeSource: () => {
      allowed = false;
    },
  };
}
async function setup(configure?: (fixture: ReturnType<typeof ruleFixture>) => void) {
  const f = ruleFixture();
  configure?.(f);
  const host = await f.create();
  const result = await host.execute(f.owner, f.request());
  if (result.type !== "responsibility") throw new Error("fixture");
  async function begin(record = result.record, runId = `run-${record.revision}`) {
    const schedule = f.rows.get(record.scheduleId!)!;
    schedule.runs = f.createSchedule(schedule.id, runId).runs;
    const lease = await f.admission().begin(schedule, runId);
    f.observe(scheduleRunClientMessageId(schedule.id, runId));
    const access = await host.tools.resolveAccess(agentId);
    if (!access) throw new Error("fixture");
    return { lease, access, input: { id: record.id, expectedRevision: record.revision } };
  }
  const latest = async () => {
    const value = await host.execute(f.owner, { action: "snapshot", target });
    if (value.type !== "snapshot") throw new Error("fixture");
    return value.records[0]!;
  };
  return {
    f,
    host,
    result,
    begin,
    latest,
    dispose() {
      host.dispose();
      f.runtime.dispose();
    },
  };
}

test("initial and unchanged checks stay quiet, preserve one assignment and use host backoff across wake revisions", async () => {
  const s = await setup();
  try {
    const first = await s.begin();
    const result = await s.host.service.checkSourceRule(first.access, first.input);
    expect(result.decision).toBe("initial-baseline");
    expect(result.observations).toEqual([]);
    await s.host.service.checkSourceRule(first.access, first.input);
    expect(s.f.assigned.size).toBe(1);
    expect(s.f.ports.delivery.deliver).toHaveBeenCalledTimes(1);
    expect(vi.mocked(s.f.ports.delivery.deliver).mock.calls[0]![1].attention).toBe(false);
    await first.lease.settled("succeeded");
    first.lease.release();
    const next = await s.latest();
    expect(next.revision).toBe(s.result.record.revision + 1);
    const second = await s.begin(next);
    const unchanged = await s.host.service.checkSourceRule(second.access, second.input);
    expect(unchanged.decision).toBe("unchanged");
    expect(unchanged.triggerId).toBeNull();
    await second.lease.settled("succeeded");
    second.lease.release();
    const last = await s.latest();
    expect(Date.parse(last.nextWakeAt!) - Date.now()).toBeGreaterThan(115_000);
    expect(s.f.assigned.size).toBe(2);
    expect(vi.mocked(s.f.ports.delivery.deliver).mock.calls.every((row) => !row[1].attention)).toBe(
      true,
    );
  } finally {
    s.dispose();
  }
});

test("changed snapshots retain one trigger and admit only one actual reaction report", async () => {
  const s = await setup();
  try {
    const first = await s.begin();
    await s.host.service.checkSourceRule(first.access, first.input);
    await first.lease.settled("succeeded");
    first.lease.release();
    s.f.change();
    const second = await s.begin(await s.latest());
    const changed = await s.host.service.checkSourceRule(second.access, second.input);
    const replay = await s.host.service.checkSourceRule(second.access, second.input);
    expect(changed.decision).toBe("changed");
    expect(changed.triggerId).toBeTruthy();
    expect(replay.triggerId).toBe(changed.triggerId);
    expect(s.f.assigned.size).toBe(2);
    const report = {
      ...second.input,
      requestId: "2",
      report: {
        kind: "meaningful" as const,
        summary: "A reviewed snapshot changed.",
        progress: "Reaction completed.",
        coverage: {
          complete: true,
          checkedAt: new Date().toISOString(),
          cursor: null,
          evidence: ["Actual check receipt."],
        },
      },
    };
    await s.host.service.report(second.access, report);
    await s.host.service.report(second.access, report);
    await expect(
      s.host.service.report(second.access, { ...report, requestId: "3" }),
    ).rejects.toThrow("SONG_RESPONSIBILITY_CONFLICT");
    expect(
      vi.mocked(s.f.ports.delivery.deliver).mock.calls.filter((row) => row[1].attention),
    ).toHaveLength(1);
    expect(s.f.ports.connections.acknowledgeRuleCheck).toHaveBeenCalledTimes(2);
  } finally {
    s.dispose();
  }
});

test("a source revocation while checkpoint persistence is held cannot advance its baseline", async () => {
  const s = await setup();
  let release!: () => void, entered!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const ready = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const original = s.f.ports.persistence!.save;
  s.f.ports.persistence!.save = async (owner, state, check) => {
    if (state.records[0]?.sourceRuleState?.checkpoint) {
      entered();
      await held;
    }
    await original(owner, state, check);
  };
  try {
    const wake = await s.begin();
    const pending = s.host.service.checkSourceRule(wake.access, wake.input);
    const observed = expect(pending).rejects.toThrow("SONG_RESPONSIBILITY_UNKNOWN");
    await ready;
    s.f.revokeSource();
    release();
    await observed;
    expect(await s.f.persistence.load("owner")).toMatchObject({
      records: [{ sourceRuleState: { baseline: null, checkpoint: null } }],
    });
    expect(s.f.ports.delivery.deliver).not.toHaveBeenCalled();
  } finally {
    release();
    s.dispose();
  }
});

test("model-selected continuation and self-created source policies cannot widen a rule", async () => {
  const s = await setup();
  try {
    const wake = await s.begin();
    await expect(
      s.host.service.requestNextWake(wake.access, {
        ...wake.input,
        requestId: "2",
        nextWakeAt: new Date(Date.now() + 300_000).toISOString(),
      }),
    ).rejects.toThrow("SONG_RESPONSIBILITY_DENIED");
    await expect(s.host.service.executeSelf(wake.access, s.f.request())).rejects.toThrow(
      "SONG_RESPONSIBILITY_DENIED",
    );
    expect(s.f.rows.size).toBe(1);
    expect(s.f.assigned.size).toBe(0);
  } finally {
    s.dispose();
  }
});

test("missing observation owner fails before reserving a source-rule schedule", async () => {
  const f = ruleFixture();
  delete f.ports.connections.checkRuleSources;
  const host = await f.create();
  try {
    await expect(host.execute(f.owner, f.request())).rejects.toThrow(
      "SONG_RESPONSIBILITY_UNAVAILABLE",
    );
    expect(f.rows.size).toBe(0);
  } finally {
    host.dispose();
    f.runtime.dispose();
  }
});

test("an acknowledged quiet check cannot cross a released wake at native tool output", async () => {
  const s = await setup();
  try {
    const wake = await s.begin();
    await s.host.service.checkSourceRule(wake.access, wake.input);
    const handlers = new Map<string, PaseoToolDefinition["handler"]>();
    registerBotsResponsibilityToolsInScope(
      { callerAgentId: agentId },
      s.host.tools,
      (name, _config, handler) => handlers.set(name, handler),
    );
    const original = s.host.service.assertSelfDelivery.bind(s.host.service);
    let deliveries = 0;
    s.host.service.assertSelfDelivery = async (...args) => {
      const guard = await original(...args);
      if (++deliveries === 2) queueMicrotask(() => wake.lease.release());
      return guard;
    };
    const reply = await handlers.get("check_bot_responsibility_sources")!(wake.input, {});
    expect(reply.isError).toBe(true);
    expect(reply.structuredContent).toBeUndefined();
    expect(s.f.assigned.size).toBe(1);
  } finally {
    s.dispose();
  }
});

test("an exact final report replay cannot cross a replaced canonical run at native output", async () => {
  const s = await setup();
  try {
    const first = await s.begin();
    await s.host.service.checkSourceRule(first.access, first.input);
    await first.lease.settled("succeeded");
    first.lease.release();
    s.f.change();
    const second = await s.begin(await s.latest());
    await s.host.service.checkSourceRule(second.access, second.input);
    const request = {
      ...second.input,
      requestId: "2",
      report: {
        kind: "final" as const,
        summary: "Requested reaction completed.",
        progress: "Done",
        coverage: {
          complete: true,
          checkedAt: new Date().toISOString(),
          cursor: null,
          evidence: ["Exact assigned check."],
        },
      },
    };
    await s.host.service.report(second.access, request);
    await assertBotsResponsibilityToolDispatch(
      s.host,
      agentId,
      "report_bot_responsibility",
      request,
    );
    const handlers = new Map<string, PaseoToolDefinition["handler"]>();
    registerBotsResponsibilityToolsInScope(
      { callerAgentId: agentId },
      s.host.tools,
      (name, _config, handler) => handlers.set(name, handler),
    );
    const original = s.host.service.assertSelfDelivery.bind(s.host.service);
    let deliveries = 0;
    s.host.service.assertSelfDelivery = async (...args) => {
      const guard = await original(...args);
      if (++deliveries === 2) queueMicrotask(() => s.f.observe("different-current-foreground"));
      return guard;
    };
    const reply = await handlers.get("report_bot_responsibility")!(request, {});
    expect(reply.isError).toBe(true);
    expect(reply.structuredContent).toBeUndefined();
    expect(s.f.assigned.size).toBe(2);
    expect(
      vi.mocked(s.f.ports.delivery.deliver).mock.calls.filter((row) => row[1].attention),
    ).toHaveLength(1);
  } finally {
    s.dispose();
  }
});

test("owner startup reconciles a delivered check after acknowledgement failure and run release without recollecting", async () => {
  const s = await setup();
  let restarted: Awaited<ReturnType<typeof s.f.create>> | undefined;
  try {
    const wake = await s.begin();
    vi.mocked(s.f.ports.connections.acknowledgeRuleCheck!).mockRejectedValueOnce(
      new Error("ack-transport-unavailable"),
    );
    await expect(s.host.service.checkSourceRule(wake.access, wake.input)).rejects.toThrow(
      "ack-transport-unavailable",
    );
    const before = (await s.f.persistence.load("owner")) as Parameters<
      typeof s.f.persistence.save
    >[1];
    const checkpoint = before.records[0]!.sourceRuleState!.checkpoint!;
    expect(checkpoint.acknowledged).toBe(false);
    expect(before.outbox.find((row) => row.id === checkpoint.completion!.id)?.phase).toBe(
      "delivered",
    );
    const assignment = structuredClone(checkpoint.observations);
    wake.lease.release();
    s.f.observe(null);
    s.host.dispose();
    restarted = await s.f.create();
    await restarted.service.flushOutbox("owner");
    const after = (await s.f.persistence.load("owner")) as typeof before;
    expect(after.records[0]!.sourceRuleState!.checkpoint).toMatchObject({
      id: checkpoint.id,
      digest: checkpoint.digest,
      observations: assignment,
      completion: checkpoint.completion,
      acknowledged: true,
    });
    expect(s.f.assigned.size).toBe(1);
    expect(s.f.ports.connections.checkRuleSources).toHaveBeenCalledTimes(1);
    expect(s.f.ports.connections.acknowledgeRuleCheck).toHaveBeenCalledTimes(2);
    await restarted.service.flushOutbox("owner");
    expect(s.f.ports.connections.acknowledgeRuleCheck).toHaveBeenCalledTimes(2);
  } finally {
    restarted?.dispose();
    s.dispose();
  }
});

test("outbox pressure preserves delivered unacknowledged completion proof through recovery and exact owner acknowledgement", async () => {
  const s = await setup();
  let restarted: Awaited<ReturnType<typeof s.f.create>> | undefined;
  try {
    const wake = await s.begin();
    let available = false;
    const acknowledge = s.f.ports.connections.acknowledgeRuleCheck!;
    const original = vi.mocked(acknowledge).getMockImplementation()!;
    vi.mocked(acknowledge).mockImplementation(async (...args) => {
      if (!available) throw new Error("ack-offline");
      return original(...args);
    });
    await expect(s.host.service.checkSourceRule(wake.access, wake.input)).rejects.toThrow(
      "ack-offline",
    );
    const saved = (await s.f.persistence.load("owner")) as Parameters<
      typeof s.f.persistence.save
    >[1];
    const completion = saved.records[0]!.sourceRuleState!.checkpoint!.completion!;
    const row = saved.outbox.find((candidate) => candidate.id === completion.id)!;
    // Existing canonical delivery proof is first, so ordinary FIFO compaction
    // would destroy it when restart adds its distinct recovery warning.
    saved.outbox = [
      row,
      ...Array.from({ length: 255 }, (_, index) => ({
        ...structuredClone(row),
        id: `unrelated-delivered-${index}`,
      })),
    ];
    wake.lease.release();
    s.f.observe(null);
    s.host.dispose();
    await s.f.persistence.save("owner", saved, () => {});
    restarted = await s.f.create();
    const retained = (await s.f.persistence.load("owner")) as typeof saved;
    expect(retained.outbox).toHaveLength(256);
    expect(retained.outbox.find((candidate) => candidate.id === completion.id)).toEqual(row);
    expect(retained.records[0]!.sourceRuleState!.checkpoint!.acknowledged).toBe(false);
    available = true;
    await restarted.service.flushOutbox("owner");
    const reconciled = (await s.f.persistence.load("owner")) as typeof saved;
    expect(reconciled.records[0]!.sourceRuleState!.checkpoint!.acknowledged).toBe(true);
    expect(s.f.ports.connections.checkRuleSources).toHaveBeenCalledTimes(1);
    expect(s.f.assigned.size).toBe(1);
  } finally {
    restarted?.dispose();
    s.dispose();
  }
});

test("an unavailable model report cannot reopen an uncertain source assignment through resume or edit", async () => {
  const s = await setup();
  try {
    const wake = await s.begin();
    vi.mocked(s.f.ports.connections.checkRuleSources!).mockRejectedValueOnce(
      new BotsConnectionsError("SONG_CONNECTIONS_UNKNOWN"),
    );
    await expect(s.host.service.checkSourceRule(wake.access, wake.input)).rejects.toThrow(
      "SONG_CONNECTIONS_UNKNOWN",
    );
    await s.host.service.report(wake.access, {
      ...wake.input,
      requestId: "2",
      report: {
        kind: "unavailable",
        summary: "Source outcome was not confirmed.",
        progress: "Needs review",
        coverage: null,
      },
    });
    await wake.lease.settled("succeeded");
    wake.lease.release();
    const current = await s.latest();
    const paused = await s.host.execute(s.f.owner, {
      action: "pause",
      requestId: "3",
      id: current.id,
      expectedRevision: current.revision,
    });
    if (paused.type !== "responsibility") throw new Error("fixture");
    const nextWakeAt = new Date(Date.now() + 60_000).toISOString();
    await expect(
      s.host.execute(s.f.owner, {
        action: "resume",
        requestId: "4",
        id: current.id,
        expectedRevision: paused.record.revision,
        nextWakeAt,
      }),
    ).rejects.toThrow("SONG_RESPONSIBILITY_UNKNOWN");
    const { action: _action, requestId: _request, target: _target, ...edit } = s.f.request();
    await expect(
      s.host.execute(s.f.owner, {
        ...edit,
        action: "edit",
        requestId: "4",
        id: current.id,
        expectedRevision: paused.record.revision,
        nextWakeAt,
      }),
    ).rejects.toThrow("SONG_RESPONSIBILITY_UNKNOWN");
    const completed = await s.host.execute(s.f.owner, {
      action: "complete",
      requestId: "4",
      id: current.id,
      expectedRevision: paused.record.revision,
    });
    expect(completed.type === "responsibility" && completed.record.desiredState).toBe("complete");
    expect(s.f.rows.size).toBe(1);
    expect(s.f.ports.connections.checkRuleSources).toHaveBeenCalledTimes(1);
  } finally {
    s.dispose();
  }
});

test("trusted pre-provider deferral refunds its check but an observed check cannot be refunded", async () => {
  const s = await setup();
  try {
    const schedule = s.f.rows.get(s.result.record.scheduleId!)!;
    schedule.runs = s.f.createSchedule(schedule.id, "unadmitted-run").runs;
    const deferred = await s.f.admission().begin(schedule, "unadmitted-run");
    await deferred.deferred();
    deferred.release();
    const saved = (await s.f.persistence.load("owner")) as Parameters<
      typeof s.f.persistence.save
    >[1];
    expect(saved.records[0]!.sourceRuleState!.activeCheck).toBeNull();
    expect(saved.records[0]!.wakesUsed).toBe(0);
    const wake = await s.begin(await s.latest(), "real-admitted-run");
    await s.host.service.checkSourceRule(wake.access, wake.input);
    await expect(wake.lease.deferred()).rejects.toThrow("SONG_RESPONSIBILITY_UNKNOWN");
    expect(s.f.assigned.size).toBe(1);
  } finally {
    s.dispose();
  }
});

test("a source that expires before the next cadence settles quietly into a persisted pause", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const start = Date.now();
  const s = await setup((f) => {
    f.source.expiresAt = start + 90_000;
  });
  try {
    const wake = await s.begin();
    await s.host.service.checkSourceRule(wake.access, wake.input);
    vi.setSystemTime(start + 60_000);
    await wake.lease.settled("succeeded");
    wake.lease.release();
    const saved = (await s.f.persistence.load("owner")) as Parameters<
      typeof s.f.persistence.save
    >[1];
    expect(saved.records[0]).toMatchObject({
      desiredState: "paused",
      status: "paused",
      nextWakeAt: null,
      progress: "Source checks stopped: no-slot-before-expiry.",
      activeWake: { phase: "settled" },
    });
    expect(s.f.rows.size).toBe(1);
    expect(s.f.assigned.size).toBe(1);
    expect(vi.mocked(s.f.ports.delivery.deliver).mock.calls.every((row) => !row[1].attention)).toBe(
      true,
    );
  } finally {
    s.dispose();
    vi.useRealTimers();
  }
});

test("a deferred callback from a released lease cannot erase its unresolved check or refund it", async () => {
  const s = await setup();
  try {
    const wake = await s.begin();
    wake.lease.release();
    await expect(wake.lease.deferred()).rejects.toThrow("SONG_RESPONSIBILITY_UNKNOWN");
    const saved = (await s.f.persistence.load("owner")) as Parameters<
      typeof s.f.persistence.save
    >[1];
    expect(saved.records[0]!.wakesUsed).toBe(1);
    expect(saved.records[0]!.sourceRuleState!.activeCheck).not.toBeNull();
    expect(saved.records[0]!.activeWake!.phase).toBe("admitted");
  } finally {
    s.dispose();
  }
});

test("owner metadata reconciliation completes after source revocation while private reads remain denied", async () => {
  const s = await setup();
  let restarted: Awaited<ReturnType<typeof s.f.create>> | undefined;
  try {
    const wake = await s.begin();
    vi.mocked(s.f.ports.connections.acknowledgeRuleCheck!).mockRejectedValueOnce(
      new Error("lost-ack"),
    );
    await expect(s.host.service.checkSourceRule(wake.access, wake.input)).rejects.toThrow(
      "lost-ack",
    );
    wake.lease.release();
    s.f.observe(null);
    s.host.dispose();
    s.f.revokeSource();
    restarted = await s.f.create();
    await restarted.service.flushOutbox("owner");
    const saved = (await s.f.persistence.load("owner")) as Parameters<
      typeof s.f.persistence.save
    >[1];
    expect(saved.records[0]!.sourceRuleState!.checkpoint!.acknowledged).toBe(true);
    await expect(
      restarted.execute(s.f.owner, { action: "snapshot", target, recordId: s.result.record.id }),
    ).rejects.toThrow("SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE");
    expect(s.f.ports.connections.checkRuleSources).toHaveBeenCalledTimes(1);
  } finally {
    restarted?.dispose();
    s.dispose();
  }
});

test("a published runtime pause fences private output after a child tool lease releases and before pause persistence completes", async () => {
  let entered!: () => void, release!: () => void;
  const ready = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let value: unknown = null,
    fence: unknown = null;
  const runtime = new BotsRuntimeService({
    isSongAgent: async () => true,
    persistence: {
      load: async () => value,
      save: async (_owner, state) => {
        value = state;
      },
      loadFence: async () => fence,
      fence: async (_owner, state) => {
        entered();
        await held;
        fence = state;
      },
    },
  });
  const s = await setup((f) => {
    f.ports.runtime = runtime;
  });
  let pause: ReturnType<typeof runtime.execute> | undefined;
  try {
    const wake = await s.begin();
    const child = await runtime.beginAgentOperation(agentId, "tool");
    const result = await s.host.service.checkSourceRule(wake.access, wake.input);
    const guard = await s.host.service.assertSelfDelivery(wake.access, result);
    child.release();
    guard();
    const foreground = s.f.ports.manager.getCurrentForegroundRun(agentId);
    pause = runtime.execute(
      { ownerId: "owner", actor: "owner", authorize: async () => true },
      { action: "set_paused", paused: true, expectedRevision: 0, requestId: "pause-exact-runtime" },
    );
    const observed = pause.catch((error: unknown) => error);
    await ready;
    // Neither source generation nor the actual foreground run changed. Only the
    // still-owned parent turn signal can retire this retained result here.
    expect(s.f.ports.manager.getCurrentForegroundRun(agentId)).toEqual(foreground);
    expect(() => guard()).toThrow("SONG_RUNTIME_CANCELLED");
    expect(s.f.assigned.size).toBe(1);
    release();
    await observed;
  } finally {
    release();
    await pause?.catch(() => undefined);
    runtime.dispose();
    s.dispose();
  }
});
