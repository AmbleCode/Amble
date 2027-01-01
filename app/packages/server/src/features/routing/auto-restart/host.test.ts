// Auto Restart against the real agent manager, Amble Routing and schedule service.
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { AgentManager } from "../../../server/agent/agent-manager.js";
import { AgentStorage } from "../../../server/agent/agent-storage.js";
import type {
  AgentClient,
  AgentPersistenceHandle,
  AgentSession,
  AgentSessionConfig,
  AgentStreamEvent,
} from "../../../server/agent/agent-sdk-types.js";
import { ScheduleService } from "../../../server/schedule/service.js";
import { parseAgentMessage } from "../../../server/agent/agent-messages/index.js";
import type { UsageWindow } from "@getpaseo/plugin/server/usage";
import { PARENT_AGENT_ID_LABEL } from "@getpaseo/protocol/agent-labels";
import { LIMIT_POLICY_LABEL, type HostLimitPolicy } from "@getpaseo/protocol/limit-policy";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import { createAmbleRouting, type AmbleRouting } from "../amble-routing/index.js";
import {
  AUTO_RESTART_PROMPT,
  createAutoRestart,
  INTERRUPTED_SCHEDULE_RUN_ERROR,
  isAutoRestartSchedule,
  MAX_CONSECUTIVE_RESTARTS,
  RESET_GRACE_MS,
  type AutoRestartHost,
} from "./index.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const HOUR = 3_600_000;
const START = Date.UTC(2026, 10, 28, 20, 0, 0);
const PROVIDERS = ["p0", "p1"] as const;
const capabilities = {
  supportsStreaming: true,
  supportsSessionPersistence: true,
  supportsDynamicModes: false,
  supportsMcpServers: false,
  supportsReasoningStream: true,
  supportsToolInvocations: true,
};

const usageLimit = (wait: string) => `You've hit your usage limit. Resets in ${wait}.`;

interface FixtureOptions {
  setting?: boolean | undefined;
  /** Extra labels on the chat, such as its "When a limit is hit" policy. */
  labels?: Record<string, string>;
  whenUsageRunsOut?: HostLimitPolicy;
  workspaceId?: string;
  /** Labels of a Bot the chat was started by. */
  bot?: Record<string, string>;
}

async function fixture(
  /** `single` is a chat with no switching list. */
  kind: "routing" | "automatic" | "single" = "routing",
  options: FixtureOptions = { setting: true },
) {
  // The clock and the schedule service's own interval are faked; ticks are driven by the test.
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(START);
  const home = createTempDirSync("amble-auto-restart-", { cleanup: "manual" });
  const logger = createTestLogger();
  const storage = new AgentStorage(join(home, "agents"), logger);
  await storage.initialize();
  let clock = START;
  const starts: { provider: string; prompt: string; modeId?: string }[] = [];
  /** Provider id to the error its turns fail with; absent providers succeed. */
  const failures = new Map<string, string>([
    ["p0", usageLimit("2h")],
    ["p1", usageLimit("1h")],
  ]);
  /** Provider id to the usage windows its turns report while working, as Claude and Codex do. */
  const observed = new Map<string, UsageWindow[]>();

  class Session implements AgentSession {
    readonly capabilities = capabilities;
    private readonly listeners = new Set<(event: AgentStreamEvent) => void>();
    constructor(
      readonly provider: string,
      readonly config: AgentSessionConfig,
      readonly id: string = randomUUID(),
    ) {}
    async run(): Promise<never> {
      throw new Error("Use manager");
    }
    async startTurn(prompt: unknown) {
      starts.push({
        provider: this.provider,
        prompt: JSON.stringify(prompt),
        modeId: this.config.modeId,
      });
      const turnId = randomUUID();
      const error = failures.get(this.provider);
      setTimeout(() => {
        this.emit({ type: "turn_started", provider: this.provider, turnId });
        const windows = observed.get(this.provider);
        if (windows)
          this.emit({
            type: "usage_observed",
            provider: this.provider,
            sourceId: "claude",
            windows,
          });
        this.emit(
          error
            ? { type: "turn_failed", provider: this.provider, turnId, error }
            : { type: "turn_completed", provider: this.provider, turnId },
        );
      }, 0);
      return { turnId };
    }
    private emit(event: AgentStreamEvent) {
      for (const listener of this.listeners) listener(event);
    }
    subscribe(listener: (event: AgentStreamEvent) => void) {
      this.listeners.add(listener);
      return () => this.listeners.delete(listener);
    }
    async *streamHistory(): AsyncGenerator<AgentStreamEvent> {}
    async getRuntimeInfo() {
      return { provider: this.provider, sessionId: this.id, model: this.config.model };
    }
    async getAvailableModes() {
      return [];
    }
    async getCurrentMode() {
      return this.config.modeId ?? null;
    }
    async setMode() {}
    getPendingPermissions() {
      return [];
    }
    async respondToPermission() {}
    describePersistence() {
      return { provider: this.provider, sessionId: this.id };
    }
    async interrupt() {}
    async close() {}
  }

  const clients = Object.fromEntries(
    PROVIDERS.map((provider) => {
      const client: AgentClient = {
        provider,
        capabilities,
        async isAvailable() {
          return true;
        },
        async fetchCatalog() {
          return { models: [], modes: [] };
        },
        async createSession(config) {
          return new Session(provider, config);
        },
        async resumeSession(handle: AgentPersistenceHandle, config) {
          return new Session(provider, { provider, cwd: home, ...config }, handle.sessionId);
        },
      };
      return [provider, client];
    }),
  );

  let routing!: AmbleRouting;
  const manager: AgentManager = new AgentManager({
    clients,
    providerDefinitions: {
      p0: { enabled: true, label: "Claude Key", directKeySource: "codex" },
      p1: { enabled: true, label: "Gemini Key", directKeySource: "codex" },
    },
    registry: storage,
    logger,
    ambleRouting: (routing = createAmbleRouting({
      home,
      now: () => clock,
      timeZone: "America/Chicago",
      catalog: { describe: (id) => manager.describeRoutingConnection(id) },
    })).coordinator,
  });
  routing.service.handle({
    type: "lyre.routing.list.save.request",
    requestId: "save",
    list: {
      entries: [
        { id: "e1", providerId: "p0", label: "Claude Key" },
        { id: "e2", providerId: "p1", label: "Gemini Key", separateAccount: true },
      ],
    },
  });

  let enabled = options.setting;
  const settingListeners = new Set<(value: unknown) => void>();
  const config = {
    get: () => ({ autoRestart: enabled, whenUsageRunsOut: options.whenUsageRunsOut }),
    onFieldChange: (_path: string, listener: (value: unknown) => void) => {
      settingListeners.add(listener);
      return () => settingListeners.delete(listener);
    },
  };

  const services: ScheduleService[] = [];
  const hosts: AutoRestartHost[] = [];
  /** One host process: a schedule service and Auto Restart over the same home. */
  const boot = async () => {
    const unexpected = async (): Promise<never> => {
      throw new Error("Auto Restart must not create agents or workspaces");
    };
    const schedules: ScheduleService = new ScheduleService({
      paseoHome: home,
      logger,
      agentManager: manager,
      agentStorage: storage,
      createAgent: unexpected,
      createDirectoryWorkspace: unexpected,
      createPaseoWorktreeWorkspace: unexpected,
      archiveWorkspace: unexpected,
      now: () => new Date(clock),
      admitDueRun: (schedule) => host.service.admitDueRun(schedule),
      continuationAttachment: (schedule, scheduledFor) =>
        host.service.continuationAttachment(schedule, scheduledFor),
    });
    const host: AutoRestartHost = createAutoRestart({
      home,
      schedules,
      agentManager: manager,
      agentStorage: storage,
      routing: routing.coordinator,
      config,
      logger,
      now: () => clock,
      timeZone: "America/Chicago",
    });
    manager.setAutoRestart(host.service);
    services.push(schedules);
    hosts.push(host);
    await schedules.start();
    await host.service.recover();
    return { schedules, host };
  };
  let current = await boot();

  const bot = options.bot
    ? await manager.createAgent({ provider: "p1", cwd: home }, undefined, {
        workspaceId: undefined,
        labels: { [BOT_AGENT_DESCRIPTOR_LABEL]: "{}", ...options.bot },
      })
    : null;
  const labels = {
    ...(kind === "automatic" ? { "amble.keys.autoFailover": "true" } : {}),
    ...(bot ? { [PARENT_AGENT_ID_LABEL]: bot.id } : {}),
    ...options.labels,
  };
  const agent = await manager.createAgent({ provider: "p0", cwd: home }, undefined, {
    workspaceId: options.workspaceId,
    labels,
    ...(kind === "routing"
      ? {
          routing: {
            entryId: "e1",
            service: manager.describeRoutingConnection("p0")?.service ?? "",
            strategy: "priority",
          },
        }
      : {}),
  });
  const children: string[] = [];

  onTestFinished(async () => {
    for (const service of services) await service.stop();
    for (const host of hosts) host.dispose();
    manager.prepareForShutdown();
    if (manager.getAgent(agent.id)) await manager.closeAgent(agent.id);
    if (bot && manager.getAgent(bot.id)) await manager.closeAgent(bot.id);
    for (const child of children) if (manager.getAgent(child)) await manager.closeAgent(child);
    await manager.flushForShutdown();
    await storage.flush();
    vi.useRealTimers();
    removeTempDirSync(home);
  });

  const pending = async () =>
    (await current.schedules.list()).filter(
      (schedule) => isAutoRestartSchedule(schedule) && schedule.status === "active",
    );
  return {
    manager,
    agentId: agent.id,
    starts,
    failures,
    observed,
    pending,
    now: () => clock,
    moveTo(at: number) {
      clock = at;
      vi.setSystemTime(at);
    },
    schedules: () => current.schedules,
    /** A child chat of the fixture's agent, on the same failing provider. */
    async child(extra: Record<string, string> = {}) {
      const created = await manager.createAgent({ provider: "p0", cwd: home }, undefined, {
        workspaceId: undefined,
        labels: { [PARENT_AGENT_ID_LABEL]: agent.id, ...extra },
      });
      children.push(created.id);
      return created;
    },
    /** Sends an autonomous failure for this chat, as a provider-started turn would. */
    failAutonomously(error: string) {
      const session = manager.getAgent(agent.id)?.session;
      if (!session) throw new Error("The chat has no session");
      (session as unknown as { emit(event: AgentStreamEvent): void }).emit({
        type: "turn_failed",
        provider: "p0",
        turnId: "autonomous-turn",
        error,
      });
    },
    async restart(whileDown?: () => Promise<void>) {
      await current.schedules.stop();
      current.host.dispose();
      await whileDown?.();
      current = await boot();
    },
    async setSetting(value: boolean) {
      enabled = value;
      for (const listener of settingListeners) listener(value);
    },
    /** A message that carries no person marker, as the first turn of these tests. */
    send: () => manager.runAgent(agent.id, "Finish my task", { clientMessageId: randomUUID() }),
    sendFromPerson: () =>
      manager.runAgent(agent.id, "Something else", {
        clientMessageId: randomUUID(),
        goalUserRequest: true,
      }),
    notices: async () =>
      (await manager.getTimeline(agent.id)).flatMap((item) =>
        item.type === "notification" ? [item.message] : [],
      ),
    background: () =>
      manager.listAgentBackgroundWork(agent.id).filter((item) => item.kind === "auto-restart"),
    /** The saved schedule record, for staging what the host finds after an unexpected stop. */
    scheduleFile: (id: string) => join(home, "schedules", `${id}.json`),
  };
}

test.each(["routing", "automatic"] as const)(
  "%s: a spent list schedules one continuation at the soonest reset",
  async (kind) => {
    const f = await fixture(kind);
    await expect(f.send()).rejects.toThrow("usage limit");

    const [schedule, ...others] = await f.pending();
    expect(others).toEqual([]);
    expect(schedule).toMatchObject({
      name: "Auto Restart: will continue at 3:00 PM on Gemini Key",
      prompt: AUTO_RESTART_PROMPT,
      cadence: { type: "at", at: new Date(START + HOUR + RESET_GRACE_MS).toISOString() },
      target: { type: "agent", agentId: f.agentId },
      maxRuns: 1,
    });
    expect(await f.notices()).toContain(
      "Auto Restart: will continue at 3:00 PM on Gemini Key. Choose Cancel above the message box to stop it.",
    );
    expect(f.background()).toEqual([
      expect.objectContaining({
        description: "Auto Restart: will continue at 3:00 PM on Gemini Key",
        canStop: true,
      }),
    ]);
  },
);

test.each(["routing", "automatic"] as const)(
  "%s: the continuation waits for the reset, then runs once on an account with usage",
  async (kind) => {
    const f = await fixture(kind);
    await expect(f.send()).rejects.toThrow();
    const before = f.starts.length;

    f.moveTo(START + HOUR);
    await f.schedules().tick();
    expect(f.starts).toHaveLength(before);

    f.failures.clear();
    f.moveTo(START + HOUR + RESET_GRACE_MS);
    await f.schedules().tick();
    expect(f.starts).toHaveLength(before + 1);
    expect(f.starts.at(-1)?.prompt).toContain("Usage is available again");
    expect(f.starts.at(-1)?.provider).toBe("p1");
    await f.schedules().tick();
    expect(f.starts).toHaveLength(before + 1);
    expect(await f.pending()).toEqual([]);
    expect(f.background()).toEqual([]);
  },
);

test("an autonomous limit failure gets a continuation when the policy waits", async () => {
  const f = await fixture("single", {
    setting: true,
    labels: { [LIMIT_POLICY_LABEL]: "wait" },
  });
  f.failAutonomously(usageLimit("2h"));
  // The schedule is written to disk, which can outlast a fixed number of turns on a loaded runner.
  await expect.poll(async () => (await f.pending()).length, { timeout: 10_000 }).toBe(1);
  const pending = await f.pending();
  expect(pending).toHaveLength(1);
  expect(pending[0]).toMatchObject({
    prompt: AUTO_RESTART_PROMPT,
    target: { type: "agent", agentId: f.agentId },
  });
});

test("a parent's continuation lists a waiting child without adding a plan for it", async () => {
  const f = await fixture("single", {
    setting: true,
    labels: { [LIMIT_POLICY_LABEL]: "wait" },
  });
  const child = await f.child({ [LIMIT_POLICY_LABEL]: "wait" });
  const childSchedules = async () =>
    (await f.schedules().list()).filter(
      (schedule) =>
        isAutoRestartSchedule(schedule) &&
        schedule.target.type === "agent" &&
        schedule.target.agentId === child.id,
    );
  await expect(f.manager.runAgent(child.id, "Child work")).rejects.toThrow("usage limit");
  expect(await childSchedules()).toHaveLength(1);
  const childResetsAt = (await childSchedules())[0]?.nextRunAt;

  // The parent's provider now resets sooner, so its continuation fires while the child waits.
  f.failures.set("p0", usageLimit("1h"));
  await expect(f.send()).rejects.toThrow("usage limit");
  const continuation = (await f.pending()).find(
    (schedule) => schedule.target.type === "agent" && schedule.target.agentId === f.agentId,
  );
  expect(continuation?.nextRunAt).toBeTruthy();
  f.failures.clear();
  f.moveTo(Date.parse(continuation!.nextRunAt!));
  await f.schedules().tick();

  const message = parseAgentMessage(JSON.parse(f.starts.at(-1)?.prompt ?? '""') as string);
  expect(message?.source).toEqual({ kind: "schedule" });
  const details = JSON.parse(message!.text.split("\n\n").at(-1)!) as {
    source: string;
    resetsAt: string | null;
    children: Array<{ agentId: string; state: string; resetsAt?: string }>;
  };
  expect(details.source).toBe("same-account");
  expect(details.resetsAt).toBe(new Date(START + HOUR).toISOString());
  expect(details.children).toEqual([
    { agentId: child.id, title: null, state: "waiting", resetsAt: childResetsAt },
  ]);
  // The child keeps its own single plan; the parent's continuation did not add one.
  expect(await childSchedules()).toHaveLength(1);
});

test("further failures replace the pending continuation instead of adding one", async () => {
  const f = await fixture();
  await expect(f.send()).rejects.toThrow();
  await expect(f.send()).rejects.toThrow();
  await expect(f.send()).rejects.toThrow();
  expect(await f.pending()).toHaveLength(1);
  expect(f.background()).toHaveLength(1);
});

test("nothing is scheduled while an account can still run", async () => {
  const f = await fixture();
  f.failures.delete("p1");
  await f.send();
  expect(await f.pending()).toEqual([]);
});

test("nothing is scheduled when no provider said when it resets", async () => {
  const f = await fixture();
  f.failures.set("p0", "You've hit your usage limit.");
  f.failures.set("p1", "You've hit your usage limit.");
  await expect(f.send()).rejects.toThrow();
  expect(await f.pending()).toEqual([]);
});

test("a message from the person cancels the pending continuation", async () => {
  const f = await fixture();
  await expect(f.send()).rejects.toThrow();
  // The new message fails for another reason, so nothing replaces what it cancelled.
  f.failures.set("p0", "socket hang up");
  f.failures.set("p1", "socket hang up");
  await expect(f.sendFromPerson()).rejects.toThrow("socket hang up");
  await vi.waitFor(async () => expect(await f.pending()).toEqual([]));
  expect(f.background()).toEqual([]);
});

test.each(["routing", "automatic"] as const)(
  "%s: switching the account by hand cancels the pending continuation",
  async (kind) => {
    const f = await fixture(kind);
    await expect(f.send()).rejects.toThrow();
    const target = f.manager.getAgent(f.agentId)?.provider === "p0" ? "p1" : "p0";
    await f.manager.continueOnProvider(f.agentId, { provider: target });
    await vi.waitFor(async () => expect(await f.pending()).toEqual([]));
  },
);

test("turning Automatic switching off cancels the pending continuation", async () => {
  const f = await fixture("automatic");
  await expect(f.send()).rejects.toThrow();
  await f.manager.setAutoKeyFailover(f.agentId, false);
  expect(await f.pending()).toEqual([]);
});

test("Cancel in the chat stops it", async () => {
  const f = await fixture();
  await expect(f.send()).rejects.toThrow();
  const [item] = f.background();
  await f.manager.stopAgentBackgroundWork({
    agentId: f.agentId,
    itemId: item.id,
    stopToken: item.stopToken!,
    canManageAutomation: true,
  });
  const before = f.starts.length;
  f.moveTo(START + 3 * HOUR);
  await f.schedules().tick();
  expect(await f.pending()).toEqual([]);
  expect(f.starts).toHaveLength(before);
});

test("turning the setting off cancels it and schedules nothing more", async () => {
  const f = await fixture();
  await expect(f.send()).rejects.toThrow();
  await f.setSetting(false);
  await vi.waitFor(async () => expect(await f.pending()).toEqual([]));
  await expect(f.send()).rejects.toThrow();
  expect(await f.pending()).toEqual([]);
});

test("a pending continuation survives a restart and an overdue one runs after wake", async () => {
  const f = await fixture();
  await expect(f.send()).rejects.toThrow();
  const [saved] = await f.pending();
  await f.restart();
  expect(await f.pending()).toEqual([expect.objectContaining({ id: saved.id })]);
  expect(f.background()).toHaveLength(1);

  f.failures.clear();
  const before = f.starts.length;
  // Long past the reset, as after sleep.
  f.moveTo(START + 30 * HOUR);
  await f.restart();
  await f.schedules().tick();
  await f.schedules().tick();
  expect(f.starts).toHaveLength(before + 1);
  expect(await f.pending()).toEqual([]);
});

test.each(["routing", "automatic"] as const)(
  "%s schedules nothing while the owner has not turned the setting on",
  async (kind) => {
    const f = await fixture(kind, {});
    await expect(f.send()).rejects.toThrow();
    expect(await f.pending()).toEqual([]);
    expect(f.background()).toEqual([]);
    expect((await f.notices()).some((notice) => notice.startsWith("Auto Restart:"))).toBe(false);
  },
);

test("a restart with the setting off removes what was pending", async () => {
  const f = await fixture();
  await expect(f.send()).rejects.toThrow();
  // Changed while no host is listening, so only start-up recovery can remove it.
  await f.restart(() => f.setSetting(false));
  expect(await f.pending()).toEqual([]);
});

test("a continuation claimed just before a restart is kept as not sent, not retried", async () => {
  const f = await fixture();
  await expect(f.send()).rejects.toThrow();
  const [saved] = await f.pending();
  const claimedAt = new Date(START + HOUR + RESET_GRACE_MS).toISOString();
  const before = f.starts.length;
  f.failures.clear();
  // The claim is written before the message leaves; the host stops before the provider sees it.
  await f.restart(() => {
    const file = f.scheduleFile(saved.id);
    const record = JSON.parse(readFileSync(file, "utf8"));
    writeFileSync(
      file,
      JSON.stringify({
        ...record,
        nextRunAt: null,
        runs: [
          {
            id: randomUUID(),
            scheduledFor: claimedAt,
            startedAt: claimedAt,
            endedAt: null,
            status: "running",
            agentId: f.agentId,
            output: null,
            error: null,
          },
        ],
      }),
    );
  });

  const kept = (await f.schedules().list()).find((schedule) => schedule.id === saved.id);
  expect(kept).toMatchObject({ status: "completed", nextRunAt: null });
  expect(kept?.runs.at(-1)).toMatchObject({
    status: "failed",
    error: INTERRUPTED_SCHEDULE_RUN_ERROR,
  });
  // It is no longer waiting on the clock, and it is never sent on its own.
  expect(f.starts).toHaveLength(before);
  expect(await f.pending()).toEqual([]);
  expect(f.background()).toEqual([]);

  // Another start keeps it for the owner's "Send again" instead of deleting or sending it.
  await f.restart();
  expect((await f.schedules().list()).some((schedule) => schedule.id === saved.id)).toBe(true);
  expect(f.starts).toHaveLength(before);
});

test("it never answers or skips an approval: it waits until none is pending", async () => {
  const f = await fixture();
  await expect(f.send()).rejects.toThrow();
  const permissions = f.manager.getAgent(f.agentId)!.pendingPermissions;
  const request = { id: "approval" } as never;
  permissions.set("approval", request);
  f.failures.clear();
  const before = f.starts.length;
  f.moveTo(START + 2 * HOUR);
  await f.schedules().tick();
  await f.schedules().tick();
  expect(f.starts).toHaveLength(before);
  expect(permissions.get("approval")).toBe(request);
  expect(await f.pending()).toHaveLength(1);

  permissions.delete("approval");
  await f.schedules().tick();
  expect(f.starts).toHaveLength(before + 1);
});

test("a chat moved to another connection is not continued", async () => {
  const f = await fixture("automatic");
  await expect(f.send()).rejects.toThrow();
  const [schedule] = await f.pending();
  // A change that bypassed every cancel path is still caught before sending.
  const labels = f.manager.getAgent(f.agentId)!.labels;
  delete labels["amble.keys.autoFailover"];
  const before = f.starts.length;
  f.moveTo(START + 2 * HOUR);
  await f.schedules().tick();
  expect(f.starts).toHaveLength(before);
  await expect(f.schedules().inspect(schedule.id)).rejects.toThrow();
});

test("it stops after repeated continuations that each hit a limit again", async () => {
  const f = await fixture();
  await expect(f.send()).rejects.toThrow();
  for (let round = 0; round < MAX_CONSECUTIVE_RESTARTS; round += 1) {
    const [schedule] = await f.pending();
    expect(schedule, `round ${round}`).toBeDefined();
    f.moveTo(Date.parse(schedule.nextRunAt!));
    await f.schedules().tick();
  }
  expect(await f.pending()).toEqual([]);
  expect((await f.notices()).some((notice) => notice.startsWith("AUTO_RESTART_STOPPED"))).toBe(
    true,
  );
});

test.each(["routing", "automatic"] as const)(
  "%s: a limit without a time in the text waits for the live usage window the account reported",
  async (kind) => {
    const f = await fixture(kind);
    f.failures.set("p0", "You've hit your usage limit.");
    f.failures.set("p1", "You've hit your usage limit.");
    const window = (resetsAt: number): UsageWindow[] => [
      {
        id: "five_hour",
        label: "Session",
        usedPct: 100,
        resetsAt: new Date(resetsAt).toISOString(),
      },
      {
        id: "weekly",
        label: "Weekly",
        usedPct: 40,
        resetsAt: new Date(START + 90 * HOUR).toISOString(),
      },
    ];
    f.observed.set("p0", window(START + 3 * HOUR));
    f.observed.set("p1", window(START + 2 * HOUR));
    await expect(f.send()).rejects.toThrow("usage limit");

    const [schedule, ...others] = await f.pending();
    expect(others).toEqual([]);
    expect(schedule).toMatchObject({
      name: "Auto Restart: will continue at 4:00 PM on Gemini Key",
      cadence: { type: "at", at: new Date(START + 2 * HOUR + RESET_GRACE_MS).toISOString() },
    });
  },
);

const wait = { setting: true, labels: { [LIMIT_POLICY_LABEL]: "wait" } };

test("single: a chat set to wait continues on its own account when the limit resets", async () => {
  const f = await fixture("single", wait);
  await expect(f.send()).rejects.toThrow("usage limit");

  const [schedule, ...others] = await f.pending();
  expect(others).toEqual([]);
  expect(schedule).toMatchObject({
    name: "Auto Restart: will continue at 4:00 PM on Claude Key",
    prompt: AUTO_RESTART_PROMPT,
    cadence: { type: "at", at: new Date(START + 2 * HOUR + RESET_GRACE_MS).toISOString() },
    target: { type: "agent", agentId: f.agentId },
    maxRuns: 1,
  });
  expect(f.background()).toHaveLength(1);
  const before = f.starts.length;
  expect(f.starts.every((start) => start.provider === "p0")).toBe(true);

  f.failures.clear();
  f.moveTo(START + 2 * HOUR + RESET_GRACE_MS);
  await f.schedules().tick();
  expect(f.starts).toHaveLength(before + 1);
  expect(f.starts.at(-1)).toMatchObject({ provider: "p0" });
  expect(f.starts.at(-1)?.prompt).toContain("Usage is available again");
  await f.schedules().tick();
  expect(f.starts).toHaveLength(before + 1);
  expect(await f.pending()).toEqual([]);
});

test("single: a chat with no policy keeps today's behaviour and is not continued", async () => {
  const f = await fixture("single");
  await expect(f.send()).rejects.toThrow("usage limit");
  expect(await f.pending()).toEqual([]);
  expect((await f.notices()).some((notice) => notice.startsWith("Auto Restart:"))).toBe(false);
});

test.each([
  ["host default", { whenUsageRunsOut: { default: "wait" } }],
  [
    "workspace default",
    { whenUsageRunsOut: { workspaces: { "ws-1": "wait" } }, workspaceId: "ws-1" },
  ],
  ["Bot default", { bot: { [LIMIT_POLICY_LABEL]: "wait" } }],
] as const)("single: the %s applies to a chat without its own choice", async (_scope, options) => {
  const f = await fixture("single", { setting: true, ...options });
  await expect(f.send()).rejects.toThrow("usage limit");
  expect(await f.pending()).toHaveLength(1);
});

test("single: the chat's own choice wins over the host default", async () => {
  const f = await fixture("single", {
    setting: true,
    labels: { [LIMIT_POLICY_LABEL]: "ask" },
    whenUsageRunsOut: { default: "wait" },
  });
  await expect(f.send()).rejects.toThrow("usage limit");
  expect(await f.pending()).toEqual([]);
});

test("single: nothing waits while the owner has not turned Auto Restart on", async () => {
  const f = await fixture("single", { ...wait, setting: undefined });
  await expect(f.send()).rejects.toThrow("usage limit");
  expect(await f.pending()).toEqual([]);
});

test("single: ask says the limit was reached and leaves the choice to the person", async () => {
  const f = await fixture("single", { setting: true, labels: { [LIMIT_POLICY_LABEL]: "ask" } });
  await expect(f.send()).rejects.toThrow("usage limit");
  expect(await f.pending()).toEqual([]);
  const notice = (await f.notices()).find((text) => text.includes("has reached its usage limit"));
  expect(notice).toContain("“Claude Key”");
  expect(notice).toContain("Usage returns at");
  expect(notice).toContain("Send a message to continue");
});

test("single: request throttling alone is not waited on", async () => {
  const f = await fixture("single", wait);
  f.failures.set("p0", "Rate limit exceeded. Please try again in 2h.");
  await expect(f.send()).rejects.toThrow();
  expect(await f.pending()).toEqual([]);
});

test("single: a message from the person cancels the wait", async () => {
  const f = await fixture("single", wait);
  await expect(f.send()).rejects.toThrow();
  f.failures.set("p0", "socket hang up");
  await expect(f.sendFromPerson()).rejects.toThrow("socket hang up");
  // The background list is cleared after the schedule file is removed, so wait for it first.
  await vi.waitFor(() => expect(f.background()).toEqual([]));
  expect(await f.pending()).toEqual([]);
});

test("single: the wait survives a restart and runs once after it", async () => {
  const f = await fixture("single", wait);
  await expect(f.send()).rejects.toThrow();
  const [saved] = await f.pending();
  await f.restart();
  expect(await f.pending()).toEqual([expect.objectContaining({ id: saved.id })]);

  f.failures.clear();
  const before = f.starts.length;
  f.moveTo(START + 30 * HOUR);
  await f.restart();
  await f.schedules().tick();
  await f.schedules().tick();
  expect(f.starts).toHaveLength(before + 1);
  expect(await f.pending()).toEqual([]);
});

test("single: it stops after repeated continuations that each hit the limit again", async () => {
  const f = await fixture("single", wait);
  await expect(f.send()).rejects.toThrow();
  for (let round = 0; round < MAX_CONSECUTIVE_RESTARTS; round += 1) {
    const [schedule] = await f.pending();
    expect(schedule, `round ${round}`).toBeDefined();
    f.moveTo(Date.parse(schedule.nextRunAt!));
    await f.schedules().tick();
  }
  expect(await f.pending()).toEqual([]);
  expect((await f.notices()).some((notice) => notice.startsWith("AUTO_RESTART_STOPPED"))).toBe(
    true,
  );
});

test("single: moving the chat off waiting before the reset stops the continuation", async () => {
  const f = await fixture("single", wait);
  await expect(f.send()).rejects.toThrow();
  const [schedule] = await f.pending();
  f.manager.getAgent(f.agentId)!.labels[LIMIT_POLICY_LABEL] = "ask";
  f.failures.clear();
  const before = f.starts.length;
  f.moveTo(START + 3 * HOUR);
  await f.schedules().tick();
  expect(f.starts).toHaveLength(before);
  await expect(f.schedules().inspect(schedule.id)).rejects.toThrow();
});

test("automatic: wait stays on the account instead of switching", async () => {
  const f = await fixture("automatic", wait);
  await expect(f.send()).rejects.toThrow("usage limit");
  expect(f.starts.map((start) => start.provider)).toEqual(["p0"]);
  expect(f.manager.getAgent(f.agentId)?.provider).toBe("p0");
  const [schedule] = await f.pending();
  expect(schedule?.name).toBe("Auto Restart: will continue at 4:00 PM on Claude Key");
});

test("automatic: switch moves accounts but never schedules a continuation", async () => {
  const f = await fixture("automatic", {
    setting: true,
    labels: { [LIMIT_POLICY_LABEL]: "switch" },
  });
  await expect(f.send()).rejects.toThrow("usage limit");
  expect(f.starts.map((start) => start.provider)).toEqual(["p0", "p1"]);
  expect(await f.pending()).toEqual([]);
});
