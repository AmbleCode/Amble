/**
 * The car's routines: the schedules of the listed Bots, and Run now. The same source, and so the
 * same guards, as the watch: nothing is made or changed from the car, a run in progress is never
 * started twice, and a run whose outcome is unknown blocks the next until the runs are read again.
 */
import type {
  createWatchRoutines,
  WatchRunResult,
} from "@/features/mobile-viewer/watch-companion/routines-source";

export interface CarPlayRoutine {
  id: string;
  botId: string;
  title: string;
  detail: string;
}

export type CarPlayRoutinesPort = Pick<
  ReturnType<typeof createWatchRoutines>,
  "list" | "review" | "run"
>;

/** "sent": no answer yet. "ran": an unconfirmed run had already run, so it was not repeated. */
export type CarPlayRunResult = WatchRunResult | "sent" | "ran";

type ListedRoutine = Awaited<ReturnType<CarPlayRoutinesPort["list"]>>[number];

export const CARPLAY_MAX_ROUTINES = 12;

/** "Paused" or the next run, after the Bot's name. */
function routineDetail(botName: string, routine: ListedRoutine, now: number): string {
  if (routine.paused) return `${botName} · Paused`;
  if (routine.nextRunAt === undefined) return botName;
  const next = new Date(routine.nextRunAt);
  const sameDay = next.toDateString() === new Date(now).toDateString();
  const when = next.toLocaleString(
    undefined,
    sameDay
      ? { hour: "numeric", minute: "2-digit" }
      : { weekday: "short", hour: "numeric", minute: "2-digit" },
  );
  return `${botName} · Next ${when}`;
}

/** Every listed Bot's routines, soonest first, within the car's row limit. */
export async function readCarPlayRoutines(
  port: Pick<CarPlayRoutinesPort, "list">,
  bots: readonly { id: string; name: string }[],
  now = Date.now(),
): Promise<CarPlayRoutine[]> {
  const found = await Promise.all(
    bots.map(async (bot) =>
      (await port.list(bot.id).catch(() => [])).map((routine) => ({ bot, routine })),
    ),
  );
  return found
    .flat()
    .sort(
      (a, b) =>
        (a.routine.nextRunAt ?? Number.MAX_SAFE_INTEGER) -
          (b.routine.nextRunAt ?? Number.MAX_SAFE_INTEGER) ||
        a.routine.name.localeCompare(b.routine.name),
    )
    .slice(0, CARPLAY_MAX_ROUTINES)
    .map(({ bot, routine }) => ({
      id: routine.id,
      botId: bot.id,
      title: routine.name,
      detail: routineDetail(bot.name, routine, now),
    }));
}

/** What the car says after Run now; spoken by nobody, shown in a short alert. */
export function carPlayRunMessage(result: CarPlayRunResult): string {
  switch (result) {
    case "sent":
      return "Run requested";
    case "ran":
      return "It already ran";
    case "started":
      return "Routine started";
    case "running":
      return "Already running";
    case "unconfirmed":
      return "Not confirmed. Try again.";
    case "unavailable":
      return "Couldn't run the routine";
  }
}

/** The computer answers Run now only once the run ends; a refusal comes back well before this. */
export const CARPLAY_RUN_ANSWER_MS = 4_000;

/**
 * Run now. A run left unconfirmed by an earlier tap is looked up first and never repeated if it
 * ran. With no answer in time this says only that the run was requested; `onLate` is told if the
 * answer then turns out to be anything but started.
 */
export async function runCarPlayRoutine(
  port: CarPlayRoutinesPort,
  botId: string,
  routineId: string,
  onLate: (result: WatchRunResult) => void,
): Promise<CarPlayRunResult> {
  const seen = await port.review(botId, routineId).catch(() => "unchecked" as const);
  if (seen === "unchecked") return "unconfirmed";
  if (seen !== "clear") return seen;
  // A throw comes from reading the routine, before anything was sent.
  const answer = port.run(botId, routineId).catch(() => "unavailable" as const);
  let waiting: ReturnType<typeof setTimeout> | undefined;
  const result = await Promise.race([
    answer,
    new Promise<"sent">((resolve) => {
      waiting = setTimeout(resolve, CARPLAY_RUN_ANSWER_MS, "sent");
    }),
  ]).finally(() => clearTimeout(waiting));
  if (result === "sent") {
    void answer.then((late) => (late === "started" ? undefined : onLate(late)));
  }
  return result;
}
