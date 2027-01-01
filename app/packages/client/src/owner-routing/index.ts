import { fromAmbleWire } from "@getpaseo/protocol/amble-wire-names";
import { isOwnerLanOffer } from "@getpaseo/protocol/lyre-wire-names";
import {
  AuthenticatedOwnerLanOfferSchema,
  OwnerReadySchema,
  OwnerOverlayOfferSchema,
  isSharedRangeOverlayAddress,
  type AuthenticatedOwnerLanOffer,
  RemoteOfferSchema,
  type OwnerOverlayOffer,
  type RemoteOffer,
} from "@getpaseo/protocol/remote-access";
import type { OwnerConnectionOffer } from "@getpaseo/protocol/owner-lan";
import { ServerInfoStatusPayloadSchema } from "@getpaseo/protocol/messages";
import { openDiscoveredDirectChannel, type OwnerHostDiscovery } from "./discovered-channel.js";
import { DIRECT_PREFERENCE_MS, RELAY_HEAD_START_MS, preferDirectRoute } from "./route-race.js";
import {
  reportRouteTiming,
  routeNow,
  timeRoute,
  type OwnerRouteStage,
  type OwnerRouteTimingObserver,
} from "./timing.js";

export interface OwnerTransportRoute {
  type: "directTcp" | "relay";
  endpoint: string;
}

export { watchOwnerRouteUpgrade } from "./route-upgrade.js";

export type { OwnerHostDiscovery } from "./discovered-channel.js";
export type { OwnerRouteStage, OwnerRouteOutcome, OwnerRouteTimingObserver } from "./timing.js";

export function ownerTransportRoute(offer: OwnerConnectionOffer): OwnerTransportRoute {
  return "kind" in offer
    ? { type: "directTcp", endpoint: `${offer.endpoint.address}:${offer.endpoint.port}` }
    : { type: "relay", endpoint: offer.relayEndpoint };
}

/** Share bounded discovery between host connections; no listener or timer survives a scan. */
export function sharedOwnerDiscovery(discover: () => Promise<unknown>): () => Promise<unknown> {
  let pending: Promise<unknown> | undefined;
  let cached: unknown;
  let expires = 0;
  return () => {
    if (pending) return pending;
    if (Date.now() < expires) return Promise.resolve(cached);
    pending = discover()
      .then((value) => {
        cached = value;
        expires = Date.now() + 30_000;
        return value;
      })
      .finally(() => {
        pending = undefined;
      });
    return pending;
  };
}

function isEncryptionUpgradeRequired(error: unknown): boolean {
  return error instanceof Error && error.message === "E2EE_UPDATE_REQUIRED";
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new Error("OWNER_CONNECTION_CLOSED");
}

/**
 * Bound one learned direct attempt so a stale overlay address cannot consume the
 * client's whole connection deadline; a late opener closes on completion.
 */
async function openWithinDeadline<T>(
  open: (signal: AbortSignal) => Promise<T>,
  signal: AbortSignal | undefined,
  deadlineMs: number,
): Promise<T> {
  if (signal?.aborted) throw new Error("OWNER_CONNECTION_CLOSED");
  const direct = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel = () => {};
  try {
    const interrupted = new Promise<never>((_resolve, reject) => {
      cancel = () => {
        reject(new Error("OWNER_CONNECTION_CLOSED"));
        direct.abort();
      };
      signal?.addEventListener("abort", cancel, { once: true });
      timer = setTimeout(cancel, deadlineMs);
    });
    return await Promise.race([open(direct.signal), interrupted]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}

/**
 * Try the authenticated overlay route when one was learned. A substituted record
 * fails closed before networking; an unreachable host or expired deadline returns
 * null so the caller continues with discovery and the saved relay.
 */
async function openLearnedOverlay<T extends { close(): void }>(
  record: SavedOwnerRoute,
  report: (
    offer: OwnerConnectionOffer,
    current?: AbortSignal,
  ) => Promise<{ channel: T; offer: OwnerConnectionOffer }>,
  signal?: AbortSignal,
  timing?: OwnerRouteTimingObserver,
): Promise<{ channel: T; offer: OwnerConnectionOffer } | null> {
  if (!record.overlayOffer) {
    reportRouteTiming(timing, "learned_overlay", "skipped", routeNow());
    return null;
  }
  const overlay = pinnedOverlay(record.overlayOffer, record.offer);
  try {
    return await timeRoute(timing, "learned_overlay", signal, () =>
      openWithinDeadline((current) => report(overlay, current), signal, 1500),
    );
  } catch (error) {
    if (signal?.aborted) throw new Error("OWNER_CONNECTION_CLOSED", { cause: error });
    if (isEncryptionUpgradeRequired(error)) throw error;
    return null;
  }
}

/** Try a host-advertised LAN endpoint without relying on multicast discovery. */
async function openLearnedLan<T extends { close(): void }>(
  record: SavedOwnerRoute,
  report: (
    offer: OwnerConnectionOffer,
    current?: AbortSignal,
  ) => Promise<{ channel: T; offer: OwnerConnectionOffer }>,
  signal?: AbortSignal,
  timing?: OwnerRouteTimingObserver,
): Promise<{ channel: T; offer: OwnerConnectionOffer } | null> {
  if (!record.lanOffer) {
    reportRouteTiming(timing, "learned_lan", "skipped", routeNow());
    return null;
  }
  const lan = authenticatedOwnerLanOffer(record.lanOffer, record.offer);
  try {
    return await timeRoute(timing, "learned_lan", signal, () =>
      openWithinDeadline((current) => report(lan, current), signal, 1500),
    );
  } catch (error) {
    if (signal?.aborted) throw new Error("OWNER_CONNECTION_CLOSED", { cause: error });
    if (isEncryptionUpgradeRequired(error)) throw error;
    return null;
  }
}

/** An enrolled Nearby endpoint may have changed while its learned relay still works. */
async function finishSavedOwnerChannel<T extends { close(): void }>(
  result: { channel: T; offer: OwnerConnectionOffer; close(): void },
  open: (offer: OwnerConnectionOffer, signal?: AbortSignal) => Promise<T>,
  discover: OwnerHostDiscovery,
  signal?: AbortSignal,
  selected?: (route: OwnerTransportRoute) => void,
  timing?: OwnerRouteTimingObserver,
): Promise<T> {
  if ("kind" in result.offer) {
    selected?.(ownerTransportRoute(result.offer));
    reportRouteTiming(timing, "winner_selection", "success", routeNow());
    return result.channel;
  }
  // The relay is authenticated but has not received a credential. Keep it open
  // while discovery tests the current LAN address against the saved host pin.
  try {
    const selectedChannel = await openRoutes(
      { offer: result.offer },
      (candidate, current) =>
        "kind" in candidate ? open(candidate, current) : Promise.resolve(result.channel),
      discover,
      signal,
      selected,
      timing,
      { headStartMs: DIRECT_PREFERENCE_MS, graceMs: 0 },
    );
    if (selectedChannel !== result.channel) result.close();
    return selectedChannel;
  } catch (error) {
    result.close();
    throw error;
  }
}

/** Discovery supplies addresses only. Every handshake uses the already saved host pin. */
export function openDiscoveredOwnerChannel<T extends { close(): void }>(
  record: SavedOwnerRoute,
  open: (offer: OwnerConnectionOffer, signal?: AbortSignal) => Promise<T>,
  discover: OwnerHostDiscovery,
  signal?: AbortSignal,
  selected?: (route: OwnerTransportRoute) => void,
  timing?: OwnerRouteTimingObserver,
): Promise<T> {
  return openRoutes(record, open, discover, signal, selected, timing, {
    headStartMs: RELAY_HEAD_START_MS,
    graceMs: DIRECT_PREFERENCE_MS,
  });
}

/** Learned LAN, then learned overlay, then whatever the scan finds. */
async function openNearbyRoute<T extends { close(): void }>(
  record: SavedOwnerRoute,
  open: (offer: OwnerConnectionOffer, signal?: AbortSignal) => Promise<T>,
  report: (
    offer: OwnerConnectionOffer,
    current?: AbortSignal,
  ) => Promise<{ channel: T; offer: OwnerConnectionOffer }>,
  discover: OwnerHostDiscovery,
  signal: AbortSignal,
  timing?: OwnerRouteTimingObserver,
): Promise<{ channel: T; offer: OwnerConnectionOffer } | null> {
  throwIfAborted(signal);
  const learnedLan = await openLearnedLan(record, report, signal, timing);
  throwIfAborted(signal);
  if (learnedLan) return learnedLan;
  const learned = await openLearnedOverlay(record, report, signal, timing);
  // Re-check after suspension: an abort during the overlay attempt must not be
  // lost before the discovery attempt registers its listener.
  throwIfAborted(signal);
  if (learned) return learned;
  const direct = await openDiscoveredDirectChannel(record.offer, open, discover, signal, timing);
  if (signal.aborted) {
    direct?.channel.close();
    throw new Error("OWNER_CONNECTION_CLOSED");
  }
  return direct;
}

async function openRoutes<T extends { close(): void }>(
  record: SavedOwnerRoute,
  open: (offer: OwnerConnectionOffer, signal?: AbortSignal) => Promise<T>,
  discover: OwnerHostDiscovery,
  signal: AbortSignal | undefined,
  selected: ((route: OwnerTransportRoute) => void) | undefined,
  timing: OwnerRouteTimingObserver | undefined,
  hedge: { headStartMs: number; graceMs: number },
): Promise<T> {
  const report = async (offer: OwnerConnectionOffer, current?: AbortSignal) => {
    if (current?.aborted) throw new Error("OWNER_CONNECTION_CLOSED");
    const channel = await open(offer, current);
    if (current?.aborted) {
      channel.close();
      throw new Error("OWNER_CONNECTION_CLOSED");
    }
    return { channel, offer };
  };
  if ("kind" in record.offer) {
    const result = await openSavedOwnerChannel(
      record,
      async (offer, current) => {
        const opened = await report(offer, current);
        return { ...opened, close: () => opened.channel.close() };
      },
      signal,
      timing,
    );
    return finishSavedOwnerChannel(result, open, discover, signal, selected, timing);
  }
  throwIfAborted(signal);
  const result = await preferDirectRoute({
    direct: (current) => openNearbyRoute(record, open, report, discover, current, timing),
    relay: (current) =>
      timeRoute(timing, "relay_ready", current, () => report(record.offer, current)),
    signal,
    ...hedge,
  });
  selected?.(ownerTransportRoute(result.offer));
  reportRouteTiming(timing, "winner_selection", "success", routeNow());
  return result.channel;
}

export interface SavedOwnerRoute {
  offer: OwnerConnectionOffer;
  relayOffer?: RemoteOffer;
  lanOffer?: AuthenticatedOwnerLanOffer;
  overlayOffer?: OwnerOverlayOffer;
}

/** Check a direct route with the saved host pin, without sending an admission credential. */
export async function probeOwnerDirectRoute(
  record: SavedOwnerRoute,
  open: (offer: OwnerConnectionOffer, signal?: AbortSignal) => Promise<{ close(): void }>,
  discover: OwnerHostDiscovery,
  signal: AbortSignal,
): Promise<OwnerConnectionOffer | null> {
  const relay = "kind" in record.offer ? record.relayOffer : record.offer;
  if (!relay || signal.aborted) return null;
  const routes = {
    ...record,
    offer: pinnedRelay(relay, record.offer),
    lanOffer:
      record.lanOffer ??
      ("kind" in record.offer && isOwnerLanOffer(record.offer) ? record.offer : undefined),
  };
  try {
    const candidate = await openDiscoveredOwnerChannel(
      routes,
      async (offer, current) => {
        if (!("kind" in offer)) throw new Error("OWNER_DIRECT_UNAVAILABLE");
        const channel = await open(offer, current);
        return { offer, close: () => channel.close() };
      },
      discover,
      signal,
    );
    candidate.close();
    return signal.aborted ? null : candidate.offer;
  } catch (error) {
    if (signal.aborted) return null;
    if (error instanceof Error && error.message === "OWNER_DIRECT_UNAVAILABLE") return null;
    throw error;
  }
}

export function authenticatedOwnerLanOffer(
  raw: unknown,
  identity: OwnerConnectionOffer,
): AuthenticatedOwnerLanOffer {
  const parsed = AuthenticatedOwnerLanOfferSchema.safeParse(raw);
  if (
    !parsed.success ||
    parsed.data.serverId !== identity.serverId ||
    parsed.data.daemonPublicKeyB64 !== identity.daemonPublicKeyB64
  )
    throw new Error("OWNER_IDENTITY_DENIED");
  return parsed.data;
}

function serverInfoFromSessionMessage(raw: unknown) {
  if (typeof raw !== "string") return undefined;
  let frame: unknown;
  try {
    frame = fromAmbleWire(JSON.parse(raw));
  } catch {
    return undefined;
  }
  if (!frame || typeof frame !== "object") return undefined;
  const envelope = frame as { type?: unknown; message?: unknown };
  if (envelope.type !== "session" || !envelope.message || typeof envelope.message !== "object")
    return undefined;
  const message = envelope.message as { type?: unknown; payload?: unknown };
  if (message.type !== "status") return undefined;
  const parsed = ServerInfoStatusPayloadSchema.safeParse(message.payload);
  if (!parsed.success || parsed.data.status !== "server_info") return undefined;
  return parsed.data;
}

/** Call only with a ready response received over the saved host's encrypted channel. */
export function ownerLanOfferFromSessionMessage(
  raw: unknown,
  identity: OwnerConnectionOffer,
): AuthenticatedOwnerLanOffer | null | undefined {
  const lanOffer = serverInfoFromSessionMessage(raw)?.authenticatedLanOffer;
  return lanOffer == null ? lanOffer : authenticatedOwnerLanOffer(lanOffer, identity);
}

/**
 * The overlay route inside authenticated server_info (ADR-0323): `null` withdraws it,
 * `undefined` (older host or another message) leaves the saved route alone.
 */
export function ownerOverlayOfferFromSessionMessage(
  raw: unknown,
  identity: OwnerConnectionOffer,
): OwnerOverlayOffer | null | undefined {
  const overlay = serverInfoFromSessionMessage(raw)?.authenticatedOverlayOffer;
  return overlay == null ? overlay : pinnedOverlay(overlay, identity);
}

function pinnedOverlay(raw: unknown, identity: OwnerConnectionOffer): OwnerOverlayOffer {
  const parsed = OwnerOverlayOfferSchema.safeParse(raw);
  if (
    !parsed.success ||
    parsed.data.serverId !== identity.serverId ||
    parsed.data.daemonPublicKeyB64 !== identity.daemonPublicKeyB64
  )
    throw new Error("OWNER_IDENTITY_DENIED");
  return parsed.data;
}

/**
 * Admission refusals that are not a pairing verdict. They keep their own code so the
 * client retries without asking the person to pair again.
 */
const TRANSIENT_ADMISSION_REFUSALS: ReadonlySet<string> = new Set([
  "OWNER_ADMISSION_UNAVAILABLE",
  "ACCOUNT_CLIENT_LIMIT",
]);

/** Every other answer that is not ready stays the denial earlier hosts send for all of them. */
function notReady(raw: unknown): Error {
  const frame = raw as { type?: unknown; code?: unknown } | null | undefined;
  const code = frame?.type === "lyre.identity.denied" ? frame.code : undefined;
  return new Error(
    typeof code === "string" && TRANSIENT_ADMISSION_REFUSALS.has(code)
      ? code
      : "OWNER_ADMISSION_DENIED",
  );
}

/** Call only with a ready response received over the saved host's encrypted channel. */
export function ownerOverlayOfferFromReady(
  raw: unknown,
  identity: OwnerConnectionOffer,
): OwnerOverlayOffer | null | undefined {
  const parsed = OwnerReadySchema.safeParse(raw);
  if (!parsed.success) throw notReady(raw);
  const overlay = parsed.data.overlayOffer;
  if (overlay == null) return overlay;
  // Hosts send a private VPN route only in server_info (ADR-0323), never in this message.
  if (!isSharedRangeOverlayAddress(overlay.endpoint.address))
    throw new Error("OWNER_ADMISSION_DENIED");
  return pinnedOverlay(overlay, identity);
}

/** Checks that a learned overlay route, from either message, belongs to this saved host. */
export function assertOwnerOverlayOfferIdentity(
  overlay: OwnerOverlayOffer | null,
  identity: OwnerConnectionOffer,
): void {
  if (overlay) pinnedOverlay(overlay, identity);
}

function pinnedRelay(raw: unknown, identity: OwnerConnectionOffer): RemoteOffer {
  const parsed = RemoteOfferSchema.safeParse(raw);
  if (
    !parsed.success ||
    parsed.data.serverId !== identity.serverId ||
    parsed.data.daemonPublicKeyB64 !== identity.daemonPublicKeyB64
  )
    throw new Error("OWNER_IDENTITY_DENIED");
  return parsed.data;
}

/** Call only with a ready response received over the saved host's encrypted channel. */
export function ownerRelayOfferFromReady(
  raw: unknown,
  identity: OwnerConnectionOffer,
): RemoteOffer | null | undefined {
  const parsed = OwnerReadySchema.safeParse(raw);
  if (!parsed.success) throw notReady(raw);
  return parsed.data.relayOffer == null
    ? parsed.data.relayOffer
    : pinnedRelay(parsed.data.relayOffer, identity);
}

/** Close a channel that resolves after its attempt was cancelled or timed out. */
function closingLate<T extends { close(): void }>(open: (signal: AbortSignal) => Promise<T>) {
  return async (signal: AbortSignal): Promise<T> => {
    const channel = await open(signal);
    if (signal.aborted) {
      channel.close();
      throw new Error("OWNER_CONNECTION_CLOSED");
    }
    return channel;
  };
}

function assertRouteFallbackAllowed(
  error: unknown,
  signal: AbortSignal | undefined,
  canFallback = true,
): void {
  if (signal?.aborted) throw new Error("OWNER_CONNECTION_CLOSED", { cause: error });
  if (isEncryptionUpgradeRequired(error)) throw error;
  if (!canFallback) throw error;
}

/**
 * Select an encrypted route before sending any credential. Nearby stays preferred;
 * a learned overlay direct route is tried next, then the saved relay. Admission
 * never falls back.
 */
export async function openSavedOwnerChannel<T extends { close(): void }>(
  record: SavedOwnerRoute,
  open: (offer: OwnerConnectionOffer, signal?: AbortSignal) => Promise<T>,
  signal?: AbortSignal,
  timing?: OwnerRouteTimingObserver,
): Promise<T> {
  throwIfAborted(signal);
  const select = async (stage: OwnerRouteStage, operation: () => Promise<T>): Promise<T> => {
    const channel = await timeRoute(timing, stage, signal, operation);
    reportRouteTiming(timing, "winner_selection", "success", routeNow());
    return channel;
  };
  if (!("kind" in record.offer)) return select("relay_ready", () => open(record.offer, signal));
  const lan = record.lanOffer ? authenticatedOwnerLanOffer(record.lanOffer, record.offer) : null;
  const overlay = record.overlayOffer ? pinnedOverlay(record.overlayOffer, record.offer) : null;
  if (record.relayOffer || lan || overlay) {
    const relay = record.relayOffer ? pinnedRelay(record.relayOffer, record.offer) : null;
    try {
      return await select("saved_direct", () =>
        openWithinDeadline(
          closingLate((current) => open(record.offer, current)),
          signal,
          1500,
        ),
      );
    } catch (error) {
      assertRouteFallbackAllowed(error, signal);
    }
    if (lan && ownerTransportRoute(lan).endpoint !== ownerTransportRoute(record.offer).endpoint) {
      try {
        return await select("learned_lan", () =>
          openWithinDeadline(
            closingLate((current) => open(lan, current)),
            signal,
            1500,
          ),
        );
      } catch (error) {
        assertRouteFallbackAllowed(error, signal, Boolean(overlay || relay));
      }
    }
    if (overlay) {
      try {
        return await select("learned_overlay", () =>
          openWithinDeadline(
            closingLate((current) => open(overlay, current)),
            signal,
            1500,
          ),
        );
      } catch (error) {
        assertRouteFallbackAllowed(error, signal, Boolean(relay));
      }
    }
    if (relay) return select("relay_ready", () => open(relay, signal));
  }
  return select("saved_direct", () => open(record.offer, signal));
}
