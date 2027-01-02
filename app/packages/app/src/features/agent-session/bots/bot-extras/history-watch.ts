import type { DotsData } from "../model";
import { recordVersion } from "./history";
import type { BotExtrasStore } from "./store";

interface BotsSource {
  getSnapshot(): { data: DotsData; ready: boolean };
  subscribe(listener: () => void): () => void;
}

/**
 * Records earlier versions of Bots from the device document as it changes, whichever screen (or
 * synced device) changed it. Returns the function that stops watching.
 */
export function watchBotVersions(
  bots: BotsSource,
  store: BotExtrasStore,
  now: () => number = Date.now,
): () => void {
  let seen = bots.getSnapshot().ready ? bots.getSnapshot().data.dots : null;
  return bots.subscribe(() => {
    const { data, ready } = bots.getSnapshot();
    if (!ready || data.dots === seen) return;
    const before = seen;
    seen = data.dots;
    if (!before) return;
    const after = new Map(data.dots.map((dot) => [dot.id, dot]));
    const changed = before.flatMap((dot) => {
      const next = after.get(dot.id);
      return next && next !== dot ? [[dot, next] as const] : [];
    });
    if (changed.length === 0) return;
    const at = now();
    void store
      .change((current) =>
        changed.reduce((extras, [dot, next]) => recordVersion(extras, dot, next, at), current),
      )
      .catch(() => undefined);
  });
}
