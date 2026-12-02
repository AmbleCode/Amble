// Media relay signaling RPC (Amble-owned).
// Amble-owned protocol additions.
// messages.ts imports these and adds them to its unions.
import { z } from "zod";

// Media relay (Cloudflare Calls) signaling. Gated on `features.mediaRelay`;
export const MediaRelayGetConfigRequestMessageSchema = z.object({
  type: z.literal("media.relay.get_config.request"),
  requestId: z.string(),
});
export const MediaRelaySessionRequestMessageSchema = z.object({
  type: z.literal("media.relay.session.request"),
  requestId: z.string(),
  /** First exchange omits sessionId (Calls /sessions/new); renegotiation includes it. */
  sessionId: z.string().optional(),
  /** The app's SDP offer (or answer for the answerer leg). */
  sdp: z.string().optional(),
});
export const MediaRelayTrickleRequestMessageSchema = z.object({
  type: z.literal("media.relay.trickle.request"),
  requestId: z.string(),
  sessionId: z.string(),
  /** Serialized RTCIceCandidate JSON (candidate / sdpMid / sdpMLineIndex). */
  candidate: z.string(),
});
export const MediaRelayCloseRequestMessageSchema = z.object({
  type: z.literal("media.relay.close.request"),
  requestId: z.string(),
});
