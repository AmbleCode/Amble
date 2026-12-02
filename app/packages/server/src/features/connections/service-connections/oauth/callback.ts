import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";

/** Parse only the exact local redirect and a single, constant-time-checked state. */
export function parseOAuthCallback(
  request: IncomingMessage,
  redirectUri: string,
  state: string,
): URL | null {
  if (
    request.method !== "GET" ||
    !redirectUri ||
    !request.url?.startsWith("/") ||
    request.url.length > 8192
  )
    return null;
  try {
    const expectedUrl = new URL(redirectUri);
    if (request.headers.host !== expectedUrl.host) return null;
    const url = new URL(request.url, redirectUri);
    if (
      url.origin !== expectedUrl.origin ||
      url.pathname !== "/oauth/callback" ||
      url.searchParams.getAll("state").length !== 1
    )
      return null;
    const expected = Buffer.from(state);
    const received = Buffer.from(url.searchParams.get("state") ?? "");
    return received.length === expected.length && timingSafeEqual(received, expected) ? url : null;
  } catch {
    return null;
  }
}
