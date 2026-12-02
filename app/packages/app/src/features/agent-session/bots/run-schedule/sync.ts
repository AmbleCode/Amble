import type {
  SongBotRunSchedule,
  SongBotsRequest,
  SongBotsResult,
} from "@getpaseo/protocol/song-bots";
import type { SongRunSchedule } from "@getpaseo/protocol/song-creation";
import { DEFAULT_RUN_SCHEDULE } from "./model";
import type { BotRunSchedules } from "./store";

/** One computer's saved Bot run schedules. */
export interface RunScheduleHost {
  read(dotId: string): Promise<SongBotRunSchedule | null>;
  write(dotId: string, saved: SongBotRunSchedule): Promise<void>;
}

export function runScheduleHost(client: {
  songBots(request: SongBotsRequest): Promise<SongBotsResult>;
}): RunScheduleHost {
  const ask = async (request: SongBotsRequest) => {
    const result = await client.songBots(request);
    if (result.type !== "run_schedule") throw new Error("SONG_RUN_SCHEDULE_UNAVAILABLE");
    return result.saved;
  };
  return {
    read: (dotId) => ask({ action: "run_schedule", botId: dotId }),
    write: async (dotId, saved) => {
      await ask({ action: "set_run_schedule", botId: dotId, saved });
    },
  };
}

/**
 * The schedule a new chat of this Bot gets on one computer: the newer of that computer's copy and
 * this device's, else every hour. Throws when either cannot be read, so the person is asked instead
 * of being given the default.
 */
export async function resolveBotRunSchedule(input: {
  dotId: string;
  local: Pick<BotRunSchedules, "load" | "save">;
  host: RunScheduleHost;
}): Promise<SongRunSchedule> {
  const { dotId, local, host } = input;
  const mine = await local.load(dotId);
  const theirs = await host.read(dotId);
  if (mine && (!theirs || mine.updatedAt > theirs.updatedAt)) {
    // Delivered now; the chat carries the choice itself, so a failure here changes nothing.
    await host.write(dotId, mine).catch(() => undefined);
    return mine.runSchedule;
  }
  if (!theirs) return DEFAULT_RUN_SCHEDULE;
  if (theirs.updatedAt !== mine?.updatedAt) await local.save(dotId, theirs).catch(() => undefined);
  return theirs.runSchedule;
}

/** Saves a choice here and on every connected computer that keeps them. */
export async function saveBotRunSchedule(input: {
  dotId: string;
  runSchedule: SongRunSchedule;
  local: Pick<BotRunSchedules, "choose">;
  hosts: readonly RunScheduleHost[];
}): Promise<void> {
  const saved = await input.local.choose(input.dotId, input.runSchedule);
  // A computer that is away gets it the next time one of its chats of this Bot is prepared.
  await Promise.allSettled(input.hosts.map((host) => host.write(input.dotId, saved)));
}
