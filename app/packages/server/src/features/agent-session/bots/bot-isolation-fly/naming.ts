import { createHash, createHmac } from "node:crypto";

export const FLY_BOT_APP_PREFIX = "amble-bot-";
export const FLY_BOT_VOLUME_NAME = "botdata";
export const FLY_BOT_MOUNT_PATH = "/data";

/** Stable per-bot identifier. The bot's own name or id never appears in a Fly resource name. */
export function botHash(organizationSlug: string, botId: string): string {
  return createHash("sha256")
    .update(`${organizationSlug}\u0000${botId}`)
    .digest("hex")
    .slice(0, 16);
}

export function appNameFor(organizationSlug: string, botId: string): string {
  return `${FLY_BOT_APP_PREFIX}${botHash(organizationSlug, botId)}`;
}

export function machineNameFor(organizationSlug: string, botId: string): string {
  return `m-${botHash(organizationSlug, botId)}`;
}

/** Per-bot access token, derived so nothing needs persisting. */
export function botAccessToken(
  secret: string,
  organizationSlug: string,
  botId: string,
  /**
   * Random value fixed when a machine is created and kept in its metadata, so a reset or a
   * replacement invalidates the previous machine's token without rotating the secret.
   * Omitted gives the earlier derivation.
   */
  nonce?: string,
): string {
  return createHmac("sha256", secret)
    .update(`bot-token\u0000${organizationSlug}\u0000${botId}${nonce ? `\u0000${nonce}` : ""}`)
    .digest("base64url");
}
