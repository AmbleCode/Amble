import {
  SongBotsRequestSchema,
  SongBotsResultSchema,
  type SongBotRunSchedule,
  type SongBotsRequest,
  type SongBotsResult,
} from "@getpaseo/protocol/song-bots";
import type { SongRunSchedule } from "@getpaseo/protocol/song-creation";

export type BotRunSchedules = Record<string, SongBotRunSchedule>;

export interface BotRunSchedulePersistence {
  /** Empty when nothing was ever saved. Throws when a saved file cannot be read. */
  load(): Promise<BotRunSchedules>;
  save(schedules: BotRunSchedules, assertCurrent: () => void): Promise<void>;
}

export interface BotRunScheduleAccess {
  actor: string;
  current(): boolean;
}

export class BotRunScheduleError extends Error {
  readonly code:
    | "SONG_BOTS_DENIED"
    | "SONG_BOTS_INVALID"
    | "SONG_BOTS_LIMIT"
    | "SONG_BOTS_UNAVAILABLE";
  constructor(code: BotRunScheduleError["code"]) {
    super(code);
    this.code = code;
  }
}

const LIMIT = 256;
type Request = Extract<SongBotsRequest, { action: "run_schedule" | "set_run_schedule" }>;

/**
 * The Owner-only service for each Bot's run schedule on this computer. Only the `run_schedule` and
 * `set_run_schedule` actions of `song.bots.request` reach it. One serial writer owns the file, and a
 * file that cannot be read is never treated as "nothing chosen".
 */
export class BotRunScheduleService {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(private readonly persistence: BotRunSchedulePersistence) {}

  /** The host's own read, for creating a chat's schedule when the request names none. */
  async chosen(botId: string): Promise<SongRunSchedule | undefined> {
    await this.tail;
    try {
      return (await this.persistence.load())[botId]?.runSchedule;
    } catch (error) {
      throw new Error(
        "This Bot's saved schedule could not be read on this computer. (SONG_RUN_SCHEDULE_UNAVAILABLE)",
        { cause: error },
      );
    }
  }

  execute(
    access: BotRunScheduleAccess | null,
    input: unknown,
    signal?: AbortSignal,
  ): Promise<SongBotsResult> {
    const assertCurrent = () => {
      let allowed = false;
      try {
        allowed = !!access && access.actor === "owner" && !signal?.aborted && access.current();
      } catch {
        /* An unreadable live role is denied. */
      }
      if (!allowed) throw new BotRunScheduleError("SONG_BOTS_DENIED");
    };
    // Authenticate before touching even the shape of a supplied payload.
    try {
      assertCurrent();
    } catch (error) {
      return Promise.reject(error);
    }
    const run = this.tail.then(async (): Promise<SongBotsResult> => {
      assertCurrent();
      try {
        const parsed = SongBotsRequestSchema.safeParse(input);
        if (
          !parsed.success ||
          (parsed.data.action !== "run_schedule" && parsed.data.action !== "set_run_schedule")
        )
          throw new BotRunScheduleError("SONG_BOTS_INVALID");
        const request = parsed.data as Request;
        const schedules = await this.persistence.load();
        assertCurrent();
        let saved = Object.hasOwn(schedules, request.botId) ? schedules[request.botId]! : null;
        if (
          request.action === "set_run_schedule" &&
          (!saved || request.saved.updatedAt >= saved.updatedAt)
        ) {
          if (!saved && Object.keys(schedules).length >= LIMIT)
            throw new BotRunScheduleError("SONG_BOTS_LIMIT");
          saved = request.saved;
          await this.persistence.save({ ...schedules, [request.botId]: saved }, assertCurrent);
          assertCurrent();
        }
        return SongBotsResultSchema.parse({ type: "run_schedule", botId: request.botId, saved });
      } catch (error) {
        if (error instanceof BotRunScheduleError) throw error;
        throw new BotRunScheduleError("SONG_BOTS_UNAVAILABLE");
      }
    });
    this.tail = run.catch(() => {});
    return run;
  }
}
