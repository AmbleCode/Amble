import {
  BotsRequestSchema,
  BotsResultSchema,
  type BotsRequest,
  type BotsResult,
} from "@getpaseo/protocol/bots";

/** Any failure: an older host without the look action, a refused write, or a malformed answer. */
export const BOT_LOOK_UNAVAILABLE = "BOT_LOOK_UNAVAILABLE";

export interface BotLookHost {
  bots(request: BotsRequest): Promise<BotsResult>;
}

/**
 * Reads the computer's stored look through the existing Bots pair. The result is validated again
 * here, so a malformed answer is one bare code and never reaches the device cache.
 */
export async function readHostBotLook(host: BotLookHost): Promise<string | null> {
  try {
    const result = BotsResultSchema.parse(await host.bots({ action: "look" }));
    if (result.type !== "look") throw new Error(BOT_LOOK_UNAVAILABLE);
    return result.look;
  } catch {
    throw new Error(BOT_LOOK_UNAVAILABLE);
  }
}

/** Writes the computer's look and returns the value it accepted, exactly as stored. */
export async function writeHostBotLook(host: BotLookHost, look: string): Promise<string> {
  try {
    const request = BotsRequestSchema.parse({ action: "set_look", look });
    const result = BotsResultSchema.parse(await host.bots(request));
    if (result.type !== "look" || result.look === null) throw new Error(BOT_LOOK_UNAVAILABLE);
    return result.look;
  } catch {
    throw new Error(BOT_LOOK_UNAVAILABLE);
  }
}
