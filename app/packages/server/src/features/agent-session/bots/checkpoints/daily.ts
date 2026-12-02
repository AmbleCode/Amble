import type { BotsCheckpointsService } from "./service.js";

const HOUR_MS = 60 * 60 * 1000;
const FIRST_MS = 60 * 1000;

export interface BotDailyCopyOptions {
  service: Pick<BotsCheckpointsService, "settings" | "dailyCopy">;
  listBotIds(): Promise<string[]>;
  log?: (code: string, detail?: Record<string, unknown>) => void;
  intervalMs?: number;
  firstDelayMs?: number;
}

/**
 * Takes each Bot's daily saved copy while checkpoints are on. It looks hourly, so a computer that
 * was asleep or off takes the day's copy soon after it is back. Returns the disposer.
 */
export function startBotDailyCopies(options: BotDailyCopyOptions): () => void {
  let stopped = false;
  let running = false;
  const sweep = async () => {
    if (stopped || running || !options.service.settings().enabled) return;
    running = true;
    try {
      for (const botId of new Set(await options.listBotIds())) {
        if (stopped) return;
        // One Bot's unusable workspace never stops the others.
        await options.service.dailyCopy(botId).catch((error: unknown) => {
          options.log?.("SONG_BOT_CHECKPOINTS_UNAVAILABLE", {
            botId,
            reason: error instanceof Error ? error.message : "unknown",
          });
        });
      }
    } catch (error) {
      options.log?.("SONG_BOT_CHECKPOINTS_UNAVAILABLE", {
        reason: error instanceof Error ? error.message : "unknown",
      });
    } finally {
      running = false;
    }
  };
  const first = setTimeout(() => void sweep(), options.firstDelayMs ?? FIRST_MS);
  const repeat = setInterval(() => void sweep(), options.intervalMs ?? HOUR_MS);
  first.unref?.();
  repeat.unref?.();
  return () => {
    stopped = true;
    clearTimeout(first);
    clearInterval(repeat);
  };
}
