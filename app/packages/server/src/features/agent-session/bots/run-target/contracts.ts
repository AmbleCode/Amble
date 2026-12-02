import {
  ScheduleRunOnSchema,
  type ScheduleRunOn,
  type StoredSchedule,
} from "@getpaseo/protocol/schedule/types";

/**
 * COMPAT(botRunTarget): the placement of one scheduled Bot run. The wire type is
 * optional; absent means this computer. Retain this module and the protocol field
 * through 2027-11-25 and while the supported peer floor keeps the old shapes.
 */
export const BotRunOnSchema = ScheduleRunOnSchema;
export type BotRunOn = ScheduleRunOn;

export type BotRunTargetSkipCode = "offline" | "unavailable" | "refused" | "parked";

export type BotRunTargetDecision =
  | { kind: "local" }
  | { kind: "cloud" }
  | { kind: "skipped"; code: BotRunTargetSkipCode; message: string };

export type BotRunTargetWakeResult = "started" | "offline" | "unavailable" | "refused";

export interface BotRunTargetSchedule {
  id: string;
  name: string | null;
  target: StoredSchedule["target"];
  runOn?: ScheduleRunOn;
}

export interface BotRunTargetWakeInput {
  scheduleId: string;
  agentId: string;
  dueAt: string;
}

/** Trusted host composition owns the control-plane call; no schedule record supplies authority. */
export interface BotRunTargetWaker {
  requestWake(input: BotRunTargetWakeInput): Promise<BotRunTargetWakeResult>;
}

/** A visible notice owner, such as the Bot conversation timeline or the Needs-you surface. */
export interface BotRunTargetNotifier {
  notice(input: {
    scheduleId: string;
    agentId: string;
    scheduleName: string | null;
    code: BotRunTargetSkipCode;
    message: string;
  }): Promise<void>;
}

/** Existing approval owner; a pending approval parks the wake instead of holding a computer open. */
export interface BotRunTargetApprovals {
  hasPending(agentId: string): Promise<boolean>;
}

export interface BotRunTargetPorts {
  waker?: BotRunTargetWaker;
  approvals?: BotRunTargetApprovals;
  notify?: BotRunTargetNotifier;
  /** On a Cloud host this computer is the Cloud computer, so a Cloud placement runs here. */
  isCloudHost?: boolean;
  logger?: { warn(value: unknown, message: string): void };
}

export class BotRunTargetError extends Error {
  constructor(readonly code: "BOT_RUN_TARGET_INVALID") {
    super(code);
    this.name = "BotRunTargetError";
  }
}

/** Saved run-history prefix; a skipped or delegated occurrence is not a completed run. */
export const BOT_RUN_TARGET_SKIPPED = "BOT_RUN_TARGET_SKIPPED";
export const BOT_RUN_TARGET_DELEGATED = "BOT_RUN_TARGET_DELEGATED";

export const isSkippedRunTargetRun = (run: { status: string; error: string | null }): boolean =>
  run.status === "failed" &&
  (run.error?.startsWith(BOT_RUN_TARGET_SKIPPED) === true ||
    run.error?.startsWith(BOT_RUN_TARGET_DELEGATED) === true);
