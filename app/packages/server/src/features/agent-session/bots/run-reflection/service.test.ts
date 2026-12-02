import { describe, expect, it, vi } from "vitest";
import {
  createRunReflectionService,
  resolveConfig,
  buildReflectionPrompt,
  type RunCompletedEvent,
  type RunEvidenceView,
  type RunReflectionConfig,
  type RunReflectionPorts,
} from "./index.js";

const HOUR = 3_600_000;
const event = (over: Partial<RunCompletedEvent> = {}): RunCompletedEvent => ({
  agentId: "bot1",
  runId: "run1",
  initiator: "person",
  outcome: "settled",
  toolCalls: 12,
  distinctTools: 3,
  ...over,
});
const evidence = (over: Partial<RunEvidenceView> = {}): RunEvidenceView => ({
  agentId: "bot1",
  runId: "run1",
  outcome: "settled",
  toolCalls: 12,
  distinctTools: 3,
  durationMs: 600_000,
  toolSummary: "search x8, browser x4",
  ...over,
});

function setup(
  config: Partial<RunReflectionConfig> = { enabled: true },
  over: Partial<RunReflectionPorts> = {},
) {
  let now = 1_000_000_000;
  let counter = 0;
  const deliver = vi.fn(async () => ({ runId: `refl${++counter}` }));
  const ports: RunReflectionPorts = {
    readConfig: async () => config,
    assertRuntimeRunning: async () => {},
    isChordsBot: async () => true,
    authorize: async () => true,
    canAdmitTurn: async () => true,
    readEvidence: async (agentId, runId) => evidence({ agentId, runId }),
    deliverReflection: deliver,
    now: () => now,
    ...over,
  };
  return {
    service: createRunReflectionService(ports),
    deliver,
    advance: (ms: number) => (now += ms),
  };
}

describe("run reflection", () => {
  it("reflects an eligible settled run and cites real evidence", async () => {
    const { service, deliver } = setup();
    const result = await service.onRunCompleted(event());
    expect(result).toEqual({ type: "reflected", reflectionRunId: "refl1" });
    const prompt = (deliver.mock.calls[0] as unknown as [{ prompt: string }])[0].prompt;
    expect(prompt).toContain("Run id: run1");
    expect(prompt).toContain("Tool calls: 12");
    expect(prompt).toContain("search x8, browser x4");
    expect(prompt).toContain("propose_bot_learning");
  });

  it("does nothing when the flag is off (default)", async () => {
    const { service, deliver } = setup({});
    expect(await service.onRunCompleted(event())).toEqual({ type: "skipped", reason: "flag_off" });
    expect(deliver).not.toHaveBeenCalled();
    expect(resolveConfig({}).enabled).toBe(false);
  });

  it.each(["failed", "canceled", "denied", "unknown"] as const)(
    "skips a %s run",
    async (outcome) => {
      const { service, deliver } = setup();
      expect(await service.onRunCompleted(event({ outcome }))).toEqual({
        type: "skipped",
        reason: "outcome_not_settled",
      });
      expect(deliver).not.toHaveBeenCalled();
    },
  );

  it("skips when evidence disagrees the run settled", async () => {
    const { service } = setup(
      { enabled: true },
      {
        readEvidence: async () => evidence({ outcome: "failed" }),
      },
    );
    expect(await service.onRunCompleted(event())).toMatchObject({ reason: "outcome_not_settled" });
  });

  it("skips below threshold and never fabricates missing metrics", async () => {
    const low = setup();
    // The evidence reader is authoritative: it reports 12 calls, so lower the bar's input instead.
    const few = setup(
      { enabled: true },
      {
        readEvidence: async () => evidence({ toolCalls: 2 }),
      },
    );
    expect(await few.service.onRunCompleted(event({ toolCalls: 2 }))).toMatchObject({
      reason: "below_threshold",
    });
    expect((await low.service.onRunCompleted(event())).type).toBe("reflected");
    const unknown = setup(
      { enabled: true },
      {
        readEvidence: async () => evidence({ toolCalls: null }),
      },
    );
    expect(await unknown.service.onRunCompleted(event({ toolCalls: undefined }))).toEqual({
      type: "skipped",
      reason: "metrics_unknown",
    });
    const noBreadth = setup(
      { enabled: true },
      {
        readEvidence: async () => evidence({ distinctTools: null, durationMs: null }),
      },
    );
    expect(
      await noBreadth.service.onRunCompleted(event({ distinctTools: undefined })),
    ).toMatchObject({ reason: "below_threshold" });
  });

  it("prompts show unknown for absent metrics", () => {
    const text = buildReflectionPrompt(
      event(),
      { toolCalls: 9, distinctTools: null, durationMs: null, toolSummary: null },
      2000,
    );
    expect(text).toContain("Distinct tools: unknown");
    expect(text).toContain("Duration: unknown");
    expect(text).toContain("Tool summary: unknown");
  });

  it("dedupes the same run", async () => {
    const { service, deliver, advance } = setup();
    await service.onRunCompleted(event());
    advance(HOUR * 7);
    expect(await service.onRunCompleted(event())).toEqual({ type: "skipped", reason: "duplicate" });
    expect(deliver).toHaveBeenCalledTimes(1);
  });

  it("dedupes concurrent completions of one run", async () => {
    const { service, deliver } = setup();
    const [a, b] = await Promise.all([
      service.onRunCompleted(event()),
      service.onRunCompleted(event()),
    ]);
    expect([a.type, b.type].sort()).toEqual(["reflected", "skipped"]);
    expect(deliver).toHaveBeenCalledTimes(1);
  });

  it("rate limits per bot per day and enforces the gap floor", async () => {
    const { service, advance } = setup({ enabled: true, maxPerBotPerDay: 2, maxPerDayTotal: 50 });
    expect((await service.onRunCompleted(event({ runId: "a" }))).type).toBe("reflected");
    advance(60_000);
    expect(await service.onRunCompleted(event({ runId: "b" }))).toMatchObject({
      reason: "gap_not_elapsed",
    });
    advance(7 * HOUR);
    expect((await service.onRunCompleted(event({ runId: "c" }))).type).toBe("reflected");
    advance(7 * HOUR);
    expect(await service.onRunCompleted(event({ runId: "d" }))).toMatchObject({
      reason: "rate_limited_bot",
    });
    advance(24 * HOUR);
    expect((await service.onRunCompleted(event({ runId: "e" }))).type).toBe("reflected");
  });

  it("rate limits in total and floors the gap at 15 minutes", async () => {
    expect(resolveConfig({ minGapBetweenBotMs: 1000 }).minGapBetweenBotMs).toBe(15 * 60_000);
    const { service } = setup({ enabled: true, maxPerDayTotal: 1 });
    await service.onRunCompleted(event({ runId: "a" }));
    expect(await service.onRunCompleted(event({ agentId: "bot2", runId: "b" }))).toMatchObject({
      reason: "rate_limited_total",
    });
  });

  it("does nothing while the runtime is paused", async () => {
    const { service, deliver } = setup(
      { enabled: true },
      {
        assertRuntimeRunning: async () => {
          throw new Error("SONG_RUNTIME_PAUSED");
        },
      },
    );
    expect(await service.onRunCompleted(event())).toEqual({ type: "skipped", reason: "paused" });
    expect(deliver).not.toHaveBeenCalled();
  });

  it("re-checks pause, flag and authority after awaits", async () => {
    let paused = false;
    const pausing = setup(
      { enabled: true },
      {
        canAdmitTurn: async () => {
          paused = true;
          return true;
        },
        assertRuntimeRunning: async () => {
          if (paused) throw new Error("paused");
        },
      },
    );
    expect(await pausing.service.onRunCompleted(event())).toMatchObject({ reason: "paused" });
    expect(pausing.deliver).not.toHaveBeenCalled();

    let revoked = false;
    const revoking = setup(
      { enabled: true },
      {
        canAdmitTurn: async () => {
          revoked = true;
          return true;
        },
        authorize: async () => !revoked,
      },
    );
    expect(await revoking.service.onRunCompleted(event())).toMatchObject({
      reason: "not_authorized",
    });

    let on = true;
    const switching = setup(
      { enabled: true },
      {
        readConfig: async () => ({ enabled: on }),
        canAdmitTurn: async () => {
          on = false;
          return true;
        },
      },
    );
    expect(await switching.service.onRunCompleted(event())).toMatchObject({ reason: "flag_off" });
  });

  it("prevents loops: reflection-initiated and reflection runs never reflect", async () => {
    const { service, deliver } = setup();
    expect(await service.onRunCompleted(event({ initiator: "reflection" }))).toMatchObject({
      reason: "initiator_reflection",
    });
    const first = await service.onRunCompleted(event());
    expect(first).toEqual({ type: "reflected", reflectionRunId: "refl1" });
    // Even if the host mislabels the initiator, the delivered run id is remembered.
    expect(
      await service.onRunCompleted(event({ runId: "refl1", initiator: "person" })),
    ).toMatchObject({ reason: "run_is_reflection" });
    expect(deliver).toHaveBeenCalledTimes(1);
  });

  it("rejects non-Chords agents, unauthorized callers and missing or foreign evidence", async () => {
    expect(
      await setup({ enabled: true }, { isChordsBot: async () => false }).service.onRunCompleted(
        event(),
      ),
    ).toMatchObject({ reason: "not_chords_bot" });
    expect(
      await setup({ enabled: true }, { authorize: async () => false }).service.onRunCompleted(
        event(),
      ),
    ).toMatchObject({ reason: "not_authorized" });
    expect(
      await setup({ enabled: true }, { readEvidence: async () => null }).service.onRunCompleted(
        event(),
      ),
    ).toMatchObject({ reason: "evidence_unavailable" });
    // A bot cannot reflect on another bot's run.
    const foreign = setup(
      { enabled: true },
      {
        readEvidence: async () => evidence({ agentId: "bot2" }),
      },
    );
    expect(await foreign.service.onRunCompleted(event())).toMatchObject({
      reason: "evidence_mismatch",
    });
    expect(foreign.deliver).not.toHaveBeenCalled();
  });

  it("respects turn admission and reports delivery failure without throwing", async () => {
    expect(
      await setup({ enabled: true }, { canAdmitTurn: async () => false }).service.onRunCompleted(
        event(),
      ),
    ).toMatchObject({ reason: "turn_not_admitted" });
    const failing = setup(
      { enabled: true },
      {
        deliverReflection: async () => {
          throw new Error("boom");
        },
      },
    );
    expect(await failing.service.onRunCompleted(event())).toMatchObject({
      reason: "delivery_failed",
    });
  });

  it("cannot approve its own proposal: no approval surface exists", async () => {
    const { service } = setup();
    expect(Object.keys(service).sort()).toEqual(["dispose", "onRunCompleted"]);
    const prompt = buildReflectionPrompt(
      event(),
      { toolCalls: 9, distinctTools: 2, durationMs: 1, toolSummary: "x" },
      2000,
    );
    expect(prompt).toContain("you cannot approve, publish or install it");
  });

  it("bounds the prompt and does nothing after dispose", async () => {
    const long = buildReflectionPrompt(
      event(),
      { toolCalls: 9, distinctTools: 2, durationMs: 1, toolSummary: "x".repeat(5000) },
      300,
    );
    expect(long.length).toBeLessThanOrEqual(300);
    const { service, deliver } = setup();
    service.dispose();
    expect(await service.onRunCompleted(event())).toMatchObject({ reason: "stale" });
    expect(deliver).not.toHaveBeenCalled();
  });
});

describe("run reflection concurrency", () => {
  it("concurrent completions from different bots cannot overshoot the daily total", async () => {
    const { service, deliver } = setup(
      { enabled: true, maxPerDayTotal: 1, maxPerBotPerDay: 5 },
      {
        // Let both runs pass the first limit check before either records.
        canAdmitTurn: async () => {
          await new Promise((resolve) => setTimeout(resolve, 5));
          return true;
        },
      },
    );
    const results = await Promise.all([
      service.onRunCompleted(event({ agentId: "bot1", runId: "runA" })),
      service.onRunCompleted(event({ agentId: "bot2", runId: "runB" })),
    ]);
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(results.filter((result) => result.type === "reflected")).toHaveLength(1);
    expect(results.find((result) => result.type === "skipped")).toEqual({
      type: "skipped",
      reason: "rate_limited_total",
    });
  });
});
