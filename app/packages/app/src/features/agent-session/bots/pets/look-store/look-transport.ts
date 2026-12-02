import {
  SongBotsRequestSchema,
  SongBotsResultSchema,
  type SongBotsRequest,
  type SongBotsResult,
} from "@getpaseo/protocol/song-bots";

/** Any failure: an older host without the look action, a refused write, or a malformed answer. */
export const BOT_LOOK_UNAVAILABLE = "BOT_LOOK_UNAVAILABLE";

export interface BotLookHost {
  songBots(request: SongBotsRequest): Promise<SongBotsResult>;
}

/**
 * Reads the computer's stored look through the existing Bots pair. The result is validated again
 * here, so a malformed answer is one bare code and never reaches the device cache.
 */
export async function readHostBotLook(host: BotLookHost): Promise<string | null> {
  try {
    const result = SongBotsResultSchema.parse(await host.songBots({ action: "look" }));
    if (result.type !== "look") throw new Error(BOT_LOOK_UNAVAILABLE);
    return result.look;
  } catch {
    throw new Error(BOT_LOOK_UNAVAILABLE);
  }
}

/** Writes the computer's look and returns the value it accepted, exactly as stored. */
export async function writeHostBotLook(host: BotLookHost, look: string): Promise<string> {
  try {
    const request = SongBotsRequestSchema.parse({ action: "set_look", look });
    const result = SongBotsResultSchema.parse(await host.songBots(request));
    if (result.type !== "look" || result.look === null) throw new Error(BOT_LOOK_UNAVAILABLE);
    return result.look;
  } catch {
    throw new Error(BOT_LOOK_UNAVAILABLE);
  }
}
