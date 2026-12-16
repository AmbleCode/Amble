import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createScheduleKeepAwake,
  shouldKeepAwake,
  shouldKeepAwakeForAgents,
  type KeepAwakeSchedule,
  type ScheduleKeepAwakePorts,
} from "./keep-awake.js";

const NOW = new Date("2026-11-19T12:00:00.000Z");
const HOUR = 60 * 60 * 1000;

const recurring: KeepAwakeSchedule = { status: "active", cadenceType: "cron", nextRunAt: null };

function setup(initial: KeepAwakeSchedule[]) {
  let schedules = initial;
  let nextId = 1;
  const started: number[] = [];
  const stopped: number[] = [];
  const ports: ScheduleKeepAwakePorts = {
    blocker: {
      start: vi.fn((type) => {
        expect(type).toBe("prevent-app-suspension");
        started.push(nextId);
        return nextId++;
      }),
      stop: vi.fn((id: number) => void stopped.push(id)),
    },
    listSchedules: vi.fn(async () => schedules),
    now: () => new Date(Date.now()),
    setInterval: (task, ms) => setInterval(task, ms),
    clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
    onError: vi.fn(),
  };
  return {
    ports,
    started,
    stopped,
    set: (next: KeepAwakeSchedule[]) => {
      schedules = next;
    },
  };
}

describe("shouldKeepAwake", () => {
  it("is false with no schedules, paused or completed ones", () => {
    expect(shouldKeepAwake([], NOW)).toBe(false);
    expect(shouldKeepAwake([{ ...recurring, status: "paused" }], NOW)).toBe(false);
    expect(shouldKeepAwake([{ ...recurring, status: "completed" }], NOW)).toBe(false);
  });

  it("is true for any enabled recurring schedule", () => {
    expect(shouldKeepAwake([recurring], NOW)).toBe(true);
    expect(
      shouldKeepAwake([{ status: "active", cadenceType: "every", nextRunAt: null }], NOW),
    ).toBe(true);
  });

  it("is true only for a positive count while the switch is on", () => {
    expect(shouldKeepAwakeForAgents(false, 3)).toBe(false);
    expect(shouldKeepAwakeForAgents(true, 0)).toBe(false);
    expect(shouldKeepAwakeForAgents(true, -1)).toBe(false);
    expect(shouldKeepAwakeForAgents(true, Number.NaN)).toBe(false);
    expect(shouldKeepAwakeForAgents(true, 1)).toBe(true);
  });

  it("holds for a one-shot due within 24 hours but not beyond", () => {
    const at = (offset: number): KeepAwakeSchedule => ({
      status: "active",
      cadenceType: "at",
      nextRunAt: new Date(NOW.getTime() + offset).toISOString(),
    });
    expect(shouldKeepAwake([at(23 * HOUR)], NOW)).toBe(true);
    expect(shouldKeepAwake([at(-HOUR)], NOW)).toBe(true);
    expect(shouldKeepAwake([at(25 * HOUR)], NOW)).toBe(false);
    expect(shouldKeepAwake([{ ...at(HOUR), nextRunAt: null }], NOW)).toBe(false);
  });
});

describe("createScheduleKeepAwake", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("has no side effects until started", async () => {
    const f = setup([recurring]);
    createScheduleKeepAwake(f.ports);
    await vi.advanceTimersByTimeAsync(HOUR);
    expect(f.ports.blocker.start).not.toHaveBeenCalled();
    expect(f.ports.listSchedules).not.toHaveBeenCalled();
  });

  it("acquires once for an enabled schedule and does not stack blockers", async () => {
    const f = setup([recurring]);
    const keepAwake = createScheduleKeepAwake(f.ports);
    keepAwake.start();
    await vi.advanceTimersByTimeAsync(0);
    await keepAwake.refresh();
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    expect(f.started).toEqual([1]);
  });

  it("releases when the last schedule goes away and re-acquires when one returns", async () => {
    const f = setup([recurring]);
    const keepAwake = createScheduleKeepAwake(f.ports);
    keepAwake.start();
    await vi.advanceTimersByTimeAsync(0);
    f.set([]);
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    expect(f.stopped).toEqual([1]);
    f.set([recurring]);
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    expect(f.started).toEqual([1, 2]);
  });

  it("picks up a one-shot as it enters the 24 hour window", async () => {
    const at = new Date(NOW.getTime() + 24 * HOUR + 10 * 60 * 1000).toISOString();
    const f = setup([{ status: "active", cadenceType: "at", nextRunAt: at }]);
    const keepAwake = createScheduleKeepAwake(f.ports);
    keepAwake.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.started).toEqual([]);
    await vi.advanceTimersByTimeAsync(15 * 60 * 1000);
    expect(f.started).toEqual([1]);
  });

  it("releases on stop, stops polling and ignores late reads", async () => {
    const f = setup([recurring]);
    const keepAwake = createScheduleKeepAwake(f.ports);
    keepAwake.start();
    await vi.advanceTimersByTimeAsync(0);
    keepAwake.stop();
    keepAwake.stop();
    expect(f.stopped).toEqual([1]);
    await vi.advanceTimersByTimeAsync(HOUR);
    await keepAwake.refresh();
    expect(f.started).toEqual([1]);
    expect(f.ports.listSchedules).toHaveBeenCalledTimes(1);
  });

  it("releases when agents stop or the agent switch is off", async () => {
    let agents = 2;
    let enabled = true;
    let schedules: KeepAwakeSchedule[] = [];
    const f = setup(schedules);
    const countRunningAgents = vi.fn(async () => agents);
    const ports: ScheduleKeepAwakePorts = {
      ...f.ports,
      isAgentsKeepAwakeEnabled: async () => enabled,
      countRunningAgents,
    };
    const keepAwake = createScheduleKeepAwake(ports);
    keepAwake.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.started).toEqual([1]);

    agents = 0;
    await keepAwake.refresh();
    expect(f.stopped).toEqual([1]);

    agents = 1;
    await keepAwake.refresh();
    expect(f.started).toEqual([1, 2]);

    enabled = false;
    await keepAwake.refresh();
    expect(f.stopped).toEqual([1, 2]);
    expect(countRunningAgents).toHaveBeenCalledTimes(3);
    schedules = [recurring];
    f.set(schedules);
    await keepAwake.refresh();
    expect(f.started).toEqual([1, 2, 3]);
  });

  it("keeps the agent holder when reading the agent count fails", async () => {
    const f = setup([]);
    const countRunningAgents = vi
      .fn<() => Promise<number>>()
      .mockResolvedValueOnce(1)
      .mockRejectedValueOnce(new Error("status"));
    const keepAwake = createScheduleKeepAwake({
      ...f.ports,
      isAgentsKeepAwakeEnabled: async () => true,
      countRunningAgents,
    });
    keepAwake.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.started).toEqual([1]);
    await keepAwake.refresh();
    expect(f.stopped).toEqual([]);
    expect(f.ports.onError).toHaveBeenCalledTimes(1);
  });

  it("keeps the schedule holder when the agent switch is off", async () => {
    const f = setup([recurring]);
    const keepAwake = createScheduleKeepAwake({
      ...f.ports,
      isAgentsKeepAwakeEnabled: async () => false,
      countRunningAgents: async () => 3,
    });
    keepAwake.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.started).toEqual([1]);
    f.set([]);
    await keepAwake.refresh();
    expect(f.stopped).toEqual([1]);
  });

  it("keeps the current state when reading schedules fails", async () => {
    const f = setup([recurring]);
    const keepAwake = createScheduleKeepAwake(f.ports);
    keepAwake.start();
    await vi.advanceTimersByTimeAsync(0);
    vi.mocked(f.ports.listSchedules).mockRejectedValueOnce(new Error("io"));
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    expect(f.ports.onError).toHaveBeenCalledTimes(1);
    expect(f.stopped).toEqual([]);
  });
});
