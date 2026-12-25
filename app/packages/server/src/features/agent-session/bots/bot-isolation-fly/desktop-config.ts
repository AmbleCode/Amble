import { FLY_BOTS_ENV, readFlyBotsConfig } from "./config.js";
import type { FlyBotsConfig } from "./types.js";

export const FLY_DESKTOP_ENV = {
  /** Digest-pinned desktop image; separate from the chat-bot image. */
  image: "AMBLE_FLY_BOT_DESKTOP_IMAGE",
} as const;

const PINNED_IMAGE = /^registry\.fly\.io\/[a-z0-9-]+@sha256:[0-9a-f]{64}$/u;

export type FlyDesktopConfigResult =
  | { ok: true; config: FlyBotsConfig; accessToken: string }
  | { ok: false; reason: "NO_RUNTIME"; detail: string };

/** Same Fly organization, region, secret and token as bot compute; only the image differs. */
export function readFlyDesktopConfig(
  env: Readonly<Record<string, string | undefined>>,
): FlyDesktopConfigResult {
  const image = env[FLY_DESKTOP_ENV.image]?.trim();
  if (!image) {
    return { ok: false, reason: "NO_RUNTIME", detail: `Not configured: ${FLY_DESKTOP_ENV.image}` };
  }
  if (!PINNED_IMAGE.test(image)) {
    return {
      ok: false,
      reason: "NO_RUNTIME",
      detail: `Invalid value for ${FLY_DESKTOP_ENV.image}`,
    };
  }
  // Reuse the bot validation by substituting the chat-bot image variable (not otherwise needed).
  const base = readFlyBotsConfig({ ...env, [FLY_BOTS_ENV.image]: image });
  if (!base.ok) return base;
  return { ok: true, accessToken: base.accessToken, config: base.config };
}
