import { readAmbleEnv } from "../../utils/amble-env.js";
import type { SessionInboundMessage } from "@getpaseo/protocol/messages";

/**
 * Peer coordination feature gate.
 *
 * Default OFF on every host, both sides. The source of truth is the persisted
 * daemon config `features.peerCoordination`; the `LYRE_PEER_COORDINATION=1`
 * environment variable is a test override only. Both the session handler and the
 * `server_info` advertisement read this one function, so they cannot disagree.
 *
 * COMPAT(peerCoordination): added in Amble v0.1.x staging. Remove the env override
 * after 2027-03-18 once the supported host floor ships the peer connection surface.
 */
export function isPeerCoordinationEnabled(options?: {
  env?: NodeJS.ProcessEnv;
  configEnabled?: boolean;
}): boolean {
  if (options?.configEnabled === true) return true;
  const env = options?.env ?? process.env;
  return readAmbleEnv(env, "PEER_COORDINATION") === "1";
}

const PEER_INBOUND_TYPES: ReadonlySet<SessionInboundMessage["type"]> = new Set([
  "peer.presence.get_status.request",
  "peer.connection.open.request",
  "peer.connection.accept.request",
  "peer.connection.decline.request",
  "peer.connection.remove.request",
  "peer.connection.list.request",
  "peer.audit.list.request",
  "peer.claim.acquire.request",
  "peer.claim.renew.request",
  "peer.claim.release.request",
  "peer.claim.list.request",
  "peer.claim.check_conflicts.request",
]);

export function isPeerInboundMessage(msg: SessionInboundMessage): boolean {
  return PEER_INBOUND_TYPES.has(msg.type);
}
