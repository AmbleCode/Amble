import type { ScheduleRun, ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import type { BotsConversationTarget } from "./target";

export const scheduleStopUnavailable =
  "Stopping this run is unavailable on this computer. Update Amble on this device and computer, or open the original conversation.";
export const scheduleStopUnknown =
  "The stop request’s outcome is uncertain. Inspect runs or open the original conversation before another request. (SONG_SCHEDULE_STOP_OUTCOME_UNKNOWN)";
type StopStatus = "settled" | "refused" | "not_running" | "not_current" | "unavailable";

/** Runtime narrowing also covers clients whose installed SDK predates this method. */
export function botsScheduleStopMethod(
  client: unknown,
  advertised: boolean,
): ((input: { scheduleId: string; runId: string }) => Promise<unknown>) | null {
  if (
    advertised !== true ||
    !client ||
    typeof client !== "object" ||
    !("scheduleCancelRun" in client) ||
    typeof client.scheduleCancelRun !== "function"
  )
    return null;
  const method = client.scheduleCancelRun;
  return (input) => method.call(client, input);
}

export function botsScheduleStopAdvertised(info: unknown): boolean {
  return (
    !!info &&
    typeof info === "object" &&
    "features" in info &&
    !!info.features &&
    typeof info.features === "object" &&
    "scheduleRunCancellation" in info.features &&
    info.features.scheduleRunCancellation === true
  );
}

export function assertBotsScheduleStopReceipt(
  schedule: Pick<ScheduleSummary, "id" | "target">,
  run: ScheduleRun,
  target: BotsConversationTarget,
  original?: ScheduleRun,
): void {
  if (
    schedule.target.type !== "agent" ||
    schedule.target.agentId !== target.agentId ||
    run.agentId !== target.agentId ||
    run.workspaceId !== target.workspaceId ||
    !run.id ||
    (original &&
      (run.id !== original.id ||
        run.startedAt !== original.startedAt ||
        run.scheduledFor !== original.scheduledFor))
  ) {
    throw new Error("SONG_SCHEDULE_RUN_TARGET_CHANGED");
  }
}

export function assertBotsStoppableRun(
  schedule: Pick<ScheduleSummary, "id" | "target">,
  run: ScheduleRun,
  target: BotsConversationTarget,
  original?: ScheduleRun,
): void {
  assertBotsScheduleStopReceipt(schedule, run, target, original);
  if (run.status !== "running" || run.endedAt !== null)
    throw new Error("SONG_SCHEDULE_RUN_TARGET_CHANGED");
}

export function botsScheduleStopReply(
  value: unknown,
  scheduleId: string,
  runId: string,
): StopStatus {
  if (
    !value ||
    typeof value !== "object" ||
    !("scheduleId" in value) ||
    value.scheduleId !== scheduleId ||
    !("runId" in value) ||
    value.runId !== runId ||
    !("requestId" in value) ||
    typeof value.requestId !== "string" ||
    !value.requestId ||
    !("error" in value) ||
    value.error !== null ||
    !("status" in value) ||
    !["settled", "refused", "not_running", "not_current", "unavailable"].includes(
      String(value.status),
    )
  ) {
    throw new Error("SONG_SCHEDULE_STOP_OUTCOME_UNKNOWN");
  }
  return value.status as StopStatus;
}

export function botsScheduleStopFeedback(status: StopStatus, saved: ScheduleRun): string {
  if (status === "settled")
    return saved.status === "running"
      ? "The original run has ended, but its saved receipt still says Running. Inspect again or open the original conversation. This reply does not prove your request stopped it."
      : `The original run has ended. Saved receipt: ${saved.status === "succeeded" ? "Succeeded" : "Failed"}. It may have completed naturally; review the original conversation.`;
  if (status === "refused")
    return "Amble could not prove that the original run ended. Inspect runs or open the original conversation.";
  if (status === "not_current")
    return "The accepted run identity changed. Inspect runs or open the original conversation before another request.";
  if (status === "not_running")
    return "No canonical tracked run matches this request. Inspect runs or open the original conversation.";
  return scheduleStopUnavailable;
}

export function botsScheduleStopKey(
  target: BotsConversationTarget,
  scheduleId: string,
  runId: string,
): string {
  return JSON.stringify([target.serverId, target.workspaceId, target.agentId, scheduleId, runId]);
}

/** Memory-only write latch survives closing/reopening a panel. No background work or retries. */
export class BotsScheduleStopLatch {
  private readonly writes = new Map<string, { token: object; state: "pending" | "inspect" }>();
  constructor(private readonly limit = 256) {}
  blocked(key: string): boolean {
    return this.writes.has(key);
  }
  begin(key: string): object | null {
    if (this.writes.has(key) || this.writes.size >= this.limit) return null;
    const token = {};
    this.writes.set(key, { token, state: "pending" });
    return token;
  }
  finish(key: string, token: object): void {
    if (this.writes.get(key)?.token === token) this.writes.set(key, { token, state: "inspect" });
  }
  snapshot(): ReadonlyMap<string, object> {
    const ready = new Map<string, object>();
    for (const [key, entry] of this.writes) {
      if (entry.state === "inspect") ready.set(key, entry.token);
    }
    return ready;
  }
  inspect(key: string, token: object | undefined): void {
    const entry = this.writes.get(key);
    if (token && entry?.token === token && entry.state === "inspect") this.writes.delete(key);
  }
}
export const botsScheduleStopLatch = new BotsScheduleStopLatch();

/** Invalidate awaits on target/activity change, unmount and same-key reopen. */
export class BotsScheduleOperationEpoch {
  private key = "";
  private active = false;
  private mounted = true;
  private epoch = 0;
  update(key: string, active: boolean): void {
    if (this.key !== key || this.active !== active) this.epoch += 1;
    this.key = key;
    this.active = active;
  }
  mount(): void {
    if (!this.mounted) this.epoch += 1;
    this.mounted = true;
  }
  close(): void {
    this.mounted = false;
    this.epoch += 1;
  }
  capture(): number {
    return this.epoch;
  }
  current(epoch: number): boolean {
    return this.mounted && this.active && this.epoch === epoch;
  }
}
