import type { PreviewOffer } from "@amble/protocol/client-preview";
import type { StreamGrant } from "@amble/protocol/remote-desktop";
import { StreamRelayDenialSchema, StreamRelayLeaseSchema } from "@amble/protocol/stream-relay";
import { z } from "zod";
import {
  openPreviewChannel,
  type PreviewRoute,
} from "../../mobile-viewer/client-preview/transport.js";
import { exchange } from "../../../daemon/encrypted-relay.js";

/**
 * Private viewer relay transport for remote-desktop streaming.
 *
 * Reuses the existing E2EE preview channel (local, LAN-direct, or relay) and
 * the paired-device credential: `amble.stream.*` messages travel inside the
 * same authenticated, encrypted channel as `amble.preview.*`. No second trust
 * system, no new socket type, no public host exposure. Grants and denial
 * codes are the Phase A shapes (`remote-desktop.ts`); media itself is owned
 * by the Phase A `StreamEngineHost` behind the relay host.
 */
export async function streamRequest(
  offer: PreviewOffer | PreviewRoute,
  input: unknown,
  signal?: AbortSignal,
): Promise<unknown> {
  const { channel } = await openPreviewChannel(offer, signal);
  try {
    return await exchange(channel, input);
  } finally {
    channel.close();
  }
}

function throwIfDenied(response: unknown): void {
  const denial = StreamRelayDenialSchema.safeParse(response);
  if (denial.success) throw new Error(denial.data.code);
}

export async function openStreamLease(
  offer: PreviewOffer | PreviewRoute,
  input: { credential: string; sourceId: string; grant: StreamGrant },
  signal?: AbortSignal,
): Promise<{ token: string; expiresAt: number; route: PreviewRoute }> {
  const { channel, route } = await openPreviewChannel(offer, signal);
  try {
    const response = await exchange(channel, { type: "amble.stream.open", ...input });
    throwIfDenied(response);
    const lease = StreamRelayLeaseSchema.parse(response);
    return { token: lease.token, expiresAt: lease.expiresAt, route };
  } finally {
    channel.close();
  }
}

export async function streamLeaseStatus(
  route: PreviewRoute,
  input: { credential: string; token: string },
  signal?: AbortSignal,
): Promise<boolean> {
  const response = await streamRequest(route, { type: "amble.stream.status", ...input }, signal);
  throwIfDenied(response);
  return z.object({ active: z.literal(true) }).parse(response).active;
}

export async function closeStreamLease(
  route: PreviewRoute,
  input: { credential: string; token: string },
  signal?: AbortSignal,
): Promise<void> {
  const response = await streamRequest(route, { type: "amble.stream.close", ...input }, signal);
  throwIfDenied(response);
}
