import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Per-bot desktop access: derived, never stored. The desktop agent receives only its own
 * derived token (as an env value) and verifies requests with it; the host holds the secret.
 * Domain-separated from the chat bot token so one cannot stand in for the other.
 */
export function desktopAccessToken(
  secret: string,
  organizationSlug: string,
  botId: string,
): string {
  return createHmac("sha256", secret)
    .update(`desktop-token\u0000${organizationSlug}\u0000${botId}`)
    .digest("base64url");
}

function takeoverSignature(desktopToken: string, botId: string, expiresAtMs: number): string {
  return createHmac("sha256", desktopToken)
    .update(`takeover\u0000${botId}\u0000${expiresAtMs}`)
    .digest("base64url");
}

/** Short-lived, bot-scoped browser takeover token: `<expiresAtMs>.<signature>`. */
export function mintTakeoverToken(
  desktopToken: string,
  botId: string,
  expiresAtMs: number,
): string {
  return `${expiresAtMs}.${takeoverSignature(desktopToken, botId, expiresAtMs)}`;
}

/** Mirrors the check in docker/bot-desktop/agent.mjs; kept for tests and host-side validation. */
export function verifyTakeoverToken(
  desktopToken: string,
  botId: string,
  token: string,
  nowMs: number,
): boolean {
  const [exp, signature, extra] = token.split(".");
  if (!exp || !signature || extra !== undefined || !/^\d{1,16}$/u.test(exp)) return false;
  const expiresAtMs = Number(exp);
  if (expiresAtMs <= nowMs) return false;
  const expected = Buffer.from(takeoverSignature(desktopToken, botId, expiresAtMs));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
