import {
  BOT_RUN_TARGET_SKIPPED,
  BotRunOnSchema,
  BotRunTargetError,
  type BotRunOn,
  type BotRunTargetDecision,
  type BotRunTargetPorts,
  type BotRunTargetSchedule,
  type BotRunTargetSkipCode,
} from "./contracts.js";

const MAX_LABEL_LENGTH = 120;
const MAX_NOTICE_LENGTH = 320;

function label(schedule: BotRunTargetSchedule): string {
  const name = schedule.name?.trim();
  if (!name) return "Bot schedule";
  return name.length <= MAX_LABEL_LENGTH ? name : `${name.slice(0, MAX_LABEL_LENGTH - 1)}…`;
}

function bounded(value: string): string {
  return value.length <= MAX_NOTICE_LENGTH ? value : `${value.slice(0, MAX_NOTICE_LENGTH - 1)}…`;
}

function skipped(
  code: BotRunTargetSkipCode,
  message: string,
): Extract<BotRunTargetDecision, { kind: "skipped" }> {
  return { kind: "skipped", code, message: bounded(message) };
}

/**
 * Decides where one due Bot run happens. A Cloud placement never starts a local
 * agent here; it asks the existing Cloud control path, or skips with a reason.
 * Construction starts no timer, listener or provider.
 */
export function createBotRunTargetService(ports: BotRunTargetPorts = {}) {
  function normalize(value: unknown): BotRunOn {
    if (value === undefined || value === null) return { type: "local" };
    const parsed = BotRunOnSchema.safeParse(value);
    if (!parsed.success) throw new BotRunTargetError("BOT_RUN_TARGET_INVALID");
    return parsed.data;
  }

  /** The host validates before storing; a bad placement never reaches a saved schedule. */
  function validate(input: { target: BotRunTargetSchedule["target"]; runOn: unknown }): BotRunOn {
    const runOn = normalize(input.runOn);
    if (runOn.type === "cloud" && input.target.type !== "agent") {
      // A Cloud wake runs an existing Bot agent; it never creates an agent remotely.
      throw new BotRunTargetError("BOT_RUN_TARGET_INVALID");
    }
    return runOn;
  }

  async function decide(input: {
    schedule: BotRunTargetSchedule;
    dueAt: string;
  }): Promise<BotRunTargetDecision> {
    const runOn = normalize(input.schedule.runOn);
    if (runOn.type === "local" || ports.isCloudHost) return { kind: "local" };
    if (input.schedule.target.type !== "agent") {
      return skipped(
        "unavailable",
        `${label(input.schedule)} was not run: it has no Bot conversation for an Amble Cloud wake.`,
      );
    }
    const agentId = input.schedule.target.agentId;

    // Ask-first stays Ask-first. A pending approval parks the wake: it does not
    // start a Cloud computer and it does not consume Cloud hours waiting.
    if (ports.approvals) {
      try {
        if (await ports.approvals.hasPending(agentId)) {
          return skipped(
            "parked",
            `${label(input.schedule)} is parked until you answer its approval. No Cloud computer was started.`,
          );
        }
      } catch (error) {
        ports.logger?.warn(
          { err: error, code: "BOT_RUN_TARGET_APPROVAL_UNAVAILABLE" },
          "Bot run target could not read pending approvals",
        );
        return skipped(
          "unavailable",
          `${label(input.schedule)} was not run: pending approvals could not be checked.`,
        );
      }
    }

    if (!ports.waker) {
      return skipped(
        "unavailable",
        `${label(input.schedule)} was not run: Amble Cloud is not available from this computer.`,
      );
    }

    try {
      const result = await ports.waker.requestWake({
        scheduleId: input.schedule.id,
        agentId,
        dueAt: input.dueAt,
      });
      if (result === "started") return { kind: "cloud" };
      if (result === "offline") {
        return skipped(
          "offline",
          `${label(input.schedule)} was not run: the chosen computer was offline. The run was skipped, not moved.`,
        );
      }
      if (result === "refused") {
        return skipped(
          "refused",
          `${label(input.schedule)} was not run: Amble Cloud refused the start. The run was skipped, not moved.`,
        );
      }
      return skipped(
        "unavailable",
        `${label(input.schedule)} was not run: Amble Cloud could not be reached. The run was skipped, not moved.`,
      );
    } catch (error) {
      ports.logger?.warn(
        { err: error, code: "BOT_RUN_TARGET_WAKE_UNAVAILABLE" },
        "Bot run target could not request a Cloud wake",
      );
      return skipped(
        "unavailable",
        `${label(input.schedule)} was not run: Amble Cloud could not be reached. The run was skipped, not moved.`,
      );
    }
  }

  async function notify(input: {
    schedule: BotRunTargetSchedule;
    decision: BotRunTargetDecision;
    scheduledFor: string;
  }): Promise<void> {
    if (input.decision.kind !== "skipped") return;
    const notifier = ports.notify;
    if (!notifier || input.schedule.target.type !== "agent") return;
    const message = `[${BOT_RUN_TARGET_SKIPPED}:${input.decision.code}] due ${input.scheduledFor}. ${input.decision.message}`;
    try {
      await notifier.notice({
        scheduleId: input.schedule.id,
        agentId: input.schedule.target.agentId,
        scheduleName: input.schedule.name,
        code: input.decision.code,
        message: bounded(message),
      });
    } catch (error) {
      // A missing notice never rewrites the saved skip or the schedule cursor.
      ports.logger?.warn(
        { err: error, code: "BOT_RUN_TARGET_NOTICE_UNAVAILABLE" },
        "Bot run target notice could not be delivered",
      );
    }
  }

  // With no waker and not being the Cloud computer, a Cloud placement can only be skipped.
  // Hosts must not advertise the choice in that state; saved choices stay saved and are not
  // silently run locally.
  const cloudRunAvailable = ports.isCloudHost === true || ports.waker !== undefined;

  return { normalize, validate, decide, notify, cloudRunAvailable };
}

export type BotRunTargetService = ReturnType<typeof createBotRunTargetService>;
