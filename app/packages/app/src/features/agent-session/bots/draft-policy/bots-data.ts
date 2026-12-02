import { dotsRepository } from "../device-store";
import type { BotsDraftData } from "./standing";

/** This device's current copy of the shared Bots data; refuses when it cannot be read. */
export async function readBotsDraftData(): Promise<BotsDraftData> {
  await dotsRepository.load();
  const { ready, data } = dotsRepository.getSnapshot();
  if (!ready)
    throw new Error(
      "Your Bots could not be read on this device, so nothing was sent. SONG_DRAFT_BOTS_DATA_UNAVAILABLE",
    );
  return data;
}
