// Auto Restart against the real agent manager, Amble Routing and schedule service.
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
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
import type { UsageWindow } from "@getpaseo/plugin/server/usage";
import { createAmbleRouting, type AmbleRouting } from "../amble-routing/index.js";
import {
  AUTO_RESTART_PROMPT,
  createAutoRestart,
  isAutoRestartSchedule,
  MAX_CONSECUTIVE_RESTARTS,
  RESET_GRACE_MS,
  type AutoRestartHost,
} from "./index.js";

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

async function fixture(
  kind: "routing" | "automatic" = "routing",
  options: { setting?: boolean | undefined } = { setting: true },
) {
  // The clock and the schedule service's own interval are faked; ticks are driven by the test.
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(START);
  const home = mkdtempSync(join(tmpdir(), "amble-auto-restart-"));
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
    get: () => ({ autoRestart: enabled }),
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

  const agent = await manager.createAgent({ provider: "p0", cwd: home }, undefined, {
    workspaceId: undefined,
    ...(kind === "routing"
      ? {
          routing: {
            entryId: "e1",
            service: manager.describeRoutingConnection("p0")?.service ?? "",
            strategy: "priority",
          },
        }
      : { labels: { "lyre.keys.autoFailover": "true" } }),
  });

  onTestFinished(async () => {
    for (const service of services) await service.stop();
    for (const host of hosts) host.dispose();
    manager.prepareForShutdown();
    if (manager.getAgent(agent.id)) await manager.closeAgent(agent.id);
    await manager.flushForShutdown();
    await storage.flush();
    vi.useRealTimers();
    rmSync(home, { recursive: true, force: true });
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
  delete labels["lyre.keys.autoFailover"];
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
