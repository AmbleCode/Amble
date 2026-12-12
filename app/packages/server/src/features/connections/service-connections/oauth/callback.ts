import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";

/**
 * Bounds for one provider reply. The browser sends every cookie it holds for the
 * host with the callback, and cookies ignore ports, so `localhost` carries those of
 * any other local app: Node's 16 KiB default is not enough. 64 KiB holds about
 * sixteen full 4 KiB cookies, and with eight connections at most it caps header
 * memory near 512 KiB per attempt.
 */
export const CALLBACK_MAX_HEADER_BYTES = 64 * 1024;
const CALLBACK_MAX_URL_LENGTH = 16 * 1024;
/** Providers document no fixed length for an authorization code. */
export const CALLBACK_MAX_CODE_LENGTH = 8 * 1024;

const TOO_LARGE_PAGE =
  "Amble could not read this sign-in reply because the browser sent too much data with it. " +
  "Clear this browser's cookies for this address, then reload this page. " +
  "If sign-in has timed out, start it again from Amble.";

/**
 * Answers a request Node refused before it became one, with a page a person can read.
 * Nothing from the request is echoed, and the attempt is left as it was: an unread
 * request proves no state.
 */
export function rejectUnreadableCallback(error: Error & { code?: string }, socket: Duplex): void {
  // Node reports again for each later chunk of the same oversized request.
  if (socket.writableEnded || !socket.writable) return;
  const tooLarge = error.code === "HPE_HEADER_OVERFLOW";
  const status = tooLarge ? "431 Request Header Fields Too Large" : "400 Bad Request";
  const body = tooLarge ? TOO_LARGE_PAGE : "Invalid connection callback.";
  socket.end(
    [
      `HTTP/1.1 ${status}`,
      "Content-Type: text/plain; charset=utf-8",
      `Content-Length: ${Buffer.byteLength(body)}`,
      "Cache-Control: no-store",
      "X-Content-Type-Options: nosniff",
      "Connection: close",
      "",
      body,
    ].join("\r\n"),
  );
}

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
    request.url.length > CALLBACK_MAX_URL_LENGTH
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
