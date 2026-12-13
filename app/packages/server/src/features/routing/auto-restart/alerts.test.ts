import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { CreateScheduleInput, StoredSchedule } from "@getpaseo/protocol/schedule/types";
import { describeAutoRestartAlert } from "./host.js";
import { chooseRestart } from "./plan.js";
import {
  AUTO_RESTART_NAME_PREFIX,
  AUTO_RESTART_PROMPT,
  INTERRUPTED_SCHEDULE_RUN_ERROR,
} from "./schedule.js";
import {
  AutoRestartService,
  MAX_CONSECUTIVE_RESTARTS,
  type AutoRestartAlert,
  type AutoRestartSchedules,
} from "./service.js";
import { AutoRestartStore } from "./store.js";

const NOW = Date.UTC(2026, 10, 28, 20, 0, 0);
const HOUR = 3_600_000;
let home: string;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "amble-auto-restart-alerts-"));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

function scheduleFixture() {
  const stored: StoredSchedule[] = [];
  const schedules: AutoRestartSchedules = {
    create: async (input: CreateScheduleInput) => {
      const schedule = {
        id: `schedule-${stored.length + 1}`,
        name: input.name,
        prompt: input.prompt,
        cadence: input.cadence,
        target: input.target,
        status: "active",
        nextRunAt: input.cadence.type === "at" ? input.cadence.at : null,
        runs: [],
      } as unknown as StoredSchedule;
      stored.push(schedule);
      return schedule;
    },
    list: async () => [...stored],
    delete: async (id) => {
      stored.splice(
        stored.findIndex((entry) => entry.id === id),
        1,
      );
    },
  };
  return { stored, schedules };
}

function serviceFixture(options: { alert?: (agentId: string, alert: AutoRestartAlert) => void }) {
  const { stored, schedules } = scheduleFixture();
  const store = new AutoRestartStore(home, () => NOW);
  const service = new AutoRestartService({
    store,
    schedules,
    enabled: () => true,
    stillApplies: async () => true,
    notify: async () => undefined,
    alert: options.alert,
    logger: { warn: vi.fn() },
    now: () => NOW,
    timeZone: "UTC",
  });
  return { service, store, stored, schedules };
}

const request = {
  agentId: "chat-1",
  providerId: "p0",
  source: "same-account" as const,
  accounts: [{ name: "Claude", reason: "usage" as const, resetsAt: NOW + HOUR }],
  isCurrent: () => true,
};

describe("Auto Restart alerts", () => {
  test("a planned continuation says when the chat will continue", async () => {
    const alerts: [string, AutoRestartAlert][] = [];
    const { service } = serviceFixture({ alert: (id, alert) => alerts.push([id, alert]) });

    await service.plan(request);

    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.[0]).toBe("chat-1");
    const alert = alerts[0]?.[1];
    expect(alert).toMatchObject({ kind: "waiting" });
    expect(alert?.kind === "waiting" ? alert.when.length : 0).toBeGreaterThan(0);
  });

  test("the first due send announces that the chat continued, once", async () => {
    const alerts: AutoRestartAlert[] = [];
    const { service, stored } = serviceFixture({ alert: (_id, alert) => alerts.push(alert) });
    await service.plan(request);
    alerts.length = 0;

    expect(await service.admitDueRun(stored[0] as StoredSchedule)).toBe(true);
    // A busy chat is checked on every tick; it is announced once.
    expect(await service.admitDueRun(stored[0] as StoredSchedule)).toBe(true);

    expect(alerts).toEqual([{ kind: "continued" }]);
  });

  test("a cancelled or refused send announces nothing", async () => {
    const alerts: AutoRestartAlert[] = [];
    const { service, stored } = serviceFixture({ alert: (_id, alert) => alerts.push(alert) });
    await service.plan(request);
    alerts.length = 0;
    const due = stored[0] as StoredSchedule;
    await service.cancel("chat-1");

    expect(await service.admitDueRun(due)).toBe(false);
    expect(alerts).toEqual([]);
  });

  test("a continuation the host stopped before sending announces Not sent once", async () => {
    const alerts: [string, AutoRestartAlert][] = [];
    const { service, stored } = serviceFixture({ alert: (id, alert) => alerts.push([id, alert]) });
    stored.push({
      id: "schedule-9",
      name: `${AUTO_RESTART_NAME_PREFIX}will continue`,
      prompt: AUTO_RESTART_PROMPT,
      cadence: { type: "at", at: new Date(NOW).toISOString() },
      target: { type: "agent", agentId: "chat-2" },
      status: "completed",
      nextRunAt: null,
      runs: [{ status: "failed", error: INTERRUPTED_SCHEDULE_RUN_ERROR }],
    } as unknown as StoredSchedule);

    await service.recover();
    await service.recover();

    expect(alerts).toEqual([["chat-2", { kind: "not-sent" }]]);
  });

  test("stopping after the cap announces it and plans nothing", async () => {
    const alerts: AutoRestartAlert[] = [];
    const { service, store, stored } = serviceFixture({
      alert: (_id, alert) => alerts.push(alert),
    });
    store.set("chat-1", { attempts: MAX_CONSECUTIVE_RESTARTS });

    await service.plan(request);

    expect(alerts).toEqual([{ kind: "stopped", attempts: MAX_CONSECUTIVE_RESTARTS }]);
    expect(stored).toEqual([]);
  });

  test("no usable reset time announces nothing", async () => {
    const alerts: AutoRestartAlert[] = [];
    const { service } = serviceFixture({ alert: (_id, alert) => alerts.push(alert) });
    expect(chooseRestart([{ name: "A", reason: "usage" }], NOW)).toBeNull();

    await service.plan({ ...request, accounts: [{ name: "A", reason: "usage" }] });

    expect(alerts).toEqual([]);
  });

  test("a failing notification never fails the continuation", async () => {
    const { service, stored } = serviceFixture({
      alert: () => {
        throw new Error("push is down");
      },
    });

    await service.plan(request);

    expect(stored).toHaveLength(1);
  });
});

describe("describeAutoRestartAlert", () => {
  const cases: [AutoRestartAlert, "error" | "finished", string][] = [
    [{ kind: "waiting", when: "9:40 PM" }, "error", "9:40 PM"],
    [{ kind: "continued" }, "finished", "continuation"],
    [{ kind: "not-sent" }, "error", "send it again"],
    [{ kind: "stopped", attempts: 5 }, "error", "5 continuations"],
  ];

  test.each(cases)("%j is worded by the host", (alert, reason, text) => {
    const described = describeAutoRestartAlert(alert);
    expect(described.reason).toBe(reason);
    expect(described.notice.body).toContain(text);
    // Fixed wording only: nothing from the chat can appear in a notification.
    expect(JSON.stringify(described)).not.toMatch(/Claude|Gemini|Codex/);
  });
});
