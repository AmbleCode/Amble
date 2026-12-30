import type { PreviewDirectEndpoint, PreviewOffer } from "@getpaseo/protocol/client-preview";
import { installationIdentity } from "../../pairing/client-identity/index.js";
import { performIdentityOperation } from "@getpaseo/relay/e2ee";
import type { Duplex } from "node:stream";
import {
  PREVIEW_CREDIT_WINDOW,
  PreviewDenialSchema,
  type PreviewTarget,
} from "@getpaseo/protocol/client-preview";
import { createPreviewStream } from "./credit-stream.js";
import { openEncryptedRelayChannel, exchange } from "../../../daemon/encrypted-relay.js";
import { matchingLocalSocket, openLocalPreviewChannel } from "./local-channel.js";
import { openDirectPreviewChannel } from "./direct-channel.js";
import {
  explainClosedRoute,
  logPreviewRouteSkipped,
  logPreviewRoutesOffered,
  PreviewRouteError,
  type PreviewRouteOutcome,
} from "./route-diagnostics.js";
import { z } from "zod";
export type PreviewRoute =
  | { kind: "local"; offer: PreviewOffer; socket: string }
  | {
      kind: "direct";
      offer: Extract<PreviewOffer, { version: 2 }>;
      endpoint: PreviewDirectEndpoint;
    }
  | { kind: "relay"; offer: Exclude<PreviewOffer, { version: 2 }> };
export async function openPreviewChannel(
  input: PreviewOffer | PreviewRoute,
  signal?: AbortSignal,
): Promise<{
  channel: Awaited<ReturnType<typeof openEncryptedRelayChannel>>;
  route: PreviewRoute;
}> {
  if ("kind" in input) {
    let channel;
    if (input.kind === "local")
      channel = await openLocalPreviewChannel(input.socket, input.offer, signal);
    else if (input.kind === "direct")
      channel = await openDirectPreviewChannel(input.offer, input.endpoint, signal);
    else channel = await openEncryptedRelayChannel(input.offer, signal);
    return { channel, route: input };
  }
  const offer = input;
  const local = await matchingLocalSocket(offer, undefined, signal);
  signal?.throwIfAborted();
  if (local) return openPreviewChannel({ kind: "local", offer, socket: local }, signal);
  if (!("version" in offer))
    return openRelayRoute({ kind: "relay", offer }, ["lan-not-offered"], signal);
  // Owner preview routing: physical LAN first, then the owner overlay, then the relay.
  let lastError: unknown;
  const outcomes: PreviewRouteOutcome[] = [];
  if (!offer.direct) outcomes.push("lan-not-offered");
  logPreviewRoutesOffered(offer);
  for (const [route, endpoint] of [
    ["direct", offer.direct],
    ["overlay", offer.overlay],
  ] as const) {
    if (!endpoint) continue;
    try {
      return await openPreviewChannel(
        { kind: "direct", offer: { ...offer, relay: undefined }, endpoint },
        signal,
      );
    } catch (error) {
      if (signal?.aborted || (error instanceof Error && error.message === "E2EE_UPDATE_REQUIRED"))
        throw error;
      logPreviewRouteSkipped(route, error);
      if (route === "direct") outcomes.push("lan-failed");
      lastError = error;
    }
  }
  if (!offer.relay)
    throw lastError instanceof Error ? lastError : new Error("PREVIEW_ACCESS_UNAVAILABLE");
  return openRelayRoute(
    {
      kind: "relay",
      offer: {
        serverId: offer.serverId,
        daemonPublicKeyB64: offer.daemonPublicKeyB64,
        relayEndpoint: offer.relay.endpoint,
        relayUseTls: offer.relay.useTls,
      },
    },
    outcomes,
    signal,
  );
}
/** Opens the relay as the last route; a failure reports every route tried, not only the relay. */
async function openRelayRoute(
  route: Extract<PreviewRoute, { kind: "relay" }>,
  earlier: readonly PreviewRouteOutcome[],
  signal?: AbortSignal,
) {
  try {
    return await openPreviewChannel(route, signal);
  } catch (error) {
    if (signal?.aborted) throw error;
    logPreviewRouteSkipped("relay", error);
    throw new PreviewRouteError([...earlier, "relay-failed"], { cause: error });
  }
}
export type PreviewRouteName = "local" | "lan" | "overlay" | "relay";
export function previewRouteName(route: PreviewRoute): PreviewRouteName {
  if (route.kind === "local" || route.kind === "relay") return route.kind;
  return route.endpoint === route.offer.overlay ? "overlay" : "lan";
}
/**
 * Whether a route preferred over the one in use answers now. It only completes the same pinned
 * handshake a viewer would and closes: no credential is sent and no lease is opened.
 */
export async function probePreviewRoute(
  offer: PreviewOffer,
  used: PreviewRoute,
  signal?: AbortSignal,
): Promise<boolean> {
  if (!("version" in offer)) return false;
  const name = previewRouteName(used);
  const better =
    name === "relay" ? [offer.direct, offer.overlay] : name === "overlay" ? [offer.direct] : [];
  for (const endpoint of better) {
    if (!endpoint) continue;
    try {
      const { channel } = await openPreviewChannel(
        { kind: "direct", offer: { ...offer, relay: undefined }, endpoint },
        signal,
      );
      channel.close();
      return true;
    } catch {
      if (signal?.aborted) return false;
    }
  }
  return false;
}
export async function previewRequestWithRoute(
  offer: PreviewOffer,
  input: unknown,
  signal?: AbortSignal,
) {
  const { channel, route } = await openPreviewChannel(offer, signal);
  try {
    return { response: await exchange(channel, input), route };
  } catch (error) {
    throw explainClosedRoute(route.kind, error);
  } finally {
    channel.close();
  }
}
export async function previewRequest(
  offer: PreviewOffer | PreviewRoute,
  input: unknown,
  signal?: AbortSignal,
  options?: { maxResponseChars?: number },
): Promise<unknown> {
  const body = input && typeof input === "object" ? (input as Record<string, unknown>) : undefined;
  let operation: string | undefined;
  if (body?.type === "lyre.preview.enroll") operation = "preview.enroll";
  else if (body?.type === "lyre.preview.link") operation = "preview.link";
  const key = operation ? await installationIdentity() : undefined;
  const { channel } = await openPreviewChannel(offer, signal);
  try {
    if (operation && key && body) {
      const authority = operation === "preview.enroll" ? body.code : body.credential;
      if (typeof authority !== "string") throw new Error("PAIRING_IDENTITY_DENIED");
      const host = "kind" in offer ? offer.offer.serverId : offer.serverId;
      return await performIdentityOperation(
        (value) => exchange(channel, value, options),
        key,
        host,
        operation,
        authority,
        body,
        { expectLinked: body.includeAppIcon !== true },
      );
    }
    const response = await exchange(channel, input, options);
    if (
      response &&
      typeof response === "object" &&
      "type" in response &&
      response.type === "lyre.preview.source-changed"
    )
      throw new Error("PREVIEW_SOURCE_CHANGED");
    return response;
  } finally {
    channel.close();
  }
}
const StreamReadySchema = z.object({
  ready: z.literal(true),
  flowControl: z.unknown().optional(),
  receiveWindow: z.unknown().optional(),
});
function readStreamCredit(response: unknown): boolean {
  if (
    response &&
    typeof response === "object" &&
    "type" in response &&
    response.type === "lyre.preview.source-changed"
  )
    throw new Error("PREVIEW_SOURCE_CHANGED");
  const denial = PreviewDenialSchema.safeParse(response);
  if (denial.success) throw new Error(denial.data.code);
  const ready = StreamReadySchema.safeParse(response);
  if (!ready.success) throw new Error("PREVIEW_RESPONSE_INVALID");
  if (ready.data.flowControl === undefined && ready.data.receiveWindow === undefined) return false;
  if (ready.data.flowControl !== "credit-v1" || ready.data.receiveWindow !== PREVIEW_CREDIT_WINDOW)
    throw new Error("PREVIEW_CREDIT_DENIED");
  return true;
}
export async function previewStream(
  offer: PreviewOffer | PreviewRoute,
  credential: string,
  token: string,
  onClose: (code: number) => void,
  remote?: PreviewTarget,
): Promise<Duplex> {
  let { channel, route } = await openPreviewChannel(offer);
  let credit = true;
  try {
    const request = {
      type: "lyre.preview.connect",
      credential,
      token,
      ...(remote ? { remote } : {}),
    };
    let response = await exchange(channel, {
      ...request,
      flowControl: "credit-v1",
      receiveWindow: PREVIEW_CREDIT_WINDOW,
    });
    // Pre-credit hosts can reject unknown fields. Retry the unchanged credential,
    // lease and target on the pinned route, never broadening admission or falling back to relay.
    const negotiationDenial = PreviewDenialSchema.safeParse(response);
    if (negotiationDenial.success && negotiationDenial.data.code === "PREVIEW_ACCESS_DENIED") {
      channel.close();
      ({ channel } = await openPreviewChannel(route));
      response = await exchange(channel, request);
      credit = false;
    }
    credit = readStreamCredit(response) && credit;
  } catch (error) {
    channel.close();
    throw error;
  }
  return createPreviewStream(channel, onClose, credit);
}
