import { MAX_APP_BADGE_COUNT, type PushAppBadge } from "@getpaseo/protocol/app-badge";
import type { HostAppBadgeCounter } from "./app-badge.js";

/**
 * The icon number each phone's push should carry: this computer's chats now, plus what the phone
 * last said was waiting on its other computers. A phone that asked for no number gets none, and a
 * count that fails sends the push without one rather than a wrong number. When no phone asked,
 * it returns nothing synchronously, so those pushes keep their original timing.
 */
export function pushBadges(
  subscribers: ReadonlyArray<{ token: string; appBadge?: PushAppBadge }>,
  counter: HostAppBadgeCounter | undefined,
  onUnavailable: () => void,
): Promise<ReadonlyMap<string, number> | undefined> | undefined {
  const wanting = subscribers.flatMap(({ token, appBadge }) =>
    appBadge && appBadge.mode !== "off" ? [{ token, appBadge }] : [],
  );
  if (!counter || wanting.length === 0) return undefined;
  return (async () => {
    try {
      const count = await counter();
      return new Map(
        wanting.map(({ token, appBadge }) => [
          token,
          Math.min(count(appBadge.mode) + appBadge.otherComputers, MAX_APP_BADGE_COUNT),
        ]),
      );
    } catch {
      onUnavailable();
      return undefined;
    }
  })();
}
