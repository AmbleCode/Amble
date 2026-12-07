/**
 * Checks for reviewed updates of the plugins the owner marked trusted: once when the plugin load
 * finishes, then at a fixed interval. The check itself (preview, integrity comparison, activation
 * and rollback) is the plugin service's reviewed update path; this only decides when to run it.
 * A check never overlaps the previous one, and a failure is logged and never stops the daemon.
 */
export const TRUSTED_UPDATE_INTERVAL_MS = 6 * 60 * 60 * 1000;

export interface TrustedUpdateSchedule {
  apply: () => Promise<unknown>;
  intervalMs?: number;
  logger: { warn: (data: Record<string, unknown>, message: string) => void };
}

export function startTrustedPluginUpdates(input: TrustedUpdateSchedule): () => void {
  let running = false;
  let stopped = false;
  const run = async () => {
    if (running || stopped) return;
    running = true;
    try {
      await input.apply();
    } catch (error) {
      input.logger.warn(
        { err: error, code: "PLUGIN_AUTO_UPDATE_CHECK_FAILED" },
        "Checking trusted plugins for reviewed updates failed",
      );
    } finally {
      running = false;
    }
  };
  void run();
  const timer = setInterval(() => void run(), input.intervalMs ?? TRUSTED_UPDATE_INTERVAL_MS);
  timer.unref?.();
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
