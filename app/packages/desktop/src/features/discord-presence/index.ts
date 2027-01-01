import type { DesktopSettings, DesktopSettingsStore } from "../../settings/desktop-settings.js";
import { createDiscordPresence } from "./presence.js";
import { DISCORD_APPLICATION_ID, discordPresenceAvailable } from "./settings.js";

export function startDiscordPresence(
  store: DesktopSettingsStore,
  countRunningAgents: (signal: AbortSignal) => Promise<number | undefined>,
): () => Promise<void> {
  if (!discordPresenceAvailable) return () => Promise.resolve();

  const presence = createDiscordPresence({
    applicationId: DISCORD_APPLICATION_ID,
    countRunningAgents,
  });
  let stopped = false;
  const apply = (settings: DesktopSettings) => {
    if (!stopped) presence.update(settings.discordPresence);
  };

  const unsubscribe = store.subscribe(apply);
  void store
    .get()
    .then(apply)
    .catch(() => undefined);

  return () => {
    stopped = true;
    unsubscribe();
    return presence.stop();
  };
}
