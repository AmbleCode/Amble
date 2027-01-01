// A Bot's routines for the watch: its host schedules, read when the Bot is opened, and Run now.
// Run now follows the Bots screens' guards (bots/seams/api/routines): the last run must have
// ended, the chat is registered with the host's Bots runtime first, and a run whose outcome is
// unknown blocks the next one until the runs have been read again. Routines are made and changed
// on the iPhone or a computer, never here.
import type { ScheduleSummary, StoredSchedule } from "@getpaseo/protocol/schedule/types";
import type { BotsConversationTarget } from "@/features/agent-session/bots/amble-workflows/target";
import { isCheckInSchedule, maskForDisplay } from "@/features/agent-session/bots/check-ins/model";
import { WATCH_MAX_ROUTINES, type WatchRoutine, type WatchRoutineDetail } from "./contract";

export interface WatchRoutineClient {
  scheduleList(): Promise<{ schedules: ScheduleSummary[]; error: string | null }>;
  scheduleInspect(input: {
    id: string;
  }): Promise<{ schedule: StoredSchedule | null; error: string | null }>;
  scheduleRunOnce(input: { id: string }): Promise<{ error: string | null }>;
}

export interface WatchRoutinePorts {
  /** The chats of one Bot that have started. */
  chats(botId: string): readonly BotsConversationTarget[];
  /** The computer's client while this device may read and change its workspace. */
  client(serverId: string): WatchRoutineClient | null;
  computer(serverId: string): string;
  /** Verifies the chat and registers it with the host's Bots runtime. Throws when it cannot. */
  prepare(target: BotsConversationTarget): Promise<void>;
  uncertain: {
    has(key: string): boolean;
    token(key: string): number | undefined;
    add(key: string): void;
    clear(key: string, token: number | undefined): void;
  };
}

export type WatchRunResult = "started" | "running" | "unconfirmed" | "unavailable";

const millis = (iso: string | null) => {
  const value = iso ? Date.parse(iso) : Number.NaN;
  return Number.isFinite(value) ? value : undefined;
};

function row(schedule: ScheduleSummary): WatchRoutine {
  const name = maskForDisplay(schedule.name?.trim() || schedule.prompt.trim().split("\n")[0]!);
  const nextRunAt = schedule.status === "active" ? millis(schedule.nextRunAt) : undefined;
  return {
    id: schedule.id,
    name: name.slice(0, 80),
    paused: schedule.status !== "active",
    ...(nextRunAt !== undefined ? { nextRunAt } : {}),
  };
}

const running = (schedule: StoredSchedule) =>
  schedule.runs.some((run) => run.status === "running" && !run.endedAt);

export function createWatchRoutines(ports: WatchRoutinePorts) {
  /** The computer each listed routine runs on. */
  const listed = new Map<string, string>();
  const key = (serverId: string, routineId: string) => `${serverId}:${routineId}`;
  /** The runs there were when a Run now from here went unconfirmed. */
  const runsBefore = new Map<string, ReadonlySet<string>>();

  const chatOf = (botId: string, serverId: string, schedule: ScheduleSummary) =>
    ports
      .chats(botId)
      .find(
        (chat) =>
          chat.serverId === serverId &&
          schedule.target.type === "agent" &&
          chat.agentId === schedule.target.agentId,
      );

  async function inspect(botId: string, routineId: string) {
    const serverId = listed.get(JSON.stringify([botId, routineId]));
    const client = serverId ? ports.client(serverId) : null;
    if (!serverId || !client) return null;
    const token = ports.uncertain.token(key(serverId, routineId));
    const { schedule } = await client.scheduleInspect({ id: routineId });
    const chat = schedule ? chatOf(botId, serverId, schedule) : undefined;
    if (!schedule || !chat) return null;
    return { serverId, client, schedule, chat, token };
  }

  function detailOf(found: NonNullable<Awaited<ReturnType<typeof inspect>>>): WatchRoutineDetail {
    const { schedule, serverId } = found;
    const last = [...schedule.runs].sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
    const at = last ? millis(last.endedAt ?? last.startedAt) : undefined;
    return {
      ...row(schedule),
      computer: ports.computer(serverId).slice(0, 60),
      running: running(schedule),
      ...(last && at !== undefined ? { lastRun: { status: last.status, at } } : {}),
    };
  }

  return {
    async list(botId: string): Promise<WatchRoutine[]> {
      const servers = [...new Set(ports.chats(botId).map((chat) => chat.serverId))];
      const found = await Promise.all(
        servers.map(async (serverId) => {
          const client = ports.client(serverId);
          if (!client) return [];
          const result = await client.scheduleList().catch(() => null);
          if (!result || result.error) return [];
          return result.schedules
            .filter(
              (schedule) =>
                schedule.status !== "completed" &&
                !isCheckInSchedule(schedule) &&
                chatOf(botId, serverId, schedule),
            )
            .map((schedule) => ({ serverId, routine: row(schedule) }));
        }),
      );
      const rows = found
        .flat()
        .sort(
          (a, b) =>
            (a.routine.nextRunAt ?? Number.MAX_SAFE_INTEGER) -
              (b.routine.nextRunAt ?? Number.MAX_SAFE_INTEGER) ||
            a.routine.name.localeCompare(b.routine.name),
        )
        .slice(0, WATCH_MAX_ROUTINES);
      for (const entry of rows)
        listed.set(JSON.stringify([botId, entry.routine.id]), entry.serverId);
      return rows.map((entry) => entry.routine);
    },

    /** Reading the runs is also the review an unconfirmed Run now waits for. */
    async detail(botId: string, routineId: string): Promise<WatchRoutineDetail | null> {
      const found = await inspect(botId, routineId);
      if (!found) return null;
      ports.uncertain.clear(key(found.serverId, routineId), found.token);
      return detailOf(found);
    },

    async run(botId: string, routineId: string): Promise<WatchRunResult> {
      const serverId = listed.get(JSON.stringify([botId, routineId]));
      if (!serverId) return "unavailable";
      if (ports.uncertain.has(key(serverId, routineId))) return "unconfirmed";
      const found = await inspect(botId, routineId);
      if (!found) return "unavailable";
      if (running(found.schedule)) return "running";
      try {
        await ports.prepare(found.chat);
      } catch {
        return "unavailable";
      }
      // Access can end while the chat is registered.
      if (ports.client(serverId) !== found.client) return "unavailable";
      try {
        const result = await found.client.scheduleRunOnce({ id: routineId });
        if (!result.error) return "started";
      } catch {
        // Sent, with no answer.
      }
      runsBefore.set(key(serverId, routineId), new Set(found.schedule.runs.map((run) => run.id)));
      ports.uncertain.add(key(serverId, routineId));
      return "unconfirmed";
    },

    /**
     * For a screen that shows no runs: reads them before a retry and says what became of an
     * unconfirmed Run now. Only "clear" means running again cannot repeat it.
     */
    async review(
      botId: string,
      routineId: string,
    ): Promise<"clear" | "running" | "ran" | "unchecked"> {
      const serverId = listed.get(JSON.stringify([botId, routineId]));
      if (!serverId) return "clear";
      const id = key(serverId, routineId);
      const before = runsBefore.get(id);
      if (!before && !ports.uncertain.has(id)) return "clear";
      const found = await inspect(botId, routineId);
      if (!found) return "unchecked";
      ports.uncertain.clear(id, found.token);
      runsBefore.delete(id);
      if (running(found.schedule)) return "running";
      // Left unconfirmed by another screen: nothing to compare with, so ask for one more tap.
      if (!before) return "unchecked";
      return found.schedule.runs.some((run) => !before.has(run.id)) ? "ran" : "clear";
    },
  };
}
