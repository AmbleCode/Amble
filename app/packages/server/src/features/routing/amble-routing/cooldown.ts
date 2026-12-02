import type { RoutingFailureReason } from "./limit-info.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const BASE_MS: Record<RoutingFailureReason, number> = {
  authentication: 30 * MINUTE,
  usage: 15 * MINUTE,
  rate: 5 * MINUTE,
  error: MINUTE,
};
const CAP_MS: Record<RoutingFailureReason, number> = {
  authentication: 6 * HOUR,
  usage: HOUR,
  rate: HOUR,
  error: HOUR,
};

/**
 * How long to leave a connection alone after a failure that reported no reset time. Without it a
 * revoked key would be tried again at the start of every request. The wait doubles with each
 * consecutive failure and is bounded; it ends early at the first success.
 */
export function fallbackCooldownMs(reason: RoutingFailureReason, priorFailures: number): number {
  const grown = BASE_MS[reason] * 2 ** Math.min(Math.max(priorFailures, 0), 10);
  return Math.min(grown, CAP_MS[reason]);
}
