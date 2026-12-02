import { expect, test, vi } from "vitest";
import { assertCadenceAllowed } from "../schedule-guard/cadence-floor.js";
import { createCadenceFloorPorts } from "../schedule-guard/default-ports.js";
import {
  ALWAYS_ON_PROMPT,
  defaultAlwaysOnSchedule,
  describeSetupFailure,
  BotsAgentSetupService,
  BotsAgentSetupInputSchema,
  type BotsAgentSetupPorts,
  type BotsAgentSetupReceipt,
} from "./setup.js";

const input = {
  requestId: "community-researcher-1",
  title: "Community researcher",
  instructions: "Find relevant discussions, draft useful natural replies. Never post them.",
  initialPrompt:
    "Research public discussions about problems Amble solves and return links and draft replies.",
};
function fixture() {
  const saved = new Map<string, BotsAgentSetupReceipt>();
  const persistence = {
    load: vi.fn(async (key: string): Promise<unknown | null> => saved.get(key) ?? null),
    save: vi.fn(async (key: string, value: BotsAgentSetupReceipt) => {
      saved.set(key, structuredClone(value));
    }),
  };
  const events: string[] = [];
  const ports: BotsAgentSetupPorts = {
    authorize: vi.fn(async () => true),
    assertRuntimeReady: vi.fn(async () => {}),
    launch: vi.fn(async (_input, _descriptor, onCreated) => {
      events.push("create");
      await onCreated({ agentId: "child", workspaceId: "workspace" });
      events.push("first-task");
    }),
    enroll: vi.fn(async () => {
      events.push("enroll");
    }),
    publish: vi.fn(async () => {
      events.push("publish");
    }),
    schedule: vi.fn(async () => {
      events.push("schedule");
      return "schedule-1";
    }),
  };
  return {
    saved,
    persistence,
    ports,
    events,
    service: new BotsAgentSetupService(persistence, () => 1234),
  };
}

test("creates the requested assistant, enrolls and publishes before its first task, then schedules that same agent", async () => {
  const f = fixture();
  const schedule = {
    cron: "0 9 * * 1-5",
    timezone: "America/Chicago",
    prompt: "Find new discussions; avoid duplicates.",
    maxRuns: 5,
  };
  const result = await f.service.create(
    "parent",
    {
      ...input,
      provider: "codex/custom-model",
      settings: { modeId: "auto", thinkingOptionId: "high", features: { fast_mode: true } },
      schedule,
    },
    f.ports,
  );
  expect(result).toMatchObject({
    state: "started",
    agentId: "child",
    workspaceId: "workspace",
    scheduleId: "schedule-1",
    recovered: false,
    descriptor: { name: input.title, instructions: input.instructions, createdAt: 1234 },
  });
  expect(f.events).toEqual(["create", "enroll", "publish", "first-task", "schedule"]);
  expect(f.ports.launch).toHaveBeenCalledWith(
    expect.objectContaining({
      provider: "codex/custom-model",
      settings: { modeId: "auto", thinkingOptionId: "high", features: { fast_mode: true } },
      notifyOnFinish: false,
    }),
    result.descriptor,
    expect.any(Function),
  );
  expect(f.ports.enroll).toHaveBeenCalledWith(
    { agentId: "child", workspaceId: "workspace" },
    result.descriptor.dotId,
  );
  expect(f.ports.schedule).toHaveBeenCalledWith(
    "child",
    schedule,
    `Bots: ${result.descriptor.name}`,
  );
});

test("keeps the creator notification off by default and honors an explicit request", () => {
  expect(BotsAgentSetupInputSchema.parse(input).notifyOnFinish).toBe(false);
  expect(BotsAgentSetupInputSchema.parse({ ...input, notifyOnFinish: true }).notifyOnFinish).toBe(
    true,
  );
});

test("retries, concurrent requests and service restart recover one exact agent without replay or schedule reset", async () => {
  const f = fixture();
  const request = { ...input, schedule: { cron: "0 * * * *", prompt: "Check new threads" } };
  const results = await Promise.all([
    f.service.create("parent", request, f.ports),
    f.service.create("parent", request, f.ports),
  ]);
  const restarted = new BotsAgentSetupService(f.persistence);
  const recovered = await restarted.create("parent", request, f.ports);
  expect(results.map((row) => row.recovered)).toEqual([false, true]);
  expect(recovered).toMatchObject({ agentId: "child", scheduleId: "schedule-1", recovered: true });
  expect(f.ports.launch).toHaveBeenCalledTimes(1);
  expect(f.ports.schedule).toHaveBeenCalledTimes(1);
  await expect(
    restarted.create("parent", { ...request, instructions: "Changed intent" }, f.ports),
  ).rejects.toThrow("SONG_AGENT_SETUP_CONFLICT");
});

test.each(["SONG_RUNTIME_PAUSED", "SONG_RUNTIME_UNAVAILABLE"] as const)(
  "a %s runtime fails before any durable claim, hidden workspace or agent exists",
  async (code) => {
    const f = fixture();
    f.ports.assertRuntimeReady = vi.fn(async () => {
      throw new Error(code);
    });
    await expect(f.service.create("parent", input, f.ports)).rejects.toThrow(code);
    expect(f.persistence.save).not.toHaveBeenCalled();
    expect(f.saved.size).toBe(0);
    expect(f.ports.launch).not.toHaveBeenCalled();
    expect(f.events).toEqual([]);
  },
);

test("a durable pre-launch claim survives an unknown creation result without creating again", async () => {
  const f = fixture();
  f.ports.launch = vi.fn(async () => {
    throw new Error("unknown native outcome");
  });
  expect(await f.service.create("parent", input, f.ports)).toMatchObject({
    state: "needs_attention",
    diagnostic: "SONG_AGENT_SETUP_INCOMPLETE",
  });
  expect(
    await new BotsAgentSetupService(f.persistence).create("parent", input, f.ports),
  ).toMatchObject({ recovered: true, state: "needs_attention" });
  expect(f.ports.launch).toHaveBeenCalledTimes(1);
});

test("an enrollment failure preserves the exact created agent and prevents the first task and schedule", async () => {
  const f = fixture();
  f.ports.enroll = vi.fn(async () => {
    throw new Error("SONG_RUNTIME_PAUSED");
  });
  const result = await f.service.create(
    "parent",
    { ...input, schedule: { cron: "0 * * * *", prompt: "Research" } },
    f.ports,
  );
  expect(result).toMatchObject({
    state: "needs_attention",
    agentId: "child",
    diagnostic: "SONG_AGENT_SETUP_INCOMPLETE",
  });
  expect(f.events).toEqual(["create"]);
  expect(f.ports.publish).not.toHaveBeenCalled();
  expect(f.ports.schedule).not.toHaveBeenCalled();
});

test("a stored needs_attention receipt with a known agent resumes enrollment and publishing without replay", async () => {
  const f = fixture();
  const failedEnroll = vi.fn(async () => {
    throw new Error("SONG_RUNTIME_PAUSED");
  });
  f.ports.enroll = failedEnroll;
  const first = await f.service.create("parent", input, f.ports);
  expect(first).toMatchObject({
    state: "needs_attention",
    agentId: "child",
    postCreate: "created",
    diagnostic: "SONG_AGENT_SETUP_INCOMPLETE",
  });
  expect(first).not.toHaveProperty("initialPromptStarted");
  expect(f.ports.launch).toHaveBeenCalledTimes(1);
  expect(failedEnroll).toHaveBeenCalledTimes(1);
  expect(f.ports.publish).not.toHaveBeenCalled();
  expect(f.events).toEqual(["create"]);

  // The runtime is running now; only the post-creation steps may run again.
  const resumedEnroll = vi.fn(async () => {
    f.events.push("enroll");
  });
  f.ports.enroll = resumedEnroll;
  f.ports.assertRuntimeReady = vi.fn(async () => {});
  const resumed = await f.service.create("parent", input, f.ports);
  expect(resumed).toMatchObject({
    state: "created",
    agentId: "child",
    workspaceId: "workspace",
    postCreate: "published",
    diagnostic: "SONG_AGENT_FIRST_TASK_NOT_STARTED",
    recovered: false,
  });
  expect(resumed).not.toHaveProperty("initialPromptStarted");
  expect(resumed.agentId).toBe(first.agentId);
  expect(f.ports.launch).toHaveBeenCalledTimes(1);
  expect(resumedEnroll).toHaveBeenCalledTimes(1);
  expect(f.ports.publish).toHaveBeenCalledTimes(1);
  expect(f.events).toEqual(["create", "enroll", "publish", "schedule"]);
  expect(resumed).toMatchObject({ scheduleId: "schedule-1", alwaysOn: "default" });
  expect(f.ports.schedule).toHaveBeenCalledTimes(1);

  // A repeated call is a plain replay: no second enrollment, publish, schedule or agent.
  const replay = await f.service.create("parent", input, f.ports);
  expect(replay).toMatchObject({ state: "created", agentId: "child", recovered: true });
  expect(resumedEnroll).toHaveBeenCalledTimes(1);
  expect(f.ports.publish).toHaveBeenCalledTimes(1);
  expect(f.ports.schedule).toHaveBeenCalledTimes(1);
  expect([...f.saved.values()]).toHaveLength(1);
  expect([...f.saved.values()][0]).toMatchObject({ agentId: "child", state: "created" });
});

test("a launch that dispatched the prompt and then threw stays replay-only and never claims the task is unstarted", async () => {
  const f = fixture();
  f.ports.launch = vi.fn(async (_input, _descriptor, onCreated) => {
    await onCreated({ agentId: "child", workspaceId: "workspace" });
    // The prompt is now dispatched; a start-wait timeout rejects launch after this point.
    f.events.push("first-task");
    throw new Error("agent did not report run start");
  });
  const first = await f.service.create("parent", input, f.ports);
  expect(first).toMatchObject({
    state: "needs_attention",
    agentId: "child",
    postCreate: "published",
    diagnostic: "SONG_AGENT_SETUP_INCOMPLETE",
  });
  expect(first).not.toHaveProperty("initialPromptStarted");
  expect(first).not.toHaveProperty("scheduleId");
  const stored = structuredClone([...f.saved.values()][0]);

  const replay = await f.service.create("parent", input, f.ports);
  expect(replay).toMatchObject({
    state: "needs_attention",
    agentId: "child",
    recovered: true,
    diagnostic: "SONG_AGENT_SETUP_INCOMPLETE",
  });
  expect(replay.diagnostic).not.toBe("SONG_AGENT_FIRST_TASK_NOT_STARTED");
  expect(f.ports.launch).toHaveBeenCalledTimes(1);
  expect(f.ports.enroll).toHaveBeenCalledTimes(1);
  expect(f.ports.publish).toHaveBeenCalledTimes(1);
  expect(f.ports.assertRuntimeReady).toHaveBeenCalledTimes(1);
  expect([...f.saved.values()][0]).toEqual(stored);
});

test("resume restores a requested schedule and persists its id before reporting created", async () => {
  const f = fixture();
  const scheduled = { ...input, schedule: { cron: "0 * * * *", prompt: "Research" } };
  f.ports.enroll = vi.fn(async () => {
    throw new Error("SONG_RUNTIME_PAUSED");
  });
  const first = await f.service.create("parent", scheduled, f.ports);
  expect(first).toMatchObject({ state: "needs_attention", postCreate: "created" });
  expect(first).not.toHaveProperty("scheduleId");
  expect(f.ports.schedule).not.toHaveBeenCalled();

  f.ports.enroll = vi.fn(async () => {
    f.events.push("enroll");
  });
  const resumed = await f.service.create("parent", scheduled, f.ports);
  expect(resumed).toMatchObject({
    state: "created",
    agentId: "child",
    scheduleId: "schedule-1",
    postCreate: "published",
  });
  expect(f.ports.schedule).toHaveBeenCalledTimes(1);
  expect(f.ports.schedule).toHaveBeenCalledWith(
    "child",
    scheduled.schedule,
    `Bots: ${resumed.descriptor.name}`,
  );
  expect([...f.saved.values()][0]).toMatchObject({
    state: "created",
    scheduleId: "schedule-1",
    postCreate: "published",
  });
});

test("a failed schedule during resume stays retryable without duplicating enrollment", async () => {
  const f = fixture();
  const scheduled = { ...input, schedule: { cron: "0 * * * *", prompt: "Research" } };
  f.ports.enroll = vi.fn(async () => {
    throw new Error("SONG_RUNTIME_PAUSED");
  });
  await f.service.create("parent", scheduled, f.ports);

  f.ports.enroll = vi.fn(async () => {
    f.events.push("enroll");
  });
  f.ports.schedule = vi.fn(async () => {
    throw new Error("schedule store unavailable");
  });
  const pending = await f.service.create("parent", scheduled, f.ports);
  expect(pending).toMatchObject({
    state: "needs_attention",
    postCreate: "enrolled",
    recovered: true,
  });
  expect(pending).not.toHaveProperty("scheduleId");
  expect(f.ports.enroll).toHaveBeenCalledTimes(1);
  expect(f.ports.publish).toHaveBeenCalledTimes(1);

  f.ports.schedule = vi.fn(async () => {
    f.events.push("schedule");
    return "schedule-1";
  });
  const resumed = await f.service.create("parent", scheduled, f.ports);
  expect(resumed).toMatchObject({
    state: "created",
    scheduleId: "schedule-1",
    diagnostic: "SONG_AGENT_SETUP_RESUMED",
  });
  expect(f.ports.enroll).toHaveBeenCalledTimes(1);
  expect(f.ports.publish).toHaveBeenCalledTimes(2);
  expect(f.ports.schedule).toHaveBeenCalledTimes(1);
});

test("a paused runtime rejects a resume with its own code before enrollment or publishing", async () => {
  const f = fixture();
  f.ports.enroll = vi.fn(async () => {
    throw new Error("SONG_RUNTIME_PAUSED");
  });
  const first = await f.service.create("parent", input, f.ports);
  expect(first).toMatchObject({ state: "needs_attention", postCreate: "created" });
  expect(f.ports.enroll).toHaveBeenCalledTimes(1);
  const stored = structuredClone([...f.saved.values()][0]);
  const saves = f.persistence.save.mock.calls.length;

  f.ports.assertRuntimeReady = vi.fn(async () => {
    throw new Error("SONG_RUNTIME_PAUSED");
  });
  await expect(f.service.create("parent", input, f.ports)).rejects.toThrow("SONG_RUNTIME_PAUSED");
  expect(f.ports.enroll).toHaveBeenCalledTimes(1);
  expect(f.ports.publish).not.toHaveBeenCalled();
  expect(f.persistence.save).toHaveBeenCalledTimes(saves);
  expect([...f.saved.values()][0]).toEqual(stored);
});

test("schedule failure reports incomplete setup without losing or rerunning the first task", async () => {
  const f = fixture();
  f.ports.schedule = vi.fn(async () => {
    throw new Error("schedule store unavailable");
  });
  const request = { ...input, schedule: { cron: "0 * * * *", prompt: "Research" } };
  expect(await f.service.create("parent", request, f.ports)).toMatchObject({
    state: "needs_attention",
    agentId: "child",
  });
  await f.service.create("parent", request, f.ports);
  expect(f.ports.launch).toHaveBeenCalledTimes(1);
  expect(f.ports.schedule).toHaveBeenCalledTimes(1);
});

test("authorization, cancellation, invalid schedules and unavailable scheduling fail before creating anything", async () => {
  const f = fixture();
  f.ports.authorize = vi.fn(async () => false);
  await expect(f.service.create("parent", input, f.ports)).rejects.toThrow(
    "SONG_AGENT_SETUP_DENIED",
  );
  f.ports.authorize = vi.fn(async () => true);
  await expect(f.service.create("parent", input, f.ports, AbortSignal.abort())).rejects.toThrow(
    "SONG_AGENT_SETUP_CANCELLED",
  );
  await expect(
    f.service.create(
      "parent",
      { ...input, schedule: { cron: "invalid", prompt: "Research" } },
      f.ports,
    ),
  ).rejects.toThrow("SONG_AGENT_SETUP_INVALID");
  const withoutSchedule = { ...f.ports, schedule: undefined };
  await expect(
    f.service.create(
      "parent",
      { ...input, schedule: { cron: "0 * * * *", prompt: "Research" } },
      withoutSchedule,
    ),
  ).rejects.toThrow("SONG_AGENT_SCHEDULE_UNAVAILABLE");
  expect(f.ports.launch).not.toHaveBeenCalled();
  expect(f.persistence.save).not.toHaveBeenCalled();
});

test("revocation after durable claim or on recovery prevents provider work and outgoing receipts", async () => {
  const f = fixture();
  f.persistence.save.mockImplementationOnce(async (key, value) => {
    f.saved.set(key, value);
    f.ports.authorize = vi.fn(async () => false);
  });
  await expect(f.service.create("parent", input, f.ports)).rejects.toThrow(
    "SONG_AGENT_SETUP_DENIED",
  );
  expect(f.ports.launch).not.toHaveBeenCalled();
  await expect(
    new BotsAgentSetupService(f.persistence).create("parent", input, f.ports),
  ).rejects.toThrow("SONG_AGENT_SETUP_DENIED");
});

test("corrupt receipts and failed durable claims never fall back to fresh creation", async () => {
  const f = fixture();
  f.persistence.load.mockResolvedValueOnce({ corrupt: true });
  await expect(f.service.create("parent", input, f.ports)).rejects.toThrow(
    "SONG_AGENT_SETUP_UNAVAILABLE",
  );
  f.persistence.save.mockRejectedValueOnce(new Error("disk unavailable"));
  await expect(f.service.create("parent", input, f.ports)).rejects.toThrow("disk unavailable");
  expect(f.ports.launch).not.toHaveBeenCalled();
});

test("setup rejects hidden grant, source, cwd, background and provider configuration fields", () => {
  for (const extra of [
    { policy: { research: true } },
    { managedConnections: true },
    { source: "mail" },
    { cwd: "elsewhere" },
    { background: true },
    { config: { mcpServers: {} } },
  ])
    expect(BotsAgentSetupInputSchema.safeParse({ ...input, ...extra }).success).toBe(false);
});

test.each([
  ["revoked", "SONG_AGENT_SETUP_DENIED"],
  ["aborted", "SONG_AGENT_SETUP_CANCELLED"],
] as const)(
  "no-schedule final started-save %s denies egress and preserves recovery without replay",
  async (change, diagnostic) => {
    const f = fixture();
    const controller = new AbortController();
    let enterStartedSave!: () => void;
    let releaseStartedSave!: () => void;
    const startedSaveEntered = new Promise<void>((resolve) => {
      enterStartedSave = resolve;
    });
    const startedSaveBlocked = new Promise<void>((resolve) => {
      releaseStartedSave = resolve;
    });
    f.persistence.save.mockImplementation(async (key, value) => {
      f.saved.set(key, structuredClone(value));
      if (value.state === "started") {
        enterStartedSave();
        await startedSaveBlocked;
      }
    });
    const outgoing = vi.fn();
    const pending = f.service.create("parent", input, f.ports, controller.signal).then(outgoing);
    await startedSaveEntered;
    expect(f.events).toEqual(["create", "enroll", "publish", "first-task"]);
    expect([...f.saved.values()][0]).toMatchObject({
      state: "started",
      initialPromptStarted: true,
      agentId: "child",
      workspaceId: "workspace",
    });
    if (change === "revoked") f.ports.authorize = vi.fn(async () => false);
    else controller.abort();
    releaseStartedSave();
    await expect(pending).rejects.toThrow(diagnostic);
    expect(outgoing).not.toHaveBeenCalled();

    // The existing catch durably marks attention but must retain the admitted first task.
    const retained = [...f.saved.values()][0];
    expect(retained).toMatchObject({
      state: "needs_attention",
      diagnostic: "SONG_AGENT_SETUP_INCOMPLETE",
      initialPromptStarted: true,
      agentId: "child",
      workspaceId: "workspace",
      descriptor: { name: input.title, instructions: input.instructions },
    });
    expect(retained).not.toHaveProperty("scheduleId");
    const restarted = new BotsAgentSetupService(f.persistence);
    await expect(
      restarted.create("parent", input, f.ports, controller.signal).then(outgoing),
    ).rejects.toThrow(diagnostic);
    expect(outgoing).not.toHaveBeenCalled();

    f.ports.authorize = vi.fn(async () => true);
    const recovered = await restarted.create("parent", input, f.ports);
    expect(recovered).toEqual({ ...retained, recovered: true });
    expect(f.events).toEqual(["create", "enroll", "publish", "first-task"]);
    expect(f.ports.launch).toHaveBeenCalledTimes(1);
    expect(f.ports.enroll).toHaveBeenCalledTimes(1);
    expect(f.ports.publish).toHaveBeenCalledTimes(1);
    expect(f.ports.schedule).not.toHaveBeenCalled();
    expect([...f.saved.values()][0]).toEqual(retained);
  },
);

test("a bot created without a schedule is always on with the default hourly schedule", async () => {
  const f = fixture();
  const result = await f.service.create("parent", input, f.ports);
  expect(result).toMatchObject({ state: "started", scheduleId: "schedule-1", alwaysOn: "default" });
  expect(f.ports.schedule).toHaveBeenCalledTimes(1);
  const [agentId, schedule, name] = vi.mocked(f.ports.schedule!).mock.calls[0];
  expect(agentId).toBe("child");
  expect(name).toBe(`Bots: ${input.title}`);
  expect(schedule).toEqual(defaultAlwaysOnSchedule(result.descriptor.dotId));
  expect(schedule.prompt).toBe(ALWAYS_ON_PROMPT);
  expect(schedule).not.toHaveProperty("maxRuns");
  expect(schedule).not.toHaveProperty("expiresAt");
});

test("a caller schedule is used unchanged and alwaysOn:false opts out visibly", async () => {
  const custom = fixture();
  const schedule = { cron: "*/30 * * * *", prompt: "Mine" };
  const a = await custom.service.create("parent", { ...input, schedule }, custom.ports);
  expect(a).toMatchObject({ alwaysOn: "custom" });
  expect(custom.ports.schedule).toHaveBeenCalledWith("child", schedule, expect.any(String));

  const off = fixture();
  const b = await off.service.create("parent", { ...input, alwaysOn: false }, off.ports);
  expect(b).toMatchObject({ state: "started", alwaysOn: "opted-out" });
  expect(b).not.toHaveProperty("scheduleId");
  expect(off.ports.schedule).not.toHaveBeenCalled();
});

test("a reached schedule cap still creates the bot and reports a diagnostic", async () => {
  const f = fixture();
  f.ports.schedule = vi.fn(async () => {
    throw Object.assign(new Error("This owner already has 20 enabled Bots schedules"), {
      code: "SCHEDULE_GUARD_ENABLED_CAP_REACHED",
    });
  });
  const result = await f.service.create("parent", input, f.ports);
  expect(result).toMatchObject({
    state: "started",
    agentId: "child",
    alwaysOn: "cap-reached",
    diagnostic: "SONG_AGENT_ALWAYS_ON_CAP_REACHED",
  });
  expect(result).not.toHaveProperty("scheduleId");
  const replay = await f.service.create("parent", input, f.ports);
  expect(replay).toMatchObject({ alwaysOn: "cap-reached", recovered: true });
  expect(f.ports.schedule).toHaveBeenCalledTimes(1);
});

test("a retry with the same requestId creates exactly one schedule", async () => {
  const f = fixture();
  await f.service.create("parent", input, f.ports);
  const again = await f.service.create("parent", input, f.ports);
  const restarted = await new BotsAgentSetupService(f.persistence).create("parent", input, f.ports);
  expect(again).toMatchObject({ scheduleId: "schedule-1", recovered: true });
  expect(restarted).toMatchObject({ scheduleId: "schedule-1", recovered: true });
  expect(f.ports.schedule).toHaveBeenCalledTimes(1);
});

test("default minute offsets are deterministic, within 0-59 and pass the cadence floor", () => {
  const minutes = new Set<number>();
  for (let i = 0; i < 200; i++) {
    const { cron } = defaultAlwaysOnSchedule(`song-${i}`);
    expect(defaultAlwaysOnSchedule(`song-${i}`).cron).toBe(cron);
    const minute = Number(cron.split(" ")[0]);
    expect(Number.isInteger(minute) && minute >= 0 && minute <= 59).toBe(true);
    expect(cron).toBe(`${minute} * * * *`);
    assertCadenceAllowed({
      cadence: { type: "cron", expression: cron },
      floorMs: 15 * 60_000,
      now: new Date("2026-11-06T00:00:00Z"),
      ports: createCadenceFloorPorts(),
    });
    minutes.add(minute);
  }
  expect(minutes.size).toBeGreaterThan(30);
});

test("a launch failure before creation reports a redacted cause without persisting it", async () => {
  const f = fixture();
  f.ports.launch = vi.fn(async () => {
    throw Object.assign(
      new Error(
        "No saved helper model. Bearer abc123secret key=AIzaSyA1B2C3D4E5F6G7H8I9J0 more text",
      ),
      { name: "DispatchPolicyError", code: "AGENT_MULTITASK_SAVED_MODEL_UNAVAILABLE" },
    );
  });
  const receipt = await f.service.create("parent", input, f.ports);
  expect(receipt).toMatchObject({
    state: "needs_attention",
    diagnostic: "SONG_AGENT_SETUP_INCOMPLETE",
    failure: expect.stringContaining(
      "DispatchPolicyError [AGENT_MULTITASK_SAVED_MODEL_UNAVAILABLE]",
    ),
  });
  expect((receipt as { failure: string }).failure).not.toMatch(/abc123secret|AIzaSy/);
  expect(JSON.stringify([...f.saved.values()])).not.toContain("failure");
});

test("describeSetupFailure bounds length and removes key-like tokens", () => {
  const text = describeSetupFailure(new Error(`${"x ".repeat(100)} sk-abcdefghijklmnop1234`));
  expect(text.length).toBeLessThanOrEqual(340);
  expect(text).not.toContain("sk-abcdefghijklmnop1234");
  expect(describeSetupFailure("plain")).toBe("string: plain");
});

test("a published Bot is recorded as this computer's own, right after its identity is written", async () => {
  const f = fixture();
  const service = new BotsAgentSetupService(
    f.persistence,
    () => 1234,
    async (agentId, dotId) => {
      f.events.push(`record ${agentId} ${dotId}`);
    },
  );
  const result = await service.create("parent", input, f.ports);
  expect(f.events).toEqual([
    "create",
    "enroll",
    "publish",
    `record child ${result.descriptor.dotId}`,
    "first-task",
    "schedule",
  ]);
});

test("a resumed setup records the Bot once it publishes, and a publish that fails records nothing", async () => {
  const f = fixture();
  const record = vi.fn(async () => {});
  const service = new BotsAgentSetupService(f.persistence, () => 1234, record);
  f.ports.publish = vi.fn(async () => {
    throw new Error("publish failed");
  });
  const first = await service.create("parent", input, f.ports);
  expect(first).toMatchObject({ state: "needs_attention", postCreate: "enrolled" });
  expect(record).not.toHaveBeenCalled();

  f.ports.publish = vi.fn(async () => {});
  const resumed = await service.create("parent", input, f.ports);
  expect(resumed).toMatchObject({ state: "created", postCreate: "published" });
  expect(record.mock.calls).toEqual([["child", resumed.descriptor.dotId]]);
});
