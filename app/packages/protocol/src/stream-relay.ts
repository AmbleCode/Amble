import { z } from "zod";
import {
  StreamDenialCodeSchema,
  StreamGrantSchema,
  StreamInputEventSchema,
  StreamSignalSchema,
  StreamSourceIdSchema,
} from "./remote-desktop.js";

/**
 * Private viewer relay admission for remote-desktop streaming.
 *
 * Consumes the Phase A contract (`remote-desktop.ts`): source ids, grants,
 * and denial codes are Phase A shapes, reused here unchanged. These
 * `amble.stream.*` messages travel inside the already-E2EE preview channel
 * (relay, LAN, or direct), so no `messages.ts` wire change is needed: old
 * apps and old daemons never see these `type` values.
 *
 * Two admission doors, one session authority: LAN/Electron clients use the
 * main-protocol `stream.session.*` RPCs while remote mobile/desktop clients
 * join over this relay. Both doors authenticate the same paired device,
 * check the same per-source grants, open sessions on the same
 * `StreamEngineHost`, and revoke together. Encoder negotiation on the relay
 * door uses engine defaults (best mutual encoder, software fallback); the
 * main-protocol door carries explicit encoder prefs.
 */

export const StreamRelayOpenRequestSchema = z
  .object({
    type: z.literal("amble.stream.open"),
    credential: z.string().max(128),
    /** Opaque only. The relay never interprets it beyond equality. */
    sourceId: StreamSourceIdSchema,
    grant: StreamGrantSchema,
  })
  .strict();

export const StreamRelayConnectRequestSchema = z
  .object({
    type: z.literal("amble.stream.connect"),
    credential: z.string().max(128),
    token: z.string().max(128),
    sourceId: StreamSourceIdSchema.optional(),
  })
  .strict();

export const StreamRelayStatusRequestSchema = z
  .object({
    type: z.literal("amble.stream.status"),
    credential: z.string().max(128),
    token: z.string().max(128),
  })
  .strict();

export const StreamRelayCloseRequestSchema = z
  .object({
    type: z.literal("amble.stream.close"),
    credential: z.string().max(128),
    token: z.string().max(128),
  })
  .strict();

/**
 * Viewer -> daemon: one WebRTC signal for the leased session, on the socket
 * that already holds the lease. Revalidates credential and lease token on
 * every frame, so a revoked device cannot keep signaling.
 */
export const StreamRelaySignalRequestSchema = z
  .object({
    type: z.literal("amble.stream.signal"),
    credential: z.string().max(128),
    token: z.string().max(128),
    signal: StreamSignalSchema,
  })
  .strict();

/**
 * Viewer -> daemon: one control event for the leased session.
 *
 * The app-only door had no input message, so a browser could watch a shared app
 * but not touch it. The grant comes from the lease, never from the frame: a
 * `view` lease is refused here, so a client cannot upgrade itself by asking.
 */
export const StreamRelayInputRequestSchema = z
  .object({
    type: z.literal("amble.stream.input"),
    credential: z.string().max(128),
    token: z.string().max(128),
    event: StreamInputEventSchema,
  })
  .strict();

/** Daemon -> viewer: the host's offer or ICE candidates. No credentials. */
export const StreamRelaySignalMessageSchema = z
  .object({
    type: z.literal("amble.stream.signal"),
    signal: StreamSignalSchema,
  })
  .strict();

export const StreamRelayRevokedSchema = z
  .object({
    type: z.literal("amble.stream.revoked"),
  })
  .strict();

export const StreamRelayLeaseSchema = z
  .object({
    token: z.string().min(1).max(128),
    expiresAt: z.number().int(),
    grant: StreamGrantSchema.optional(),
  })
  .strict();
export type StreamRelayLease = z.infer<typeof StreamRelayLeaseSchema>;

export const StreamRelayDenialSchema = z
  .object({
    type: z.literal("amble.stream.denied"),
    code: StreamDenialCodeSchema,
  })
  .strict();
export type StreamRelayDenial = z.infer<typeof StreamRelayDenialSchema>;

export const StreamRelayAdmissionSchema = z.discriminatedUnion("type", [
  StreamRelayOpenRequestSchema,
  StreamRelayConnectRequestSchema,
  StreamRelayStatusRequestSchema,
  StreamRelayCloseRequestSchema,
  StreamRelaySignalRequestSchema,
  StreamRelayInputRequestSchema,
]);
export type StreamRelayAdmission = z.infer<typeof StreamRelayAdmissionSchema>;
