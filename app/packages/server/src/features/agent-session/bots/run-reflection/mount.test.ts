import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SCHEDULE_GUARD_CONFIG } from "../schedule-guard/index.js";
import {
  REFLECTION_FLOOR_GAP_MS,
  createFileReflectionLedger,
  createMemoryLedger,
  createRunReflectionMount,
  type ReflectionAuditStart,
  type ReflectionLedger,
  type ReflectionMountPorts,
  type ReflectionTimelineRow,
  type ReflectionTurnSignal,
  type RunReflectionConfig,
} from "./index.js";

const BOT = "bot-1";
const T0 = 1_800_000_000_000;

function toolRows(runId: string, calls: Array<[string, string]>): ReflectionTimelineRow[] {
  const rows: ReflectionTimelineRow[] = [
    { turnId: runId, timestamp: new Date(T0).toISOString(), item: { type: "user_message" } },
  ];
  for (const [callId, name] of calls) {
    // A running row and a completed row share one callId and must count once.
    rows.push({
      turnId: runId,
      timestamp: new Date(T0).toISOString(),
      item: { type: "tool_call", callId, name },
    });
    rows.push({
      turnId: runId,
      timestamp: new Date(T0).toISOString(),
      item: { type: "tool_call", callId, name },
    });
  }
  return rows;
}

const EIGHT_CALLS: Array<[string, string]> = [
  ["c1", "search"],
  ["c2", "search"],
  ["c3", "search"],
  ["c4", "browser"],
  ["c5", "browser"],
  ["c6", "read"],
  ["c7", "read"],
  ["c8", "write"],
];

interface Setup {
  mount: ReturnType<typeof createRunReflectionMount>;
  ports: ReflectionMountPorts;
  state: {
    settings: Partial<RunReflectionConfig> | undefined;
    paused: boolean;
    authorized: boolean;
    admit: boolean;
    now: number;
    rows: ReflectionTimelineRow[];
    initiator: ReflectionAuditStart | null;
    sendFails: boolean;
    startsTurn: boolean;
  };
  sent: Array<{ agentId: string; prompt: string; clientMessageId: string }>;
  audit: { startRun: ReturnType<typeof vi.fn>; failRun: ReturnType<typeof vi.fn> };
  diagnostics: string[];
  listener: () => (signal: ReflectionTurnSignal) => void;
  unsubscribe: ReturnType<typeof vi.fn>;
}

function setup(
  options: { ledger?: ReflectionLedger; settings?: Partial<RunReflectionConfig> | undefined } = {},
): Setup {
  const state: Setup["state"] = {
    settings: "settings" in options ? options.settings : { enabled: true },
    paused: false,
    authorized: true,
    admit: true,
    now: T0 + 600_000,
    rows: toolRows("run-1", EIGHT_CALLS),
    initiator: { kind: "person", sourceId: "owner", at: T0 - 1000 },
    sendFails: false,
    startsTurn: true,
  };
  const sent: Setup["sent"] = [];
  const diagnostics: string[] = [];
  let listener: (signal: ReflectionTurnSignal) => void = () => undefined;
  const unsubscribe = vi.fn();
  let mountRef: { handle(signal: ReflectionTurnSignal): Promise<unknown> } | undefined;
  let auditCounter = 0;
  const audit = {
    startRun: vi.fn(async () => `audit-${++auditCounter}`),
    failRun: vi.fn(async () => undefined),
  };
  const ports: ReflectionMountPorts = {
    readSettings: () => state.settings,
    subscribeTurns: (next) => {
      listener = next;
      return unsubscribe;
    },
    assertRuntimeRunning: async () => {
      if (state.paused) throw new Error("SONG_RUNTIME_PAUSED");
    },
    isChordsBot: async () => true,
    authorize: async () => state.authorized,
    canAdmitTurn: async () => state.admit,
    readTimeline: async () => state.rows,
    latestInitiator: async () => state.initiator,
    audit,
    sendReflectionTurn: async (input) => {
      if (state.sendFails) throw new Error("send failed");
      sent.push(input);
      // The host's turn_started event for the new reflection turn.
      if (state.startsTurn)
        void mountRef?.handle({
          kind: "started",
          agentId: input.agentId,
          runId: "refl-run-1",
          atMs: state.now,
        });
    },
    ledger: options.ledger ?? createMemoryLedger(),
    now: () => state.now,
    diagnostic: (code) => diagnostics.push(code),
  };
  const mount = createRunReflectionMount(ports, { startConfirmMs: 30 });
  mountRef = mount;
  return { mount, ports, state, sent, audit, diagnostics, listener: () => listener, unsubscribe };
}

const started = (runId = "run-1", atMs = T0): ReflectionTurnSignal => ({
  kind: "started",
  agentId: BOT,
  runId,
  atMs,
});
const finished = (
  kind: "completed" | "failed" | "canceled" = "completed",
  runId = "run-1",
  atMs = T0 + 400_000,
): ReflectionTurnSignal => ({ kind, agentId: BOT, runId, atMs });

async function settle(s: Setup, kind: "completed" | "failed" | "canceled" = "completed") {
  await s.mount.handle(started());
  return s.mount.handle(finished(kind));
}

const dirs: string[] = [];
afterEach(async () => {
  while (dirs.length) await rm(dirs.pop()!, { recursive: true, force: true });
});

describe("run reflection mount", () => {
  it("reflects an eligible settled run once, from real timeline counts", async () => {
    const s = setup();
    const result = await settle(s);
    expect(result).toEqual({ type: "reflected", reflectionRunId: "audit-1" });
    expect(s.sent).toHaveLength(1);
    const prompt = s.sent[0].prompt;
    // 8 distinct calls (running+completed rows counted once), 4 distinct tools, 400 s.
    expect(prompt).toContain("Tool calls: 8");
    expect(prompt).toContain("Distinct tools: 4");
    expect(prompt).toContain("Duration: 400s");
    expect(prompt).toContain("search x3");
    expect(s.sent[0].clientMessageId).toBe("reflection:run-1");
    // The run audit start row precedes the turn and carries the reflection provenance.
    expect(s.audit.startRun).toHaveBeenCalledWith({
      botId: BOT,
      initiator: { kind: "agent", sourceId: "reflection:run-1" },
      action: "reflection.deliver",
    });
    // The same settlement delivered again never reflects twice.
    expect(await s.mount.handle(finished())).toMatchObject({
      type: "skipped",
      reason: "duplicate",
    });
    expect(s.sent).toHaveLength(1);
  });

  describe("upkeep model", () => {
    it("is in force for the reflection turn and undone when that turn ends", async () => {
      const s = setup();
      const events: string[] = [];
      const restore = vi.fn(async () => {
        events.push("restore");
      });
      s.ports.useUpkeepModel = async () => {
        events.push("apply");
        return restore;
      };
      const send = s.ports.sendReflectionTurn;
      s.ports.sendReflectionTurn = async (input) => {
        events.push("send");
        await send(input);
      };
      await settle(s);
      expect(events).toEqual(["apply", "send"]);
      await s.mount.handle({ kind: "completed", agentId: BOT, runId: "refl-run-1", atMs: T0 });
      expect(events).toEqual(["apply", "send", "restore"]);
      // A later, unrelated turn end does not undo it a second time.
      await s.mount.handle(finished("completed", "run-2"));
      expect(restore).toHaveBeenCalledTimes(1);
    });

    it("is undone when the reflection send fails", async () => {
      const s = setup();
      s.state.sendFails = true;
      const restore = vi.fn(async () => undefined);
      s.ports.useUpkeepModel = async () => restore;
      expect(await settle(s)).toMatchObject({ type: "skipped", reason: "delivery_failed" });
      expect(restore).toHaveBeenCalledTimes(1);
    });

    it("never blocks the reflection when it cannot be applied", async () => {
      const s = setup();
      s.ports.useUpkeepModel = async () => {
        throw new Error("no model");
      };
      expect(await settle(s)).toMatchObject({ type: "reflected" });
      expect(s.sent).toHaveLength(1);
      expect(s.diagnostics).toContain("SONG_RUN_REFLECTION_UPKEEP_UNAVAILABLE");
    });
  });

  it("skips failed and canceled runs", async () => {
    for (const kind of ["failed", "canceled"] as const) {
      const s = setup();
      expect(await settle(s, kind)).toMatchObject({
        type: "skipped",
        reason: "outcome_not_settled",
      });
      expect(s.sent).toHaveLength(0);
      expect(s.audit.startRun).not.toHaveBeenCalled();
    }
  });

  it("skips a run below the tool-call threshold", async () => {
    const s = setup();
    s.state.rows = toolRows("run-1", EIGHT_CALLS.slice(0, 3));
    expect(await settle(s)).toMatchObject({ type: "skipped", reason: "below_threshold" });
    expect(s.sent).toHaveLength(0);
  });

  it("does not count delivered agent notifications as tool calls", async () => {
    const s = setup();
    const notifications: ReflectionTimelineRow[] = [
      "agent_finished",
      "agent_errored",
      "agent_needs_permission",
      "agent_closed",
      "agent_message",
    ].map((name, index) => ({
      turnId: "run-1",
      timestamp: new Date(T0).toISOString(),
      item: { type: "tool_call", callId: `paseo-agent-message:n${index}`, name },
    }));
    s.state.rows = [...toolRows("run-1", EIGHT_CALLS.slice(0, 3)), ...notifications];
    expect(await settle(s)).toMatchObject({ type: "skipped", reason: "below_threshold" });
    expect(s.sent).toHaveLength(0);
  });

  it("treats a run with no recorded timeline rows as unknown, never zero or fabricated", async () => {
    const s = setup();
    s.state.rows = toolRows("some-other-run", EIGHT_CALLS);
    expect(await settle(s)).toMatchObject({ type: "skipped", reason: "metrics_unknown" });
    s.state.rows = [];
    const t = setup();
    t.state.rows = [];
    expect(await settle(t)).toMatchObject({ type: "skipped", reason: "metrics_unknown" });
    expect(t.sent).toHaveLength(0);
  });

  it("does not invent a duration when the start was never observed", async () => {
    // The mount joined mid-run: one tool and rows that all share one timestamp give no real span.
    const quick = setup();
    quick.state.rows = toolRows(
      "run-1",
      EIGHT_CALLS.map(([id]) => [id, "search"] as [string, string]),
    );
    expect(await quick.mount.handle(finished())).toMatchObject({
      type: "skipped",
      reason: "below_threshold",
    });
    // A recorded span from the timeline is a real measure and counts.
    const spanned = setup();
    spanned.state.rows = toolRows(
      "run-1",
      EIGHT_CALLS.map(([id]) => [id, "search"] as [string, string]),
    );
    spanned.state.rows[spanned.state.rows.length - 1].timestamp = new Date(
      T0 + 400_000,
    ).toISOString();
    expect(await spanned.mount.handle(finished())).toMatchObject({ type: "reflected" });
    expect(spanned.sent[0].prompt).toContain("Duration: 400s");
  });

  it("does nothing, and reads nothing, while the owner setting is off", async () => {
    const off = setup({ settings: undefined });
    expect(await settle(off)).toBeNull();
    const explicit = setup({ settings: { enabled: false } });
    expect(await settle(explicit)).toBeNull();
    for (const s of [off, explicit]) {
      expect(s.sent).toHaveLength(0);
      expect(s.audit.startRun).not.toHaveBeenCalled();
    }
  });

  it("does not reflect while the Chords runtime is paused", async () => {
    const s = setup();
    s.state.paused = true;
    expect(await settle(s)).toMatchObject({ type: "skipped", reason: "paused" });
    expect(s.sent).toHaveLength(0);
    expect(s.audit.startRun).not.toHaveBeenCalled();
    // Resume does not replay the skipped settlement.
    s.state.paused = false;
    expect(s.sent).toHaveLength(0);
  });

  it("skips when the owner/grant authority is gone, and when a turn cannot be admitted", async () => {
    const revoked = setup();
    revoked.state.authorized = false;
    expect(await settle(revoked)).toMatchObject({ type: "skipped", reason: "not_authorized" });
    const busy = setup();
    busy.state.admit = false;
    expect(await settle(busy)).toMatchObject({ type: "skipped", reason: "turn_not_admitted" });
    expect(revoked.sent.length + busy.sent.length).toBe(0);
  });

  it("rechecks authority after the awaits and before delivery", async () => {
    const s = setup();
    let calls = 0;
    s.ports.authorize = async () => {
      calls += 1;
      return calls < 2;
    };
    expect(await settle(s)).toMatchObject({ type: "skipped", reason: "not_authorized" });
    expect(s.sent).toHaveLength(0);
  });

  it("never reflects on its own reflection turn (marker, audit and service layers)", async () => {
    const s = setup();
    expect(await settle(s)).toMatchObject({ type: "reflected" });
    // The reflection turn settles with plenty of tool calls and an unrelated audit row.
    s.state.rows = [...s.state.rows, ...toolRows("refl-run-1", EIGHT_CALLS)];
    s.state.now += 700_000;
    const outcome = await s.mount.handle(finished("completed", "refl-run-1", s.state.now));
    expect(outcome).toMatchObject({ type: "skipped", reason: "initiator_reflection" });
    expect(s.sent).toHaveLength(1);
  });

  it("recognises a reflection from the audit row alone", async () => {
    const s = setup();
    s.state.initiator = { kind: "agent", sourceId: "reflection:run-0", at: T0 - 10 };
    expect(await settle(s)).toMatchObject({ type: "skipped", reason: "initiator_reflection" });
    expect(s.sent).toHaveLength(0);
  });

  it("skips a run whose initiator the audit cannot establish", async () => {
    const none = setup();
    none.state.initiator = null;
    expect(await settle(none)).toBeNull();
    const stale = setup();
    stale.state.initiator = { kind: "person", sourceId: "owner", at: T0 - 3_600_000 };
    expect(await settle(stale)).toBeNull();
    const memory = setup();
    memory.state.initiator = { kind: "memory", sourceId: null, at: T0 - 5 };
    expect(await settle(memory)).toBeNull();
    for (const s of [none, stale, memory]) {
      expect(s.sent).toHaveLength(0);
      expect(
        s.diagnostics.some((code) => code.startsWith("SONG_RUN_REFLECTION_SKIP_INITIATOR")),
      ).toBe(true);
    }
  });

  it("accepts scheduled and handoff runs", async () => {
    for (const kind of ["schedule", "handoff"]) {
      const s = setup();
      s.state.initiator = { kind, sourceId: "x", at: T0 - 5 };
      expect(await settle(s)).toMatchObject({ type: "reflected" });
    }
  });

  it("does not replay an uncertain delivery, and records the failure in the audit", async () => {
    const s = setup();
    s.state.sendFails = true;
    expect(await settle(s)).toMatchObject({ type: "skipped", reason: "delivery_failed" });
    expect(s.audit.failRun).toHaveBeenCalledTimes(1);
    s.state.sendFails = false;
    expect(await s.mount.handle(finished())).toMatchObject({
      type: "skipped",
      reason: "duplicate",
    });
    expect(s.sent).toHaveLength(0);
  });

  it("reports delivery failed when the turn never starts, and still does not replay", async () => {
    const s = setup();
    s.state.startsTurn = false;
    expect(await settle(s)).toMatchObject({ type: "skipped", reason: "delivery_failed" });
    expect(s.audit.failRun).toHaveBeenCalledTimes(1);
    expect(await s.mount.handle(finished())).toMatchObject({
      type: "skipped",
      reason: "duplicate",
    });
    expect(s.sent).toHaveLength(1);
  });

  it("does not reflect when the audit start row cannot be written", async () => {
    const s = setup();
    s.audit.startRun.mockRejectedValueOnce(new Error("SONG_RUN_AUDIT_UNAVAILABLE"));
    expect(await settle(s)).toMatchObject({ type: "skipped", reason: "delivery_failed" });
    expect(s.sent).toHaveLength(0);
  });

  it("applies the per-bot day cap and the gap floor across runs", async () => {
    const s = setup({ settings: { enabled: true, maxPerBotPerDay: 1 } });
    expect(await settle(s)).toMatchObject({ type: "reflected" });
    s.state.rows = [...s.state.rows, ...toolRows("run-2", EIGHT_CALLS)];
    await s.mount.handle(started("run-2"));
    expect(await s.mount.handle(finished("completed", "run-2", T0 + 500_000))).toMatchObject({
      type: "skipped",
      reason: "rate_limited_bot",
    });
  });

  it("stops after dispose: unsubscribes and ignores later signals", async () => {
    const s = setup();
    s.mount.dispose();
    s.mount.dispose();
    expect(s.unsubscribe).toHaveBeenCalledTimes(1);
    expect(await settle(s)).toBeNull();
    expect(s.sent).toHaveLength(0);
  });

  it("is driven by the subscribed signal listener", async () => {
    const s = setup();
    s.listener()(started());
    s.listener()(finished());
    await vi.waitFor(() => expect(s.sent).toHaveLength(1));
  });

  it("keeps the dedupe and rate-limit ledger across a restart", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "amble-reflection-mount-"));
    dirs.push(directory);
    const first = setup({
      ledger: createFileReflectionLedger({ directory, now: () => T0 + 600_000 }),
      settings: { enabled: true, maxPerBotPerDay: 1 },
    });
    expect(await settle(first)).toMatchObject({ type: "reflected" });
    first.mount.dispose();

    // A new daemon process: fresh mount, same state directory.
    const second = setup({
      ledger: createFileReflectionLedger({ directory, now: () => T0 + 600_000 }),
      settings: { enabled: true, maxPerBotPerDay: 1 },
    });
    expect(await settle(second)).toMatchObject({ type: "skipped", reason: "duplicate" });
    second.state.rows = [...second.state.rows, ...toolRows("run-2", EIGHT_CALLS)];
    await second.mount.handle(started("run-2"));
    expect(await second.mount.handle(finished("completed", "run-2", T0 + 500_000))).toMatchObject({
      type: "skipped",
      reason: "rate_limited_bot",
    });
    expect(second.sent).toHaveLength(0);
  });
});

describe("reflection and the schedule guard", () => {
  it("never allows a gap below the schedule guard's own cadence floor", () => {
    expect(REFLECTION_FLOOR_GAP_MS).toBe(DEFAULT_SCHEDULE_GUARD_CONFIG.minIntervalMs);
  });
});
