import type { SongRunSchedule } from "@getpaseo/protocol/song-creation";
import {
  ALWAYS_ON_PROMPT,
  defaultAlwaysOnSchedule,
  describeSetupFailure,
  isCapReached,
} from "./setup.js";

/** Agent label that opts a UI-created bot out of the default always-on schedule. */
export const ALWAYS_ON_OPT_OUT_LABEL = "lyre.song.always-on";

export type AlwaysOnOutcome =
  | "scheduled"
  | "already-scheduled"
  | "opted-out"
  | "cap-reached"
  | "unavailable"
  | "failed";

export interface AlwaysOnPorts {
  /** Every stored schedule, any target; used to find an existing same-agent schedule. */
  listSchedules(): Promise<ReadonlyArray<{ target: { type: string; agentId?: string } }>>;
  createSchedule(
    agentId: string,
    schedule: ReturnType<typeof defaultAlwaysOnSchedule>,
    name: string,
  ): Promise<string>;
  log(entry: { agentId: string; outcome: AlwaysOnOutcome }, message: string): void;
}

/**
 * Give a newly admitted Chords bot the default always-on schedule unless it already has a
 * same-agent schedule (create_bot attaches its own) or opted out. Never throws:
 * creation must not fail because of scheduling, so every problem is a logged outcome.
 */
export async function ensureAlwaysOn(input: {
  agentId: string;
  dotId: string;
  name: string;
  labels?: Record<string, string>;
  ports: AlwaysOnPorts;
}): Promise<AlwaysOnOutcome> {
  const { agentId, ports } = input;
  const done = (outcome: AlwaysOnOutcome, message: string) => {
    ports.log({ agentId, outcome }, message);
    return outcome;
  };
  if (input.labels?.[ALWAYS_ON_OPT_OUT_LABEL] === "false")
    return done("opted-out", "Chords bot opted out of always-on");
  try {
    const existing = await ports.listSchedules();
    if (existing.some((s) => s.target.type === "agent" && s.target.agentId === agentId))
      return done("already-scheduled", "Chords bot already has a schedule");
    await ports.createSchedule(
      agentId,
      defaultAlwaysOnSchedule(input.dotId),
      `Bots: ${input.name}`,
    );
    return done("scheduled", "Chords bot always-on schedule created");
  } catch (error) {
    const capped = isCapReached(error);
    return done(
      capped ? "cap-reached" : "failed",
      capped
        ? "Chords bot created without always-on: enabled schedule cap reached"
        : "Chords bot always-on schedule could not be created",
    );
  }
}

interface AlwaysOnScheduleService {
  list: AlwaysOnPorts["listSchedules"];
  createOrReplace(input: {
    name: string;
    prompt: string;
    cadence: { type: "cron"; expression: string; timezone?: string };
    target: { type: "agent"; agentId: string };
    runOnCreate: false;
  }): Promise<{ id: string }>;
}

/** Host wiring: read the agent's title and labels, then settle its always-on schedule. */
export function ensureAlwaysOnForAgent(input: {
  agentId: string;
  dotId: string;
  getAgent(
    id: string,
  ): { labels?: Record<string, string>; config: { title?: string | null } } | null | undefined;
  scheduleService: AlwaysOnScheduleService;
  log: AlwaysOnPorts["log"];
}): Promise<AlwaysOnOutcome> {
  const agent = input.getAgent(input.agentId);
  return ensureAlwaysOn({
    agentId: input.agentId,
    dotId: input.dotId,
    name: agent?.config.title || input.dotId,
    labels: agent?.labels,
    ports: {
      listSchedules: () => input.scheduleService.list(),
      createSchedule: async (agentId, schedule, name) =>
        (
          await input.scheduleService.createOrReplace({
            name,
            prompt: schedule.prompt,
            cadence: { type: "cron", expression: schedule.cron },
            target: { type: "agent", agentId },
            runOnCreate: false,
          })
        ).id,
      log: input.log,
    },
  });
}

/**
 * The run schedule of a Bot chat started in the app (ADR-0360). A choice the Owner made is created
 * exactly, or this throws so the chat does not start with something else. Off also marks the chat so
 * the startup backfill never adds one. A request without a choice comes from an older app: it gets
 * the one saved for the Bot on this computer, else the hourly default, which only logs when it
 * cannot be created.
 */
export async function applyChatRunSchedule(input: {
  agentId: string;
  dotId: string;
  choice: SongRunSchedule | undefined;
  getAgent: Parameters<typeof ensureAlwaysOnForAgent>[0]["getAgent"];
  scheduleService: AlwaysOnScheduleService;
  setLabels(agentId: string, labels: Record<string, string>): Promise<void>;
  /** The Bot's saved schedule on this computer. Throws when it cannot be read. */
  saved?(dotId: string): Promise<SongRunSchedule | undefined>;
  log: AlwaysOnPorts["log"];
}): Promise<void> {
  const { agentId, dotId } = input;
  const choice = input.choice ?? (await input.saved?.(dotId));
  if (!choice) {
    await ensureAlwaysOnForAgent(input);
    return;
  }
  if (choice.type === "off") {
    await input.setLabels(agentId, { [ALWAYS_ON_OPT_OUT_LABEL]: "false" });
    input.log({ agentId, outcome: "opted-out" }, "Chords bot chat has no scheduled run");
    return;
  }
  const cadence =
    choice.type === "hourly"
      ? { type: "cron" as const, expression: defaultAlwaysOnSchedule(dotId).cron }
      : {
          type: "cron" as const,
          expression: choice.expression,
          ...(choice.timezone ? { timezone: choice.timezone } : {}),
        };
  try {
    await input.scheduleService.createOrReplace({
      name: `Bots: ${input.getAgent(agentId)?.config.title || dotId}`,
      prompt: ALWAYS_ON_PROMPT,
      cadence,
      target: { type: "agent", agentId },
      runOnCreate: false,
    });
  } catch (error) {
    throw new Error(
      isCapReached(error)
        ? "This computer already has the most scheduled Bot runs it allows. Pause or delete one, then send again. (SONG_AGENT_ALWAYS_ON_CAP_REACHED)"
        : `The scheduled run you chose could not be set. (SONG_AGENT_SCHEDULE_INVALID) ${describeSetupFailure(error)}`,
      { cause: error },
    );
  }
  input.log({ agentId, outcome: "scheduled" }, "Chords bot chat run schedule created");
}
