import { isOwnerLanOffer } from "@getpaseo/protocol/lyre-wire-names";
import { EventEmitter } from "node:events";
import { IdentityDeniedSchema } from "@getpaseo/protocol/client-identity";
import { exchange } from "../../../daemon/encrypted-relay.js";
import { openOwnerChannel } from "./owner-channel.js";
import { requireOwnerLanEndpoint } from "@getpaseo/protocol/owner-lan";
import type { TransportWebSocket } from "../../../daemon/local-transport.js";
import {
  ownerConnections,
  saveOwnerLanOffer,
  saveOwnerOverlayOffer,
  saveOwnerRelayOffer,
} from "./store.js";
import {
  openDiscoveredOwnerChannel,
  probeOwnerDirectRoute,
  watchOwnerRouteUpgrade,
  type OwnerTransportRoute,
  ownerOverlayOfferFromReady,
  ownerOverlayOfferFromSessionMessage,
  ownerLanOfferFromSessionMessage,
  ownerRelayOfferFromReady,
} from "@getpaseo/client/internal/owner-routing";
import { discoverRoutes } from "./route-discovery.js";
import { noteOwnerServerInfo } from "./preview-connection.js";

const BOUNDED_FAILURE_CODE = /^[A-Z][A-Z0-9_]{2,63}$/;

/**
 * Preserve the host's bounded verdict so a refusal keeps its exact reason.
 * Anything unbounded came from the transport rather than the host's admission,
 * so it must not read as a refused pairing.
 */
function failureReason(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  return BOUNDED_FAILURE_CODE.test(message) ? message : "PREVIEW_DISCONNECTED";
}

/** Damaged or unreadable local pairing storage is repairable here, not a host verdict. */
function ownerConnection(serverId: string) {
  try {
    return ownerConnections().find((c) => c.offer.serverId === serverId);
  } catch (error) {
    if (error instanceof Error && BOUNDED_FAILURE_CODE.test(error.message)) throw error;
    throw new Error("OWNER_REPAIR_REQUIRED", { cause: error });
  }
}

/** Main-only authenticated channel adapted to the existing LocalTransportManager socket contract. */
export function createOwnerRelaySocket(
  serverId: string,
  expectedEndpoint?: string,
): TransportWebSocket {
  const emitter = new EventEmitter();
  let state = 0;
  let route: OwnerTransportRoute | undefined;
  let channel: Awaited<ReturnType<typeof openOwnerChannel>> | null = null;
  const writes = new Set<Promise<void>>();
  let upgrade: ReturnType<typeof watchOwnerRouteUpgrade> | undefined;
  const controller = new AbortController();
  const socket: TransportWebSocket = {
    getConnectionRoute: () => (state === 1 ? route : undefined),
    get readyState() {
      return state;
    },
    once: emitter.once.bind(emitter),
    on: emitter.on.bind(emitter),
    send: (data, callback) => {
      if (!channel || state !== 1) {
        callback(new Error("OWNER_TRANSPORT_CLOSED"));
        return;
      }
      const outgoing: string | ArrayBuffer =
        typeof data === "string" ? data : Uint8Array.from(data).buffer;
      const activeChannel = channel;
      const write = (async () => {
        let failure: Error | undefined;
        try {
          await activeChannel.send(outgoing);
        } catch {
          failure = new Error("OWNER_TRANSPORT_FAILED");
        }
        callback(failure);
      })();
      writes.add(write);
      void write.then(
        () => writes.delete(write),
        () => writes.delete(write),
      );
    },
    close: () => {
      if (state === 3) return;
      state = 3;
      controller.abort();
      channel?.close();
      emitter.emit("close", 1000, "");
    },
    terminate: () => socket.close(),
  };
  void (async () => {
    const connection = ownerConnection(serverId);
    if (!connection) throw new Error("OWNER_REPAIR_REQUIRED");
    requireOwnerLanEndpoint(connection.offer, expectedEndpoint);
    const opened = await openDiscoveredOwnerChannel(
      connection,
      openOwnerChannel,
      discoverRoutes,
      controller.signal,
      (selected) => {
        route = selected;
      },
    );
    channel = opened;
    if (state === 3) {
      opened.close();
      return;
    }
    const result = await exchange(opened, {
      type: "lyre.owner.admit",
      credential: connection.credential,
    });
    const denial = IdentityDeniedSchema.safeParse(result);
    if (denial.success) throw new Error(denial.data.code);
    const relayOffer = ownerRelayOfferFromReady(result, connection.offer);
    const overlayOffer = ownerOverlayOfferFromReady(result, connection.offer);
    if (state === 3) {
      opened.close();
      return;
    }
    if (relayOffer !== undefined) saveOwnerRelayOffer(connection, relayOffer);
    if (overlayOffer !== undefined) saveOwnerOverlayOffer(connection, overlayOffer);
    opened.message((data) => {
      noteOwnerServerInfo(serverId, data);
      try {
        const lanOffer = ownerLanOfferFromSessionMessage(data, connection.offer);
        if (lanOffer !== undefined) {
          const previous = ownerConnection(serverId)?.lanOffer;
          saveOwnerLanOffer(connection, lanOffer);
          if (lanOffer && JSON.stringify(previous) !== JSON.stringify(lanOffer))
            upgrade?.checkNow();
        }
        const overlayRoute = ownerOverlayOfferFromSessionMessage(data, connection.offer);
        if (overlayRoute !== undefined) saveOwnerOverlayOffer(connection, overlayRoute);
      } catch (error) {
        if (state === 3) return;
        state = 3;
        controller.abort();
        opened.close();
        const reason = failureReason(error);
        emitter.emit("error", new Error(reason));
        emitter.emit("close", 4003, reason);
        return;
      }
      emitter.emit(
        "message",
        typeof data === "string" ? data : Buffer.from(data),
        typeof data !== "string",
      );
    });
    opened.closed((code) => {
      if (state === 3) return;
      state = 3;
      controller.abort();
      emitter.emit(
        "close",
        code,
        code === 4004 ? "E2EE_UPDATE_REQUIRED" : "OWNER_CONNECTION_CLOSED",
      );
    });
    state = 1;
    if (route?.type === "relay")
      upgrade = watchOwnerRouteUpgrade({
        signal: controller.signal,
        failed: (error) => {
          if (state !== 1) return;
          const reason = failureReason(error);
          state = 3;
          controller.abort();
          opened.close();
          emitter.emit("error", new Error(reason));
          emitter.emit("close", reason === "E2EE_UPDATE_REQUIRED" ? 4004 : 4003, reason);
        },
        check: async () => {
          const current = ownerConnection(serverId);
          if (
            !current ||
            current.credential !== connection.credential ||
            current.principalId !== connection.principalId ||
            JSON.stringify(current.offer) !== JSON.stringify(connection.offer)
          )
            return;
          const proven = await probeOwnerDirectRoute(
            current,
            openOwnerChannel,
            discoverRoutes,
            controller.signal,
          );
          if (!proven || state !== 1) return;
          const latest = ownerConnection(serverId);
          if (JSON.stringify(latest) !== JSON.stringify(current)) return;
          if ("kind" in proven && isOwnerLanOffer(proven)) saveOwnerLanOffer(current, proven);
          while (!controller.signal.aborted && writes.size) await Promise.all(writes);
          if (state === 1) socket.close();
        },
      });
    emitter.emit("open");
  })().catch((error: unknown) => {
    if (state === 3) return;
    state = 3;
    controller.abort();
    channel?.close();
    const reason = failureReason(error);
    const update = reason === "E2EE_UPDATE_REQUIRED";
    emitter.emit("error", new Error(reason));
    emitter.emit("close", update ? 4004 : 4003, reason);
  });
  return socket;
}
