// Created by Amble (2026-11-19, bots parity gap 5): keep the computer awake while a scheduled
// bot is due soon, so a closed lid or idle sleep does not silently skip its fires.

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_POLL_MS = 5 * 60 * 1000;

/** The part of a stored schedule the decision needs; the port maps the daemon's record to it. */
export interface KeepAwakeSchedule {
  readonly status: string;
  readonly cadenceType: string;
  readonly nextRunAt: string | null;
}

export interface PowerBlockerPort {
  start(type: "prevent-app-suspension"): number;
  stop(id: number): void;
}

export interface ScheduleKeepAwakePorts {
  readonly blocker: PowerBlockerPort;
  readonly listSchedules: () => Promise<readonly KeepAwakeSchedule[]>;
  readonly now: () => Date;
  readonly setInterval: (task: () => void, ms: number) => unknown;
  readonly clearInterval: (handle: unknown) => void;
  readonly onError?: (error: unknown) => void;
  readonly pollMs?: number;
}

/**
 * True when an enabled schedule is recurring, or a one-shot due within the next 24 hours
 * (an overdue one-shot still counts: it is about to fire).
 */
export function shouldKeepAwake(schedules: readonly KeepAwakeSchedule[], now: Date): boolean {
  return schedules.some((schedule) => {
    if (schedule.status !== "active") return false;
    if (schedule.cadenceType !== "at") return true;
    if (!schedule.nextRunAt) return false;
    const due = Date.parse(schedule.nextRunAt);
    return Number.isFinite(due) && due <= now.getTime() + DAY_MS;
  });
}

export interface ScheduleKeepAwake {
  /** Begins polling and evaluates once now. Idempotent. */
  start(): void;
  /** Re-evaluates immediately; a failing read leaves the current state unchanged. */
  refresh(): Promise<void>;
  /** Stops polling and releases the blocker. Idempotent. */
  stop(): void;
}

export function createScheduleKeepAwake(ports: ScheduleKeepAwakePorts): ScheduleKeepAwake {
  let blockerId: number | null = null;
  let timer: unknown = null;
  let stopped = false;
  let generation = 0;

  const release = () => {
    if (blockerId === null) return;
    const id = blockerId;
    blockerId = null;
    try {
      ports.blocker.stop(id);
    } catch (error) {
      ports.onError?.(error);
    }
  };

  const refresh = async (): Promise<void> => {
    if (stopped) return;
    const mine = ++generation;
    let schedules: readonly KeepAwakeSchedule[];
    try {
      schedules = await ports.listSchedules();
    } catch (error) {
      ports.onError?.(error);
      return;
    }
    // A newer refresh or stop() superseded this read.
    if (stopped || mine !== generation) return;
    const wanted = shouldKeepAwake(schedules, ports.now());
    if (wanted && blockerId === null) {
      blockerId = ports.blocker.start("prevent-app-suspension");
    } else if (!wanted) {
      release();
    }
  };

  return {
    start() {
      if (timer !== null || stopped) return;
      timer = ports.setInterval(() => void refresh(), ports.pollMs ?? DEFAULT_POLL_MS);
      void refresh();
    },
    refresh,
    stop() {
      stopped = true;
      generation += 1;
      if (timer !== null) {
        ports.clearInterval(timer);
        timer = null;
      }
      release();
    },
  };
}
