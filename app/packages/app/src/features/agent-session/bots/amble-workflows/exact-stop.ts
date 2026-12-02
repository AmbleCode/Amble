import type { ScheduleRun, StoredSchedule } from "@getpaseo/protocol/schedule/types";
import type { BotsConversationTarget } from "./target";
import {
  assertBotsScheduleStopReceipt,
  assertBotsStoppableRun,
  scheduleStopUnknown,
  type BotsScheduleStopLatch,
  botsScheduleStopAdvertised,
  botsScheduleStopFeedback,
  botsScheduleStopKey,
  botsScheduleStopLatch,
  botsScheduleStopMethod,
  botsScheduleStopReply,
} from "./schedule-cancellation";

/** A narrow facade over the existing schedule receipt and cancellation owner. */
export interface BotsExactStopClient {
  scheduleInspect(input: {
    id: string;
  }): Promise<{ schedule: StoredSchedule | null; error: string | null }>;
  getLastServerInfoMessage(): unknown;
}
export interface BotsExactStopOptions {
  target: BotsConversationTarget;
  scheduleId: string;
  runId: string;
  client: BotsExactStopClient;
  /** Must include captured client identity, current permission and a non-revivable visibility/selection epoch. */
  isCurrent(): boolean;
  confirm(input: {
    title: string;
    message: string;
    confirmLabel: string;
    destructive: true;
  }): Promise<boolean>;
  /** Defaults to the existing shared owner. Injection isolates tests, never the production workflow. */
  latch?: BotsScheduleStopLatch;
}
export type BotsExactStopResult =
  | { kind: "not_requested" }
  | {
      kind: "inspection_required" | "inspected";
      feedback: string;
      schedule: StoredSchedule;
      run: ScheduleRun;
    }
  | {
      kind: "observed";
      disposition: ReturnType<typeof botsScheduleStopReply>;
      feedback: string;
      schedule: StoredSchedule;
      run: ScheduleRun;
    };

/**
 * One explicit decision, one existing RPC. No recurrence changes, retries or new cancellation owner.
 * A pending/unknown earlier request is inspected only; another click is required after inspection.
 */
export async function stopExactBotsScheduleRun(
  options: BotsExactStopOptions,
): Promise<BotsExactStopResult> {
  const target = { ...options.target };
  const { client, scheduleId, runId, isCurrent, confirm } = options;
  const latch = options.latch ?? botsScheduleStopLatch;
  const key = botsScheduleStopKey(target, scheduleId, runId);
  const assertCurrent = () => {
    if (!isCurrent()) throw new Error("SONG_WORKFLOW_TARGET_CHANGED");
  };
  const stopMethod = () =>
    botsScheduleStopMethod(client, botsScheduleStopAdvertised(client.getLastServerInfoMessage()));
  const inspect = async () => {
    assertCurrent();
    const result = await client.scheduleInspect({ id: scheduleId });
    assertCurrent();
    if (result.error || !result.schedule || result.schedule.id !== scheduleId)
      throw new Error("SONG_SCHEDULE_TARGET_CHANGED");
    const run = result.schedule.runs.find((entry) => entry.id === runId);
    if (!run) throw new Error("SONG_SCHEDULE_RUN_UNAVAILABLE");
    assertBotsScheduleStopReceipt(result.schedule, run, target);
    return { schedule: result.schedule, run };
  };

  assertCurrent();
  if (!stopMethod()) throw new Error("SONG_SCHEDULE_STOP_UNAVAILABLE");
  // Snapshot only already-settled tokens. A request finishing during this read remains latched.
  const wasBlocked = latch.blocked(key);
  const inspectable = latch.snapshot().get(key);
  const first = await inspect();
  if (wasBlocked || latch.blocked(key)) {
    latch.inspect(key, inspectable);
    return {
      kind: latch.blocked(key) ? "inspection_required" : "inspected",
      feedback: latch.blocked(key)
        ? scheduleStopUnknown
        : "The original stop request has been inspected. Review its saved run before another explicit request.",
      ...first,
    };
  }
  const original = { ...first.run };
  assertBotsStoppableRun(first.schedule, original, target);
  if (!stopMethod()) throw new Error("SONG_SCHEDULE_STOP_UNAVAILABLE");
  if (
    !(await confirm({
      title: "Stop this run?",
      message:
        "Ask Amble to end only this captured run in the original conversation. Recurrence stays unchanged. Completed effects cannot be undone.",
      confirmLabel: "Stop this run",
      destructive: true,
    }))
  )
    return { kind: "not_requested" };

  assertCurrent();
  const latest = await inspect();
  assertBotsStoppableRun(latest.schedule, latest.run, target, original);
  const stop = stopMethod();
  if (!stop) throw new Error("SONG_SCHEDULE_STOP_UNAVAILABLE");
  assertCurrent();
  const write = latch.begin(key);
  if (!write) throw new Error("SONG_SCHEDULE_STOP_INSPECTION_REQUIRED");
  try {
    const reply = await stop({ scheduleId, runId });
    latch.finish(key, write);
    assertCurrent();
    const disposition = botsScheduleStopReply(reply, scheduleId, runId);
    const saved = await inspect();
    assertBotsScheduleStopReceipt(saved.schedule, saved.run, target, original);
    return {
      kind: "observed",
      disposition,
      feedback: botsScheduleStopFeedback(disposition, saved.run),
      ...saved,
    };
  } catch {
    latch.finish(key, write);
    throw new Error("SONG_SCHEDULE_STOP_OUTCOME_UNKNOWN");
  }
}
