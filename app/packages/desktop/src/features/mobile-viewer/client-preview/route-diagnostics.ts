// electron-log, not console: only these calls reach the main.log a person can send us.
import log from "electron-log/main";

/**
 * Records why a preview route was skipped. The viewer falls back from LAN to overlay to relay
 * and discards each earlier error, so a relay failure otherwise hides the real LAN cause.
 * Logs only the route name and an error code or message, never endpoints or credentials.
 */
export function logPreviewRouteSkipped(route: string, error: unknown): void {
  const detail =
    error instanceof Error ? (error.message || error.name).slice(0, 200) : "UNKNOWN_ERROR";
  log.warn("PREVIEW_ROUTE_SKIPPED", { route, detail });
}

/** Logs the routes an offer advertised, so a missing LAN endpoint is distinguishable from a failed one. */
export function logPreviewRoutesOffered(offer: {
  direct?: unknown;
  overlay?: unknown;
  relay?: unknown;
}): void {
  log.warn("PREVIEW_ROUTES_OFFERED", {
    direct: Boolean(offer.direct),
    overlay: Boolean(offer.overlay),
    relay: Boolean(offer.relay),
  });
}

/** Route outcomes that are safe to show a person. Shared with the app's failure screen. */
export type PreviewRouteOutcome =
  | "lan-not-offered"
  | "lan-failed"
  | "relay-failed"
  | "lan-closed"
  | "relay-closed";

/**
 * A disconnect that records which routes were tried. The code stays first so existing handlers
 * still read `PREVIEW_DISCONNECTED`; the app turns the outcomes into a plain explanation.
 */
export class PreviewRouteError extends Error {
  readonly outcomes: readonly PreviewRouteOutcome[];
  constructor(outcomes: readonly PreviewRouteOutcome[], options?: { cause?: unknown }) {
    super(`PREVIEW_DISCONNECTED (routes: ${outcomes.join(" ")})`, options);
    this.name = "PreviewRouteError";
    this.outcomes = outcomes;
  }
}

/**
 * A route connected but closed before the host answered. Returns the error to throw: the
 * connection case is explained, and any specific code the host sent is left as it is.
 */
export function explainClosedRoute(kind: string, error: unknown): unknown {
  logPreviewRouteSkipped(`${kind}-request`, error);
  const text = error instanceof Error ? error.message : "";
  const specific = text.match(/(?:PREVIEW|E2EE|PAIRING)_[A-Z_]+/)?.[0];
  if (kind === "local" || (specific && specific !== "PREVIEW_DISCONNECTED")) return error;
  return new PreviewRouteError([kind === "relay" ? "relay-closed" : "lan-closed"], {
    cause: error,
  });
}

/** Records a viewer that was open and then stopped, with the code the app is shown. */
export function logPreviewViewerStopped(state: string, code: string, route: string): void {
  log.warn("PREVIEW_VIEWER_STOPPED", { state, code, route });
}
