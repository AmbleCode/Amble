export type OwnerRouteStage =
  | "saved_direct"
  | "learned_lan"
  | "learned_overlay"
  | "discovery_scan"
  | "discovered_handshake"
  | "relay_ready"
  | "winner_selection";
export type OwnerRouteOutcome = "success" | "failure" | "cancelled" | "skipped";
export type OwnerRouteTimingObserver = (event: {
  stage: OwnerRouteStage;
  outcome: OwnerRouteOutcome;
  durationMs: number;
}) => void;

export const routeNow = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
export function reportRouteTiming(
  observer: OwnerRouteTimingObserver | undefined,
  stage: OwnerRouteStage,
  outcome: OwnerRouteOutcome,
  started: number,
): void {
  try {
    observer?.({ stage, outcome, durationMs: Math.max(0, routeNow() - started) });
  } catch {
    // Diagnostics must never alter route selection or cleanup.
  }
}
export async function timeRoute<T>(
  observer: OwnerRouteTimingObserver | undefined,
  stage: OwnerRouteStage,
  signal: AbortSignal | undefined,
  operation: () => Promise<T>,
): Promise<T> {
  const started = routeNow();
  try {
    const value = await operation();
    reportRouteTiming(observer, stage, "success", started);
    return value;
  } catch (error) {
    reportRouteTiming(observer, stage, signal?.aborted ? "cancelled" : "failure", started);
    throw error;
  }
}
