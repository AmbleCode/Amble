/**
 * A browser push subscription travels as an ordinary push token, so a browser gets the same
 * preferences, mutes and quiet hours as a phone.
 */
export const WEB_PUSH_TOKEN_PREFIX = "webpush:";

export interface WebPushSubscription {
  endpoint: string;
  /** The browser's public key, base64url. */
  p256dh: string;
  /** The browser's authentication secret, base64url. */
  auth: string;
}

export function isWebPushToken(token: string): boolean {
  return token.startsWith(WEB_PUSH_TOKEN_PREFIX);
}

export function webPushToken(subscription: WebPushSubscription): string {
  const { endpoint, p256dh, auth } = subscription;
  return `${WEB_PUSH_TOKEN_PREFIX}${encodeURIComponent(JSON.stringify({ endpoint, p256dh, auth }))}`;
}

export function parseWebPushToken(token: string): WebPushSubscription | null {
  if (!isWebPushToken(token)) return null;
  try {
    const value = JSON.parse(
      decodeURIComponent(token.slice(WEB_PUSH_TOKEN_PREFIX.length)),
    ) as Partial<WebPushSubscription>;
    const { endpoint, p256dh, auth } = value;
    if (typeof endpoint !== "string" || typeof p256dh !== "string" || typeof auth !== "string")
      return null;
    return { endpoint, p256dh, auth };
  } catch {
    return null;
  }
}
