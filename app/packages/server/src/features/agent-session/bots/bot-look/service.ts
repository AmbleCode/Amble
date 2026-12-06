import {
  SongBotsRequestSchema,
  SongBotsResultSchema,
  type SongBotsRequest,
  type SongBotsResult,
} from "@getpaseo/protocol/song-bots";

export interface BotLookPersistence {
  load(): Promise<string | null>;
  save(look: string, assertCurrent: () => void): Promise<void>;
}

export interface BotLookAccess {
  actor: string;
  current(): boolean;
}

export class BotLookError extends Error {
  readonly code: "SONG_BOTS_DENIED" | "SONG_BOTS_INVALID" | "SONG_BOTS_UNAVAILABLE";
  constructor(code: "SONG_BOTS_DENIED" | "SONG_BOTS_INVALID" | "SONG_BOTS_UNAVAILABLE") {
    super(code);
    this.code = code;
  }
}

/**
 * The Owner-only service for the computer's global Bot look. Only the `look` and `set_look`
 * actions of the existing `song.bots.request` reach it; the document store is untouched.
 * Authorization comes before parsing, a revoked request cannot publish a write, and one
 * serial writer owns the file.
 */
export class BotLookService {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(private readonly persistence: BotLookPersistence) {}

  execute(
    access: BotLookAccess | null,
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
      if (!allowed) throw new BotLookError("SONG_BOTS_DENIED");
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
        if (!parsed.success || (parsed.data.action !== "look" && parsed.data.action !== "set_look"))
          throw new BotLookError("SONG_BOTS_INVALID");
        const request = parsed.data as Extract<SongBotsRequest, { action: "look" | "set_look" }>;
        if (request.action === "look") {
          const look = await this.persistence.load();
          assertCurrent();
          return SongBotsResultSchema.parse({ type: "look", look });
        }
        assertCurrent();
        await this.persistence.save(request.look, assertCurrent);
        assertCurrent();
        return SongBotsResultSchema.parse({ type: "look", look: request.look });
      } catch (error) {
        if (error instanceof BotLookError) throw error;
        throw new BotLookError("SONG_BOTS_UNAVAILABLE");
      }
    });
    this.tail = run.catch(() => {});
    return run;
  }
}
