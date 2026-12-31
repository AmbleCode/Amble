// The public Application ID from Discord's Developer Portal.
export const DISCORD_APPLICATION_ID = "1587998623617122398";

export const discordPresenceAvailable = /^\d{17,20}$/.test(DISCORD_APPLICATION_ID);

export interface DiscordPresenceSettings {
  enabled: boolean;
  shareAgentCount: boolean;
}

export const DEFAULT_DISCORD_PRESENCE_SETTINGS: DiscordPresenceSettings = {
  enabled: false,
  shareAgentCount: false,
};

export function coerceDiscordPresencePatch(value: unknown): Partial<DiscordPresenceSettings> {
  if (!value || typeof value !== "object") return {};
  const { enabled, shareAgentCount } = value as Record<string, unknown>;
  return {
    ...(typeof enabled === "boolean" ? { enabled } : {}),
    ...(typeof shareAgentCount === "boolean" ? { shareAgentCount } : {}),
  };
}
