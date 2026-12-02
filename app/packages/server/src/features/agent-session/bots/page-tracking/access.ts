/**
 * How a tracked page is read, in the Owner's order:
 *
 * 0. the host-owned public page reader (no credentials, public IPv4, existing limits). A page that
 *    reads cleanly stops here; nothing signed-in is involved.
 * 1. when the page is not publicly readable: an existing Bots connection that covers it, through the
 *    existing connection read path and its approvals.
 * 2. otherwise the Bot's own granted browser profile, where the Owner has signed in (view only:
 *    navigate and read, never click or type).
 * 3. otherwise "Needs sign-in": the check stops. The Owner signs in themselves (the existing browser
 *    help request); nothing is retried with guessed credentials and nothing is stored.
 *
 * This module holds no secret and no network code: every route is an injected port owned by the
 * existing reader, connections and browser features.
 */
import type { SongTrackingRoute } from "@getpaseo/protocol/song-tracking";
import { looksLikeLoginWall } from "./condition.js";

export interface RoutePage {
  url: string;
  text: string;
}
export type RouteAttempt =
  | { kind: "text"; page: RoutePage }
  /** This route has no access to the page (no connection covers it, no browser grant, signed out). */
  | { kind: "none" }
  /** The route reached a sign-in page. */
  | { kind: "needs_sign_in" }
  /** A failure with a diagnostic code. `counts: false` for waits that are not the page's fault. */
  | { kind: "error"; code: string; counts: boolean };

export interface AccessPorts {
  readPublic(botId: string, url: string, signal: AbortSignal): Promise<RoutePage>;
  readConnection?(botId: string, url: string, signal: AbortSignal): Promise<RouteAttempt>;
  readBrowser?(botId: string, url: string, signal: AbortSignal): Promise<RouteAttempt>;
}

export type TrackedRead =
  | { kind: "text"; route: SongTrackingRoute; page: RoutePage }
  | { kind: "needs_sign_in"; route: SongTrackingRoute | null }
  | { kind: "error"; code: string; counts: boolean };

/** Public failures that mean "this page needs something more", not "the host refused". */
const ESCALATE = new Set(["SONG_RESEARCH_UNAVAILABLE", "SONG_RESEARCH_EMPTY_SOURCE"]);

function publicFailure(error: unknown): string {
  const code = (error as { code?: unknown })?.code;
  return typeof code === "string" && /^SONG_[A-Z_]+$/.test(code)
    ? code
    : "SONG_RESEARCH_UNAVAILABLE";
}

export async function readTrackedPage(
  ports: AccessPorts,
  tracking: { botId: string; url: string; signedInRead: boolean },
  signal: AbortSignal,
): Promise<TrackedRead> {
  let wall = false;
  let publicCode: string | null = null;
  if (!tracking.signedInRead) {
    try {
      const page = await ports.readPublic(tracking.botId, tracking.url, signal);
      if (!looksLikeLoginWall(page.text, tracking.url, page.url))
        return { kind: "text", route: "public", page };
      wall = true;
    } catch (error) {
      publicCode = publicFailure(error);
      // The host's own refusals (bad address, no network authority, too big, cancelled) are not
      // pages to look at with a browser.
      if (!ESCALATE.has(publicCode)) return { kind: "error", code: publicCode, counts: true };
    }
  }
  const routes: Array<[SongTrackingRoute, AccessPorts["readConnection"]]> = [
    ["connection", ports.readConnection],
    ["browser", ports.readBrowser],
  ];
  for (const [route, read] of routes) {
    if (!read) continue;
    const attempt = await read(tracking.botId, tracking.url, signal);
    if (attempt.kind === "none") continue;
    if (attempt.kind === "error") return attempt;
    if (attempt.kind === "needs_sign_in") return { kind: "needs_sign_in", route };
    if (looksLikeLoginWall(attempt.page.text, tracking.url, attempt.page.url))
      return { kind: "needs_sign_in", route };
    return { kind: "text", route, page: attempt.page };
  }
  // Neither a connection nor the Bot's browser could read it.
  if (wall || tracking.signedInRead) return { kind: "needs_sign_in", route: null };
  return { kind: "error", code: publicCode ?? "SONG_RESEARCH_UNAVAILABLE", counts: true };
}
