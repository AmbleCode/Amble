import { createHash, randomUUID } from "node:crypto";
import { describe, expect, test, vi } from "vitest";
import {
  canonicalBotResponsibilityRequest,
  BotResponsibilityControlSchema,
  BotResponsibilityControlReceiptSchema,
  type BotResponsibilitiesRequest,
  type BotResponsibilityReport,
} from "@getpaseo/protocol/bot-responsibilities";
import { BotsResponsibilitiesService } from "./service.js";
import {
  BotsResponsibilityError as Fault,
  type BotsResponsibilityAccess,
  type BotsResponsibilityPorts,
  type BotsResponsibilityState,
} from "./contracts.js";

const AGENT = "11111111-1111-4111-8111-111111111111";
const target = {
  dotId: "dot",
  serverId: "host",
  workspaceId: "workspace",
  agentId: AGENT,
};
const now = Date.parse("2026-10-20T01:00:00Z");
class SourceAccessDenied extends Error {
  readonly code = "BOT_CONNECTIONS_EXPIRED";
}
function gate() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
function fixture() {
  let stored: BotsResponsibilityState | null = null,
    fences: Record<string, Parameters<BotsResponsibilityPorts["persistence"]["fence"]>[2]> = {},
    allowed = true,
    originalAllowed = true;
  let model = "model",
    ready: Awaited<ReturnType<BotsResponsibilityPorts["readiness"]>> = "ready";
  let foreground: string | null = null;
  const schedules = new Map<
    string,
    {
      id: string;
      agentId: string;
      at: string;
      runs: Array<{ id: string; status: "running" | "succeeded" | "failed" }>;
    }
  >();
  const assertCurrent = () => {
    if (!allowed) throw new Fault("BOT_RESPONSIBILITY_DENIED");
  };
  const assertAuthorityCurrent = () => {
    assertCurrent();
    if (!originalAllowed) throw new Fault("BOT_RESPONSIBILITY_DENIED");
  };
  const owner: BotsResponsibilityAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => allowed,
    assertCurrent,
  };
  const self: BotsResponsibilityAccess = {
    ...owner,
    actor: "agent",
    agentId: AGENT,
  };
  const delivered = new Map<string, { attention: boolean; digest: string }>();
  const ports: BotsResponsibilityPorts = {
    serverId: "host",
    now: () => now,
    newId: randomUUID,
    isPrivateAccessDenial: (error) => error instanceof SourceAccessDenied,
    persistence: {
      load: async () => structuredClone(stored),
      loadFences: async () => structuredClone(fences),
      save: async (_owner, state, check) => {
        check();
        stored = structuredClone(state);
      },
      fence: async (_owner, id, value) => {
        fences[id] = structuredClone(value);
      },
    },
    ownerAccess: async () => owner,
    resolveAuthority: async (_access, t) => ({
      snapshot: {
        ownerId: "owner",
        principalId: "principal",
        kind: "durable_owner",
        target: t,
        provider: "claude",
        model,
        executionPlacement: "placement",
        grantRevision: "revision",
      },
      assertCurrent: assertAuthorityCurrent,
      initializationAdmission: { assertCurrent: assertAuthorityCurrent },
    }),
    assertSources: vi.fn(async (_access, _record, check) => {
      check();
    }),
    assertReport: vi.fn(async (_access, _record, _context, _report, check) => {
      check();
    }),
    targetForAgent: async (agent) => (agent === AGENT ? target : null),
    currentRun: () => (foreground ? { runId: foreground } : null),
    readiness: async () => ready,
    schedule: {
      reserve: vi.fn(async (input, check) => {
        check();
        if (!schedules.has(input.id))
          schedules.set(input.id, {
            id: input.id,
            at: input.at,
            agentId: input.agentId,
            runs: [],
          });
      }),
      inspect: async (id) => structuredClone(schedules.get(id) ?? null),
      pause: vi.fn(async () => {}),
      stopRun: vi.fn(async () => "stopped" as const),
    },
    delivery: {
      deliver: vi.fn(async (_record, update, asyncCheck, check) => {
        await asyncCheck();
        check();
        const prior = delivered.get(update.id);
        if (prior && prior.digest !== update.digest) throw new Error("changed");
        delivered.set(update.id, {
          attention: update.attention,
          digest: update.digest,
        });
      }),
    },
  };
  let service = new BotsResponsibilitiesService(ports);
  const create: Extract<BotResponsibilitiesRequest, { action: "create" }> = {
    action: "create",
    requestId: "1",
    target,
    expectedProvider: "claude",
    expectedModel: "model",
    name: "Check",
    objective: "Keep the outcome on track",
    updateCriteria: "Changed useful findings",
    sourceCeiling: [],
    nextWakeAt: "2026-10-20T01:01:00Z",
    budget: { maxWakes: 10000, expiresAt: "2026-10-21T01:00:00Z" },
  };
  async function save() {
    const result = await service.execute(owner, create);
    if (result.type !== "responsibility") throw new Error("result");
    return result.record;
  }
  async function begin() {
    const record = await save(),
      runId = randomUUID();
    schedules.get(record.scheduleId!)!.runs.push({ id: runId, status: "running" });
    const lease = await service.beginWake("owner", record.scheduleId!, runId);
    foreground = runId;
    return { record, runId, lease };
  }
  return {
    ports,
    owner,
    self,
    create,
    save,
    begin,
    schedules,
    delivered,
    get service() {
      return service;
    },
    restart: () => {
      service = new BotsResponsibilitiesService(ports);
    },
    stored: () => structuredClone(stored),
    revoke: () => {
      allowed = false;
    },
    revokeOriginal: () => {
      originalAllowed = false;
    },
    setModel: (value: string) => {
      model = value;
    },
    setReady: (value: typeof ready) => {
      ready = value;
    },
    setRun: (value: string | null) => {
      foreground = value;
    },
  };
}
test("a Bot reset finishes only that conversation's goals and keeps the records", async () => {
  const f = fixture();
  await f.service.execute(f.owner, f.create);
  await expect(f.service.completeForAgents(f.owner, new Set(["someone-else"]))).resolves.toBe(0);
  await expect(f.service.completeForAgents(f.owner, new Set([AGENT]))).resolves.toBe(1);
  await expect(f.service.openForAgents(f.owner, new Set([AGENT]))).resolves.toEqual([]);
  await expect(f.service.openForAgents(f.self, new Set([AGENT]))).rejects.toThrow(
    "BOT_RESPONSIBILITY_DENIED",
  );
});

test("due preflight defers without waiting for an owner pause holding the runtime lane", async () => {
  const f = fixture();
  const record = await f.save();
  const entered = gate();
  const release = gate();
  const fence = f.ports.persistence.fence;
  f.ports.persistence.fence = async (...args) => {
    entered.resolve();
    await release.promise;
    await fence(...args);
  };
  const sources = vi.mocked(f.ports.assertSources).mock.calls.length;
  const pause = f.service.execute(f.owner, {
    action: "pause",
    requestId: "2",
    id: record.id,
    expectedRevision: record.revision,
  });
  await entered.promise;
  try {
    // A canonical due claim can hold its schedule-store lock at this point.
    // It must return without entering the lane which will later pause that store.
    expect(await f.service.beforeClaim("owner", record.scheduleId!)).toBe("defer");
    expect(vi.mocked(f.ports.assertSources).mock.calls).toHaveLength(sources);
    expect(f.ports.schedule.pause).not.toHaveBeenCalled();
  } finally {
    release.resolve();
    await pause;
  }
  expect(f.ports.schedule.pause).toHaveBeenCalledOnce();
  expect(f.stored()?.records[0]).toMatchObject({
    desiredState: "paused",
    wakesUsed: 0,
  });
  expect(f.schedules.get(record.scheduleId!)?.runs).toEqual([]);
});

const report = (
  kind: BotResponsibilityReport["kind"] = "quiet",
  summary = "Unchanged",
): BotResponsibilityReport => ({
  kind,
  summary,
  progress: "Checked",
  coverage: {
    complete: true,
    checkedAt: "2026-10-20T01:01:00Z",
    cursor: "cursor",
    evidence: ["source result receipt"],
  },
});
const reviewedSource = () => ({
  target: {
    dotId: target.dotId,
    workspaceId: target.workspaceId,
    agentId: AGENT,
  },
  serverName: "private-mail-server",
  pageBindingRevision: 1,
  bindingRevision: 2,
  globalRevision: 3,
  specialistRevision: 4,
  catalogRevision: 5,
  configRevision: "a".repeat(64),
  operation: {
    kind: "tool" as const,
    name: "private-read-folder",
    arguments: { folder: "private-reviewed-folder" },
  },
  scope: "exact-operation" as const,
  expiresAt: now + 86400000,
  seal: "b".repeat(64),
});
const requestDigest = (request: BotResponsibilitiesRequest) =>
  createHash("sha256").update(canonicalBotResponsibilityRequest(request)).digest("hex");

describe("durable Bot responsibility admission", () => {
  test("definite capacity rejection before write does not poison unrelated owner reads", async () => {
    const f = fixture(),
      save = f.ports.persistence.save;
    f.ports.persistence.save = async () => {
      throw new Fault("BOT_RESPONSIBILITY_LIMIT");
    };
    await expect(f.save()).rejects.toThrow("LIMIT");
    expect(await f.service.execute(f.owner, { action: "snapshot", target })).toMatchObject({
      records: [],
      nextRequestId: "1",
    });
    f.ports.persistence.save = save;
    await f.save();
    expect(f.schedules.size).toBe(1);
  });
  test("frozen expiry remains a synchronous gate after an awaited admission", async () => {
    const f = fixture(),
      { lease } = await f.begin();
    f.ports.now = () => now + 2 * 86400000;
    expect(() => lease.assertCanRun()).toThrow("STALE");
    await expect(f.service.monitorContext(AGENT)).rejects.toThrow("STALE");
  });
  test("an admitted source wake cannot create another responsibility to expand its budget", async () => {
    const f = fixture();
    await f.begin();
    await expect(
      f.service.executeSelf(f.self, {
        ...f.create,
        requestId: "2",
        objective: "Expanded monitoring",
        budget: { ...f.create.budget, maxWakes: 10000 },
      }),
    ).rejects.toThrow("DENIED");
    expect(f.stored()!.records).toHaveLength(1);
    expect(f.schedules.size).toBe(1);
  });
  test("pause fence retains exact prepared request when the state write fails", async () => {
    const f = fixture(),
      { record } = await f.begin();
    const save = f.ports.persistence.save;
    f.ports.persistence.save = async () => {
      throw new Error("disk unavailable");
    };
    const request = {
      action: "pause" as const,
      id: record.id,
      expectedRevision: 1,
      requestId: "2",
    };
    await expect(f.service.execute(f.owner, request)).rejects.toThrow("UNKNOWN");
    f.ports.persistence.save = save;
    f.restart();
    const expectedDigest = createHash("sha256")
      .update(canonicalBotResponsibilityRequest(request))
      .digest("hex");
    expect(
      await f.service.execute(f.owner, {
        action: "recover",
        target,
        requestId: "2",
        expectedDigest,
      }),
    ).toMatchObject({
      status: "prepared",
      record: { desiredState: "paused", status: "paused" },
    });
    expect(await f.service.execute(f.owner, request)).toMatchObject({
      record: { desiredState: "paused", revision: 2 },
    });
    expect(f.schedules.size).toBe(1);
  });
  test("original sealed sources survive restart and current source loss cannot widen a wake", async () => {
    const f = fixture();
    const source = {
      target: {
        dotId: target.dotId,
        workspaceId: target.workspaceId,
        agentId: AGENT,
      },
      serverName: "mail",
      pageBindingRevision: 1,
      bindingRevision: 2,
      globalRevision: 3,
      specialistRevision: 4,
      catalogRevision: 5,
      configRevision: "a".repeat(64),
      operation: {
        kind: "tool" as const,
        name: "read_folder",
        arguments: { folder: "reviewed-only" },
      },
      scope: "exact-operation" as const,
      expiresAt: now + 86400000,
      seal: "b".repeat(64),
    };
    f.create.sourceCeiling.push(source);
    const record = await f.save();
    f.restart();
    f.ports.assertSources = async (_access, saved) => {
      expect(saved.sourceCeiling).toEqual([source]);
      throw new Fault("BOT_RESPONSIBILITY_STALE");
    };
    expect(await f.service.beforeClaim("owner", record.scheduleId!)).toBe("defer");
    expect(f.stored()!.records[0].sourceCeiling).toEqual([source]);
    expect(f.stored()!.records[0].wakesUsed).toBe(0);
  });
  test("same request returns exact record and reservation across restart; changed digest has no effect", async () => {
    const f = fixture(),
      record = await f.save();
    f.restart();
    expect(await f.save()).toEqual(record);
    await expect(f.service.execute(f.owner, { ...f.create, objective: "changed" })).rejects.toThrow(
      "CONFLICT",
    );
    expect(f.schedules.size).toBe(1);
    expect(f.stored()!.records[0].authority.model).toBe("model");
  });
  test("lost scheduler acknowledgement reconciles prepared exact identity without another schedule", async () => {
    const f = fixture(),
      reserve = f.ports.schedule.reserve;
    f.ports.schedule.reserve = async (input, check) => {
      await reserve(input, check);
      throw new Error("lost acknowledgement");
    };
    await expect(f.save()).rejects.toThrow("UNKNOWN");
    expect(f.stored()!.receipts[0].status).toBe("prepared");
    f.ports.schedule.reserve = reserve;
    f.restart();
    await f.save();
    expect(f.schedules.size).toBe(1);
    expect(f.stored()!.receipts[0].status).toBe("committed");
  });
  test("read-only request recovery checks immutable digest and exact target", async () => {
    const f = fixture();
    await f.save();
    const expectedDigest = createHash("sha256")
      .update(canonicalBotResponsibilityRequest(f.create))
      .digest("hex");
    expect(
      await f.service.execute(f.owner, {
        action: "recover",
        target,
        requestId: "1",
        expectedDigest,
      }),
    ).toMatchObject({ type: "recovery", status: "committed" });
    await expect(
      f.service.execute(f.owner, {
        action: "recover",
        target,
        requestId: "1",
        expectedDigest: "0".repeat(64),
      }),
    ).rejects.toThrow("CONFLICT");
  });
  test("reviewed model replacement and foreign server deny before persistence or reservation", async () => {
    const f = fixture();
    f.setModel("replacement");
    await expect(f.save()).rejects.toThrow("STALE");
    await expect(
      f.service.execute(f.owner, {
        ...f.create,
        target: { ...target, serverId: "foreign" },
      }),
    ).rejects.toThrow("DENIED");
    expect(f.stored()).toBeNull();
    expect(f.schedules.size).toBe(0);
  });
  test("current authority revoked during source lookup denies creation", async () => {
    const f = fixture(),
      held = gate(),
      started = gate();
    f.ports.assertSources = async () => {
      started.resolve();
      await held.promise;
    };
    const save = f.save();
    await started.promise;
    f.revoke();
    held.resolve();
    await expect(save).rejects.toThrow("DENIED");
    expect(f.schedules.size).toBe(0);
    expect(f.stored()).toBeNull();
  });
  test.each(["busy", "pending_input"] as const)(
    "%s defers without admission or wake budget",
    async (state) => {
      const f = fixture(),
        record = await f.save();
      f.setReady(state);
      expect(await f.service.beforeClaim("owner", record.scheduleId!)).toBe("defer");
      expect(f.stored()!.records[0].wakesUsed).toBe(0);
      expect(f.stored()!.records[0].activeWake!.phase).toBe("scheduled");
    },
  );
  test("late busy race refunds exact unadmitted wake and admits same reservation later", async () => {
    const f = fixture(),
      { record, lease } = await f.begin();
    f.setRun(null);
    await lease.deferred();
    lease.release();
    expect(f.stored()!.records[0]).toMatchObject({
      wakesUsed: 0,
      status: "waiting",
      activeWake: { phase: "scheduled", runId: null },
    });
    expect(await f.service.beforeClaim("owner", record.scheduleId!)).toBe("run");
  });
  test("pause publishes fence while initialization is awaiting; restart retains pause", async () => {
    const f = fixture(),
      { record, lease } = await f.begin();
    await f.service.execute(f.owner, {
      action: "pause",
      requestId: "2",
      id: record.id,
      expectedRevision: 1,
    });
    expect(() => lease.assertCanRun()).toThrow("STALE");
    await expect(f.service.monitorContext(AGENT)).rejects.toThrow("STALE");
    f.restart();
    const snapshot = await f.service.execute(f.owner, {
      action: "snapshot",
      target,
    });
    expect(snapshot).toMatchObject({
      records: [{ status: "paused", desiredState: "paused" }],
    });
    expect(f.ports.schedule.stopRun).toHaveBeenCalledOnce();
  });
  test("interrupted admitted run stays unknown and blocks ordinary restart plus wake replay", async () => {
    const f = fixture(),
      { record } = await f.begin();
    f.restart();
    expect(await f.service.permitsAgentRestart("owner", AGENT)).toBe(false);
    await expect(f.service.monitorContext(AGENT)).rejects.toThrow("STALE");
    await expect(
      f.service.execute(f.owner, {
        action: "resume",
        requestId: "2",
        id: record.id,
        expectedRevision: 1,
        nextWakeAt: "2026-10-20T02:00:00Z",
      }),
    ).rejects.toThrow("UNKNOWN");
    expect(f.schedules.size).toBe(1);
  });
  test("unreported current wake cannot use a prior wake checkpoint to establish success", async () => {
    const f = fixture(),
      { record, lease } = await f.begin();
    await lease.settled("succeeded");
    lease.release();
    const snapshot = await f.service.execute(f.owner, {
      action: "snapshot",
      target,
    });
    expect(snapshot).toMatchObject({
      records: [{ id: record.id, status: "recovery_required" }],
    });
  });
});

describe("restricted owner controls and immutable cleanup receipts", () => {
  test.each([
    ["owner", "original"],
    ["owner", "source"],
    ["self", "original"],
    ["self", "source"],
  ] as const)(
    "%s private response denies %s revocation after final async proof",
    async (actor, revoke) => {
      const f = fixture();
      let sourceCurrent = true;
      f.ports.assertSources = async (_access, _record, baseCheck) => {
        baseCheck();
        return () => {
          baseCheck();
          if (!sourceCurrent) throw new Fault("BOT_RESPONSIBILITY_STALE");
        };
      };
      await f.save();
      const request = { action: "snapshot" as const, target };
      const snapshot = await f.service.execute(f.owner, request);
      const guard =
        actor === "owner"
          ? await f.service.assertDelivery(f.owner, request, snapshot)
          : await f.service.assertSelfDelivery(f.self, snapshot);
      if (revoke === "original") f.revokeOriginal();
      else sourceCurrent = false;
      await expect(f.owner.authorize()).resolves.toBe(true);
      const emit = vi.fn();
      expect(() => {
        guard();
        emit(snapshot);
      }).toThrow();
      expect(emit).not.toHaveBeenCalled();
    },
  );

  test("private and control response guards re-read current cached revision at emit", async () => {
    const f = fixture(),
      record = await f.save(),
      request = { action: "snapshot" as const, target },
      controlRequest = { action: "control_snapshot" as const, target };
    const snapshot = await f.service.execute(f.owner, request);
    const controls = await f.service.execute(f.owner, controlRequest);
    const privateGuard = await f.service.assertDelivery(f.owner, request, snapshot);
    const controlGuard = await f.service.assertDelivery(f.owner, controlRequest, controls);
    const selfGuard = await f.service.assertSelfDelivery(f.self, snapshot);
    await f.service.execute(f.owner, {
      action: "pause",
      id: record.id,
      requestId: "2",
      expectedRevision: 1,
    });
    expect(privateGuard).toThrow("STALE");
    expect(controlGuard).toThrow("STALE");
    expect(selfGuard).toThrow("STALE");
  });

  test("control metadata retains only current admin authority and still fences abort and disposal", async () => {
    const f = fixture();
    await f.save();
    const request = { action: "control_snapshot" as const, target };
    const controls = await f.service.execute(f.owner, request);
    const controller = new AbortController();
    const guard = await f.service.assertDelivery(f.owner, request, controls);
    const abortGuard = await f.service.assertDelivery(
      f.owner,
      request,
      controls,
      controller.signal,
    );
    f.revokeOriginal();
    f.ports.assertSources = async () => {
      throw new Fault("BOT_RESPONSIBILITY_STALE");
    };
    expect(guard).not.toThrow();
    controller.abort();
    expect(abortGuard).toThrow("DENIED");
    f.service.dispose();
    expect(guard).toThrow("UNAVAILABLE");
  });

  test("private returned delivery guard denies service disposal and current admin revoke", async () => {
    const f = fixture();
    await f.save();
    const request = { action: "snapshot" as const, target };
    const snapshot = await f.service.execute(f.owner, request);
    const guard = await f.service.assertDelivery(f.owner, request, snapshot);
    f.revoke();
    expect(guard).toThrow("DENIED");
    f.service.dispose();
    expect(guard).toThrow("UNAVAILABLE");
  });
  test("revoked source coexists with a valid private record without disclosing source/report content", async () => {
    const f = fixture();
    f.create.name = "private-name";
    f.create.objective = "private-objective";
    f.create.sourceCeiling = [reviewedSource()];
    const { record } = await f.begin();
    await f.service.report(f.self, {
      id: record.id,
      expectedRevision: 1,
      requestId: "2",
      report: report("quiet", "private-report-summary"),
    });
    const second = await f.service.execute(f.owner, {
      ...f.create,
      requestId: "3",
      sourceCeiling: [],
    });
    if (second.type !== "responsibility") throw new Error("result");
    f.ports.assertSources = async (_access, saved) => {
      if (saved.id === record.id) throw new SourceAccessDenied("BOT_CONNECTIONS_EXPIRED");
    };
    f.restart();
    const controls = await f.service.execute(f.owner, {
      action: "control_snapshot",
      target,
    });
    expect(controls).toEqual({
      type: "controls",
      controls: [
        {
          id: record.id,
          target,
          revision: 1,
          status: "recovery_required",
          desiredState: "active",
          code: "BOT_RESPONSIBILITY_PRIVATE_UNAVAILABLE",
        },
        {
          id: second.record.id,
          target,
          revision: 1,
          status: "waiting",
          desiredState: "active",
          code: null,
        },
      ],
      nextRequestId: "4",
    });
    expect(JSON.stringify(controls)).not.toContain("private-");
    if (controls.type !== "controls") throw new Error("result");
    expect(
      BotResponsibilityControlSchema.safeParse({
        ...controls.controls[0],
        objective: "private",
      }).success,
    ).toBe(false);
    await expect(f.service.execute(f.owner, { action: "snapshot", target })).rejects.toThrow(
      "PRIVATE_UNAVAILABLE",
    );
    await expect(
      f.service.execute(f.owner, {
        action: "snapshot",
        target,
        recordId: record.id,
      }),
    ).rejects.toThrow("PRIVATE_UNAVAILABLE");
    expect(
      await f.service.execute(f.owner, {
        action: "snapshot",
        target,
        recordId: second.record.id,
      }),
    ).toMatchObject({ type: "snapshot", records: [second.record] });
  });

  test.each(["pause", "complete"] as const)(
    "%s commits under replaced original authority and recovers only the exact cleanup receipt",
    async (action) => {
      const f = fixture(),
        record = await f.save();
      f.setModel("replacement");
      const request = {
        action,
        requestId: "2",
        id: record.id,
        expectedRevision: 1,
      };
      const digest = requestDigest(request);
      const receipt = await f.service.execute(f.owner, request);
      expect(receipt).toEqual({
        type: "control_receipt",
        requestId: "2",
        digest,
        status: "committed",
        control: {
          id: record.id,
          target,
          revision: 2,
          status: action === "pause" ? "paused" : "complete",
          desiredState: action === "pause" ? "paused" : "complete",
          code: "BOT_RESPONSIBILITY_PRIVATE_UNAVAILABLE",
        },
        nextRequestId: "3",
      });
      expect(BotResponsibilityControlReceiptSchema.safeParse({ ...receipt, record }).success).toBe(
        false,
      );
      f.restart();
      const recover = {
        action: "recover" as const,
        target,
        requestId: "2",
        expectedDigest: digest,
      };
      expect(await f.service.execute(f.owner, recover)).toEqual(receipt);
      expect(await f.service.execute(f.owner, request)).toEqual(receipt);
      expect(f.ports.schedule.pause).toHaveBeenCalledOnce();
      expect(f.schedules.size).toBe(1);
      await expect(
        f.service.execute(f.owner, {
          ...recover,
          expectedDigest: "0".repeat(64),
        }),
      ).rejects.toThrow("CONFLICT");
      await expect(
        f.service.execute(f.owner, {
          ...recover,
          target: { ...target, dotId: "other" },
        }),
      ).rejects.toThrow("CONFLICT");
      await expect(
        f.service.execute(f.owner, {
          action: "recover",
          target,
          requestId: "1",
          expectedDigest: requestDigest(f.create),
        }),
      ).rejects.toThrow("PRIVATE_UNAVAILABLE");
      expect(f.stored()!.records[0].authority.model).toBe("model");
      expect(f.stored()!.receipts[1].controlAction).toBe(action);
    },
  );

  test("an older cleanup receipt returns current control state without claiming historical cleanup", async () => {
    const f = fixture(),
      record = await f.save();
    f.ports.assertSources = async () => {
      throw new Fault("BOT_RESPONSIBILITY_STALE");
    };
    const pause = {
      action: "pause" as const,
      requestId: "2",
      id: record.id,
      expectedRevision: 1,
    };
    await f.service.execute(f.owner, pause);
    await f.service.execute(f.owner, {
      action: "complete",
      requestId: "3",
      id: record.id,
      expectedRevision: 2,
    });
    f.restart();
    expect(
      await f.service.execute(f.owner, {
        action: "recover",
        target,
        requestId: pause.requestId,
        expectedDigest: requestDigest(pause),
      }),
    ).toMatchObject({
      type: "control_receipt",
      requestId: "2",
      digest: requestDigest(pause),
      status: "committed",
      control: {
        id: record.id,
        revision: 3,
        status: "complete",
        desiredState: "complete",
      },
    });
  });

  test("durable cleanup fence recovers a prepared redacted receipt after an uncertain state write", async () => {
    const f = fixture(),
      record = await f.save(),
      save = f.ports.persistence.save;
    f.ports.persistence.save = async () => {
      throw new Error("disk acknowledgement lost");
    };
    const pause = {
      action: "pause" as const,
      requestId: "2",
      id: record.id,
      expectedRevision: 1,
    };
    await expect(f.service.execute(f.owner, pause)).rejects.toThrow("UNKNOWN");
    f.ports.persistence.save = save;
    f.setModel("replacement");
    f.restart();
    const recover = {
      action: "recover" as const,
      target,
      requestId: "2",
      expectedDigest: requestDigest(pause),
    };
    expect(await f.service.execute(f.owner, recover)).toMatchObject({
      type: "control_receipt",
      requestId: "2",
      digest: recover.expectedDigest,
      status: "prepared",
      control: { id: record.id, revision: 2, desiredState: "paused" },
    });
    expect(await f.service.execute(f.owner, pause)).toMatchObject({
      type: "control_receipt",
      status: "committed",
    });
    expect(f.schedules.size).toBe(1);
  });

  test("current admin revocation blocks controls and redacted receipts at final delivery", async () => {
    const f = fixture(),
      record = await f.save(),
      request = { action: "control_snapshot" as const, target };
    const controls = await f.service.execute(f.owner, request);
    f.setModel("replacement");
    const pause = {
      action: "pause" as const,
      requestId: "2",
      id: record.id,
      expectedRevision: 1,
    };
    const receipt = await f.service.execute(f.owner, pause);
    f.revoke();
    await expect(f.service.assertDelivery(f.owner, request, controls)).rejects.toThrow("DENIED");
    await expect(f.service.assertDelivery(f.owner, pause, receipt)).rejects.toThrow("DENIED");
    await expect(f.service.execute(f.owner, request)).rejects.toThrow("DENIED");
  });

  test("current admin revoked during private inspection cannot receive a restricted summary", async () => {
    const f = fixture();
    await f.save();
    const held = gate(),
      started = gate();
    f.ports.assertSources = async () => {
      started.resolve();
      await held.promise;
      throw new Fault("BOT_RESPONSIBILITY_STALE");
    };
    const read = f.service.execute(f.owner, {
      action: "control_snapshot",
      target,
    });
    await started.promise;
    f.revoke();
    held.resolve();
    await expect(read).rejects.toThrow("DENIED");
  });

  test.each([
    new Error("unclassified storage failure"),
    new Error("BOT_RESPONSIBILITY_DENIED"),
    Object.assign(new Error("BOT_CONNECTIONS_EXPIRED"), {
      code: "BOT_CONNECTIONS_EXPIRED",
    }),
    new Fault("BOT_RESPONSIBILITY_UNAVAILABLE"),
    new Fault("BOT_RESPONSIBILITY_CONFLICT"),
  ])("never redacts an unclassified or integrity failure into success: %s", async (error) => {
    const f = fixture(),
      record = await f.save();
    f.ports.assertSources = async () => {
      throw error;
    };
    await expect(
      f.service.execute(f.owner, { action: "control_snapshot", target }),
    ).rejects.toThrow();
    await expect(
      f.service.execute(f.owner, {
        action: "pause",
        requestId: "2",
        id: record.id,
        expectedRevision: 1,
      }),
    ).rejects.toThrow();
    expect(f.stored()!.receipts[1].status).toBe("committed");
  });

  test("controls remain owner-only and reject another host or forged receipt identity", async () => {
    const f = fixture(),
      record = await f.save();
    await expect(f.service.execute(f.self, { action: "control_snapshot", target })).rejects.toThrow(
      "DENIED",
    );
    await expect(
      f.service.execute(f.owner, {
        action: "control_snapshot",
        target: { ...target, serverId: "other" },
      }),
    ).rejects.toThrow("DENIED");
    f.setModel("replacement");
    const pause = {
      action: "pause" as const,
      requestId: "2",
      id: record.id,
      expectedRevision: 1,
    };
    const receipt = await f.service.execute(f.owner, pause);
    if (receipt.type !== "control_receipt") throw new Error("result");
    await expect(
      f.service.assertDelivery(f.owner, pause, {
        ...receipt,
        digest: "0".repeat(64),
      }),
    ).rejects.toThrow("STALE");
    await expect(f.service.assertSelfDelivery(f.self, receipt)).rejects.toThrow("DENIED");
  });
});

describe("current-run outcomes and durable selective updates", () => {
  test.each(["final", "unknown"] as const)(
    "%s report commits, flushes and acknowledges before retiring its captured wake context",
    async (kind) => {
      const f = fixture();
      const { record } = await f.begin();
      const context = await f.service.monitorContext(AGENT);
      if (!context) throw new Error("missing context");
      const outcome = report(kind);
      if (kind === "unknown") outcome.coverage = null;
      const result = await f.service.report(f.self, {
        id: record.id,
        expectedRevision: 1,
        requestId: "2",
        report: outcome,
      });
      expect(result.type).toBe("responsibility");
      expect(f.delivered.size).toBe(1);
      expect(f.stored()!.outbox[0].phase).toBe("delivered");
      expect(f.stored()!.records[0].activeWake?.phase).toBe(
        kind === "final" ? "settled" : "unknown",
      );
      expect(context.assertCurrent).toThrow("STALE");
      await expect(context.authorize()).resolves.toBe(false);
    },
  );

  test.each(["missing", "replaced", "released", "settled"] as const)(
    "retained wake output guard rejects a %s canonical run after observation",
    async (change) => {
      const f = fixture();
      const { lease } = await f.begin();
      const context = await f.service.monitorContext(AGENT);
      if (!context) throw new Error("missing context");
      expect(context.assertCurrent).not.toThrow();
      if (change === "missing") f.setRun(null);
      if (change === "replaced") f.setRun("replacement-run");
      if (change === "released") lease.release();
      if (change === "settled") await lease.settled("succeeded");
      expect(context.assertCurrent).toThrow("STALE");
      await expect(context.authorize()).resolves.toBe(false);
    },
  );

  test("native admission is valid before the exact foreground run is first observed", async () => {
    const f = fixture();
    const { lease, runId } = await f.begin();
    f.setRun(null);
    await expect(lease.assertAdmissionCurrent()).resolves.toBeUndefined();
    expect(lease.assertCanRun).not.toThrow();
    f.setRun(runId);
    const context = await f.service.monitorContext(AGENT);
    if (!context) throw new Error("missing context");
    f.setRun(null);
    expect(lease.assertCanRun).toThrow("STALE");
  });

  test("legitimate source receipt writes preserve the wake while fresh source/report proofs remain required", async () => {
    const f = fixture();
    f.create.sourceCeiling = [reviewedSource()];
    let metadataEpoch = 0,
      sourceGranted = true;
    f.ports.assertSources = async (_access, _record, baseCheck) => {
      baseCheck();
      if (!sourceGranted) throw new Fault("BOT_RESPONSIBILITY_DENIED");
      const observedEpoch = metadataEpoch;
      return () => {
        baseCheck();
        if (!sourceGranted) throw new Fault("BOT_RESPONSIBILITY_DENIED");
        if (observedEpoch !== metadataEpoch) throw new Fault("BOT_RESPONSIBILITY_STALE");
      };
    };
    const { record, lease } = await f.begin();
    const context = await f.service.monitorContext(AGENT);
    if (!context) throw new Error("missing wake");
    metadataEpoch++;
    expect(lease.assertCanRun).toThrow("STALE");
    expect(context.assertCurrent).not.toThrow();
    await expect(context.authorize()).resolves.toBe(true);
    await lease.assertAdmissionCurrent();
    expect(lease.assertCanRun).not.toThrow();

    // The source owner validates the same immutable operation against a fresh
    // epoch, then persists an action/receipt. That write retires its short proof,
    // while the existing canonical wake still owns its lifecycle and report.
    const sourceProof = await f.ports.assertSources(
      f.self,
      f.stored()!.records[0],
      context.assertCurrent,
    );
    if (typeof sourceProof !== "function") throw new Error("missing source proof");
    sourceProof();
    metadataEpoch++;
    expect(sourceProof).toThrow("STALE");
    expect(context.assertCurrent).not.toThrow();
    await expect(context.authorize()).resolves.toBe(true);
    await f.service.report(f.self, {
      id: record.id,
      expectedRevision: 1,
      requestId: "2",
      report: report("meaningful", "Fresh exact read completed"),
    });
    expect(f.delivered.size).toBe(1);

    sourceGranted = false;
    metadataEpoch++;
    await expect(
      f.ports.assertSources(f.self, f.stored()!.records[0], context.assertCurrent),
    ).rejects.toThrow("DENIED");
    await expect(
      f.service.report(f.self, {
        id: record.id,
        expectedRevision: 1,
        requestId: "3",
        report: report("meaningful", "Revoked read must not be reported"),
      }),
    ).rejects.toThrow("DENIED");
    await expect(lease.assertAdmissionCurrent()).rejects.toThrow("DENIED");
    expect(lease.assertCanRun).toThrow("STALE");
    expect(f.delivered.size).toBe(1);
    expect(f.stored()!.records[0].lastReport?.summary).toBe("Fresh exact read completed");
  });

  test("initial native and turn dispatch still deny a revoked short-lived source proof", async () => {
    const f = fixture();
    let sourceGranted = true;
    f.ports.assertSources = async (_access, _record, baseCheck) => {
      baseCheck();
      return () => {
        baseCheck();
        if (!sourceGranted) throw new Fault("BOT_RESPONSIBILITY_DENIED");
      };
    };
    const { lease } = await f.begin();
    sourceGranted = false;
    expect(lease.assertCanRun).toThrow("DENIED");
    expect(() =>
      lease.initializationAdmission.assertCurrent(
        {} as Parameters<typeof lease.initializationAdmission.assertCurrent>[0],
      ),
    ).toThrow("DENIED");
    expect(f.delivered.size).toBe(0);
  });

  test("source guards retain an immutable base fence without recursive composition", async () => {
    const f = fixture();
    const sourceGuard = vi.fn();
    f.ports.assertSources = async (_access, _record, baseCheck) => {
      baseCheck();
      return () => {
        baseCheck();
        sourceGuard();
      };
    };
    const { record, lease } = await f.begin();
    await lease.assertAdmissionCurrent();
    await f.service.report(f.self, {
      id: record.id,
      expectedRevision: 1,
      requestId: "2",
      report: report("meaningful"),
    });
    expect(sourceGuard).toHaveBeenCalled();
    expect(f.delivered.size).toBe(1);
    f.revokeOriginal();
    expect(lease.assertCanRun).toThrow("DENIED");
  });
  test.each(["original", "source", "unexpected"] as const)(
    "%s fence changing after the async delivery check denies the synchronous append",
    async (change) => {
      const f = fixture();
      let sourceCurrent = true;
      const unexpected = new Error("unexpected source fence failure");
      f.ports.assertSources = async (_access, _record, baseCheck) => {
        baseCheck();
        return () => {
          baseCheck();
          if (!sourceCurrent) {
            if (change === "unexpected") throw unexpected;
            throw new Fault("BOT_RESPONSIBILITY_STALE");
          }
        };
      };
      const { record } = await f.begin(),
        started = gate(),
        held = gate(),
        append = vi.fn();
      f.ports.delivery.deliver = async (_record, _update, checkAsync, check) => {
        await checkAsync();
        started.resolve();
        await held.promise;
        check();
        append();
      };
      const pending = f.service.report(f.self, {
        id: record.id,
        expectedRevision: 1,
        requestId: "2",
        report: report("meaningful"),
      });
      await started.promise;
      // Current reviewing owner and responsibility token remain valid. Only the
      // retained original-principal or source-owned fence changes here.
      if (change === "original") f.revokeOriginal();
      else sourceCurrent = false;
      held.resolve();
      if (change === "unexpected") await expect(pending).rejects.toBe(unexpected);
      else await expect(pending).rejects.toThrow(change === "original" ? "DENIED" : "STALE");
      expect(append).not.toHaveBeenCalled();
      expect(f.delivered.size).toBe(0);
      expect(f.stored()!.outbox[0]).toMatchObject({
        phase: change === "unexpected" ? "pending" : "blocked",
      });
    },
  );
  test("a synchronous commit check fails closed while a new async authority validation is pending", async () => {
    const f = fixture(),
      { record } = await f.begin();
    f.ports.delivery.deliver = async (_record, _update, checkAsync, check) => {
      const refreshing = checkAsync();
      expect(check).toThrow("STALE");
      await refreshing;
      expect(check).not.toThrow();
    };
    await f.service.report(f.self, {
      id: record.id,
      expectedRevision: 1,
      requestId: "2",
      report: report(),
    });
    expect(f.stored()!.outbox[0].phase).toBe("delivered");
  });
  test("edit retains its newly reviewed source guard through the atomic state write", async () => {
    const f = fixture(),
      record = await f.save(),
      started = gate(),
      held = gate(),
      save = f.ports.persistence.save;
    let sourceCurrent = true;
    f.ports.assertSources = async (_access, _record, baseCheck) => {
      baseCheck();
      return () => {
        baseCheck();
        if (!sourceCurrent) throw new Fault("BOT_RESPONSIBILITY_STALE");
      };
    };
    f.ports.persistence.save = async (...args) => {
      started.resolve();
      await held.promise;
      await save(...args);
    };
    const editing = f.service.execute(f.owner, {
      action: "edit",
      requestId: "2",
      id: record.id,
      expectedRevision: 1,
      expectedProvider: f.create.expectedProvider,
      expectedModel: f.create.expectedModel,
      name: f.create.name,
      objective: f.create.objective,
      updateCriteria: f.create.updateCriteria,
      sourceCeiling: f.create.sourceCeiling,
      budget: f.create.budget,
      nextWakeAt: f.create.nextWakeAt,
    });
    await started.promise;
    sourceCurrent = false;
    held.resolve();
    await expect(editing).rejects.toThrow("STALE");
    expect(f.stored()!.records[0].revision).toBe(1);
    expect(f.schedules.size).toBe(1);
  });
  test("prepared edit replay revalidates staged sources before reconciling its reservation", async () => {
    const f = fixture(),
      record = await f.save(),
      reserve = f.ports.schedule.reserve;
    let sourceCurrent = true;
    f.ports.assertSources = async (_access, _record, baseCheck) => {
      baseCheck();
      return () => {
        baseCheck();
        if (!sourceCurrent) throw new Fault("BOT_RESPONSIBILITY_STALE");
      };
    };
    const request = {
      action: "edit" as const,
      requestId: "2",
      id: record.id,
      expectedRevision: 1,
      expectedProvider: f.create.expectedProvider,
      expectedModel: f.create.expectedModel,
      name: f.create.name,
      objective: f.create.objective,
      updateCriteria: f.create.updateCriteria,
      sourceCeiling: f.create.sourceCeiling,
      budget: f.create.budget,
      nextWakeAt: f.create.nextWakeAt,
    };
    f.ports.schedule.reserve = async (...args) => {
      await reserve(...args);
      throw new Error("reservation acknowledgement lost");
    };
    await expect(f.service.execute(f.owner, request)).rejects.toThrow("UNKNOWN");
    expect(f.stored()!.receipts[1].status).toBe("prepared");
    expect(reserve).toHaveBeenCalledTimes(2);
    f.ports.schedule.reserve = reserve;
    sourceCurrent = false;
    f.restart();
    await expect(f.service.execute(f.owner, request)).rejects.toThrow("STALE");
    expect(reserve).toHaveBeenCalledTimes(2);
    expect(f.stored()!.receipts[1].status).toBe("prepared");
  });
  test("concurrent whole-owner flushes deliver two committed updates once in order", async () => {
    const f = fixture(),
      { record } = await f.begin();
    const firstStarted = gate(),
      held = gate(),
      secondCommitted = gate();
    const deliver = f.ports.delivery.deliver,
      save = f.ports.persistence.save;
    const observed: string[] = [];
    f.ports.delivery.deliver = async (...args) => {
      if (args[1].report.summary === "First") {
        firstStarted.resolve();
        await held.promise;
      }
      observed.push(args[1].report.summary);
      await deliver(...args);
    };
    f.ports.persistence.save = async (...args) => {
      await save(...args);
      if (args[1].outbox.length === 2) secondCommitted.resolve();
    };
    const first = f.service.report(f.self, {
      id: record.id,
      expectedRevision: 1,
      requestId: "2",
      report: report("meaningful", "First"),
    });
    await firstStarted.promise;
    const second = f.service.report(f.self, {
      id: record.id,
      expectedRevision: 1,
      requestId: "3",
      report: report("meaningful", "Second"),
    });
    await secondCommitted.promise;
    const concurrent = f.service.flushOutbox("owner");
    held.resolve();
    await Promise.all([first, second, concurrent]);
    expect(observed).toEqual(["First", "Second"]);
    expect(f.stored()!.outbox.every((row) => row.phase === "delivered")).toBe(true);
  });
  test("paused stale first outbox entry cannot starve a later current responsibility", async () => {
    const f = fixture(),
      first = await f.begin();
    const deliver = f.ports.delivery.deliver;
    f.ports.delivery.deliver = async () => {
      throw new Error("history unavailable");
    };
    await expect(
      f.service.report(f.self, {
        id: first.record.id,
        expectedRevision: 1,
        requestId: "2",
        report: report("meaningful", "Old source result"),
      }),
    ).rejects.toThrow("history unavailable");
    await f.service.execute(f.owner, {
      action: "pause",
      id: first.record.id,
      expectedRevision: 1,
      requestId: "3",
    });
    first.lease.release();
    f.setRun(null);
    const saved = await f.service.execute(f.owner, {
      ...f.create,
      requestId: "4",
      name: "Independent responsibility",
    });
    if (saved.type !== "responsibility") throw new Error("result");
    const runId = randomUUID();
    f.schedules.get(saved.record.scheduleId!)!.runs.push({ id: runId, status: "running" });
    await f.service.beginWake("owner", saved.record.scheduleId!, runId);
    f.setRun(runId);
    f.ports.delivery.deliver = deliver;
    await f.service.report(f.self, {
      id: saved.record.id,
      expectedRevision: 1,
      requestId: "5",
      report: report("meaningful", "Current source result"),
    });
    expect(f.stored()!.outbox.map((row) => row.phase)).toEqual(["blocked", "delivered"]);
    expect(f.stored()!.outbox[0].blockedCode).toBe("BOT_RESPONSIBILITY_STALE");
    expect(f.delivered.size).toBe(1);
  });
  test("model coverage flag cannot bypass host-observed incomplete source receipt", async () => {
    const f = fixture(),
      { record } = await f.begin();
    f.ports.assertReport = async () => {
      throw new Fault("BOT_RESPONSIBILITY_INVALID");
    };
    await expect(
      f.service.report(f.self, {
        id: record.id,
        expectedRevision: 1,
        requestId: "2",
        report: report("final", "Invented complete coverage"),
      }),
    ).rejects.toThrow("INVALID");
    expect(f.stored()!.records[0].lastSuccessfulCoverage).toBeNull();
    expect(f.stored()!.outbox).toHaveLength(0);
  });
  test.each(["unavailable", "unknown"] as const)(
    "%s cannot advance complete coverage",
    async (kind) => {
      const f = fixture(),
        { record } = await f.begin();
      await expect(
        f.service.report(f.self, {
          id: record.id,
          expectedRevision: 1,
          requestId: "2",
          report: report(kind),
        }),
      ).rejects.toThrow("INVALID");
      expect(f.stored()!.records[0].lastSuccessfulCoverage).toBeNull();
    },
  );
  test("quiet history, deduped meaningful results, changed result and required input each retain truthful attention", async () => {
    const f = fixture(),
      { record } = await f.begin();
    for (const [index, value] of [
      report(),
      report("meaningful", "Found change"),
      report("meaningful", "Found change"),
      report("meaningful", "New change"),
      report("needs_input", "Approve source"),
    ].entries()) {
      await f.service.report(f.self, {
        id: record.id,
        expectedRevision: 1,
        requestId: String(index + 2),
        report: value,
      });
    }
    expect([...f.delivered.values()].map((row) => row.attention)).toEqual([
      false,
      true,
      false,
      true,
      true,
    ]);
    expect(f.stored()!.records[0]).toMatchObject({
      status: "blocked",
      lastSuccessfulCoverage: { cursor: "cursor" },
    });
  });
  test("final requires evidence, is replayable after lost acknowledgement and delivers once", async () => {
    const f = fixture(),
      { record } = await f.begin();
    await expect(
      f.service.report(f.self, {
        id: record.id,
        expectedRevision: 1,
        requestId: "2",
        report: { ...report("final"), coverage: null },
      }),
    ).rejects.toThrow("INVALID");
    const request = {
      id: record.id,
      expectedRevision: 1,
      requestId: "2",
      report: report("final", "Done"),
    };
    await f.service.report(f.self, request);
    await f.service.report(f.self, request);
    expect(f.delivered.size).toBe(1);
    expect(f.stored()!.records[0].status).toBe("complete");
    await expect(
      f.service.report(f.self, {
        ...request,
        report: report("final", "Changed"),
      }),
    ).rejects.toThrow("CONFLICT");
  });
  test("unknown delivery acknowledgement retries same update id; restart never replays inference", async () => {
    const f = fixture(),
      { record, runId } = await f.begin(),
      deliver = f.ports.delivery.deliver;
    f.ports.delivery.deliver = async (...args) => {
      await deliver(...args);
      throw new Error("lost append ack");
    };
    await expect(
      f.service.report(f.self, {
        id: record.id,
        expectedRevision: 1,
        requestId: "2",
        report: report("meaningful"),
      }),
    ).rejects.toThrow("lost append ack");
    const original = f.stored()!.outbox[0];
    expect(f.delivered.get(original.id)).toEqual({
      attention: true,
      digest: original.digest,
    });
    f.ports.delivery.deliver = deliver;
    f.restart();
    await f.service.flushOutbox("owner");
    const warningId = `song-responsibility-recovery-${record.activeWake!.id}`;
    const updates = f.stored()!.outbox;
    expect(updates).toEqual([
      { ...original, phase: "delivered" },
      expect.objectContaining({
        id: warningId,
        recordId: record.id,
        revision: 1,
        runId,
        report: expect.objectContaining({ kind: "unknown", coverage: null }),
        attention: true,
        phase: "delivered",
      }),
    ]);
    // The lost acknowledgement retries one committed identity; the recovery warning
    // is a separate required update, with its own stable identity and digest.
    expect([...f.delivered.keys()]).toEqual([original.id, warningId]);
    const attempts = vi.mocked(deliver).mock.calls.map(([, update]) => ({
      id: update.id,
      digest: update.digest,
    }));
    expect(attempts).toEqual([
      { id: original.id, digest: original.digest },
      { id: original.id, digest: original.digest },
      { id: warningId, digest: updates[1].digest },
    ]);
    f.restart();
    await f.service.flushOutbox("owner");
    expect(vi.mocked(deliver).mock.calls).toHaveLength(3);
    expect([...f.delivered.keys()]).toEqual([original.id, warningId]);
    expect(f.schedules.size).toBe(1);
    expect(f.schedules.get(record.scheduleId!)!.runs).toEqual([{ id: runId, status: "running" }]);
  });
  test("revocation during outgoing append prevents stale data commit", async () => {
    const f = fixture(),
      { record } = await f.begin(),
      started = gate(),
      held = gate();
    f.ports.delivery.deliver = async (_record, _update, asyncCheck, check) => {
      started.resolve();
      await held.promise;
      await asyncCheck();
      check();
    };
    const result = f.service.report(f.self, {
      id: record.id,
      expectedRevision: 1,
      requestId: "2",
      report: report("meaningful"),
    });
    await started.promise;
    f.revoke();
    held.resolve();
    await expect(result).rejects.toThrow("DENIED");
    expect(f.delivered.size).toBe(0);
    expect(f.stored()!.outbox[0].phase).toBe("pending");
  });
  test("foreign/stale current run and changed report digest deny without attention", async () => {
    const f = fixture(),
      { record, runId } = await f.begin();
    f.setRun("other-run");
    await expect(
      f.service.report(f.self, {
        id: record.id,
        expectedRevision: 1,
        requestId: "2",
        report: report(),
      }),
    ).rejects.toThrow("STALE");
    f.setRun(runId);
    await f.service.report(f.self, {
      id: record.id,
      expectedRevision: 1,
      requestId: "2",
      report: report(),
    });
    await expect(
      f.service.report(f.self, {
        id: record.id,
        expectedRevision: 1,
        requestId: "2",
        report: report("meaningful"),
      }),
    ).rejects.toThrow("CONFLICT");
    expect(f.delivered.size).toBe(1);
  });
  test("bounded receipt/outbox retention survives over 256 reports; old request sequences never replay", async () => {
    const f = fixture(),
      { record } = await f.begin();
    for (let i = 2; i <= 270; i++)
      await f.service.report(f.self, {
        id: record.id,
        expectedRevision: 1,
        requestId: String(i),
        report: report(),
      });
    expect(f.stored()!.receipts).toHaveLength(256);
    expect(f.stored()!.outbox).toHaveLength(256);
    await expect(
      f.service.report(f.self, {
        id: record.id,
        expectedRevision: 1,
        requestId: "2",
        report: report(),
      }),
    ).rejects.toThrow("RETIRED");
  });
  test("next wake remains same context until reported settlement then uses canonical reservation", async () => {
    const f = fixture(),
      { record, lease } = await f.begin();
    await f.service.requestNextWake(f.self, {
      id: record.id,
      expectedRevision: 1,
      requestId: "2",
      nextWakeAt: "2026-10-20T02:00:00Z",
    });
    expect(f.schedules.size).toBe(1);
    expect(await f.service.monitorContext(AGENT)).toMatchObject({
      revision: 1,
    });
    await f.service.report(f.self, {
      id: record.id,
      expectedRevision: 1,
      requestId: "3",
      report: report(),
    });
    await lease.settled("succeeded");
    lease.release();
    expect(f.schedules.size).toBe(2);
    expect(f.stored()!.records[0]).toMatchObject({
      revision: 2,
      status: "waiting",
      activeWake: { phase: "scheduled" },
    });
  });
});
