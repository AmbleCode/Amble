import { isOwnerLanOffer } from "@getpaseo/protocol/lyre-wire-names";
import { Buffer } from "buffer";
import type { DaemonTransport } from "@getpaseo/client/internal/daemon-client-transport-types";
import { exchange, type NativeChannel } from "@/utils/native-encrypted-relay";
import type { EnrollmentRecord } from "./enrollment-client";
import { requireOwnerLanEndpoint } from "@getpaseo/protocol/owner-lan";
import {
  openDiscoveredOwnerChannel,
  probeOwnerDirectRoute,
  watchOwnerRouteUpgrade,
  type OwnerTransportRoute,
  ownerLanOfferFromSessionMessage,
  ownerOverlayOfferFromReady,
  ownerOverlayOfferFromSessionMessage,
  ownerRelayOfferFromReady,
  type OwnerHostDiscovery,
} from "@getpaseo/client/internal/owner-routing";
import type { OwnerOverlayOffer, RemoteOffer } from "@getpaseo/protocol/remote-access";
import type { OwnerConnectionOffer, OwnerLanOffer } from "@getpaseo/protocol/owner-lan";
import {
  beginConnectBudget,
  disposeConnectBudget,
  endConnectStage,
  routeTimingObserver,
  startConnectStage,
  type ConnectAttemptToken,
} from "@/performance/connect-budget";

// Admitted owner messages include up to 12 MiB of prepared images (~16 MiB
// after base64). Match the encrypted channel's aggregate queue budget; its
// separate 32 MiB wire-frame limit still applies to each send.
const MAX_PENDING_BYTES = 64 * 1024 * 1024;
// Writes drain one at a time, so a screen that requests many small items in one
// tick queues them all before the first completes. The byte budget above bounds
// the payload; this count only bounds per-frame bookkeeping, so it sits well above
// any legitimate burst. A lower bound closed the connection and failed whichever
// user action (such as saving a setting) happened to be sent next.
const MAX_PENDING_FRAMES = 2048;

export function createOwnerTransport(
  serverId: string,
  deps: {
    read: (serverId: string) => Promise<EnrollmentRecord>;
    open: (
      offer: EnrollmentRecord["offer"],
      signal?: AbortSignal,
    ) => Promise<Omit<NativeChannel, "selectedOffer">>;
    saveRelayOffer?: (record: EnrollmentRecord, relay: RemoteOffer | null) => Promise<void>;
    saveLanOffer?: (record: EnrollmentRecord, lan: OwnerLanOffer | null) => Promise<void>;
    canUpgradeLanRoute?: (
      record: EnrollmentRecord,
      lan: OwnerLanOffer,
      signal: AbortSignal,
    ) => Promise<boolean>;
    saveOverlayOffer?: (
      record: EnrollmentRecord,
      overlay: OwnerOverlayOffer | null,
    ) => Promise<void>;
    expectedEndpoint?: string;
    monitorDirectRoutes?: boolean;
    discover?: (
      attempt: ConnectAttemptToken | undefined,
      ...options: Parameters<OwnerHostDiscovery>
    ) => Promise<unknown>;
  },
): DaemonTransport {
  const { read: readOwnerRecord, open: openNativeChannel } = deps;
  const discover: NonNullable<typeof deps.discover> = deps.discover ?? (async () => []);
  const messages = new Set<Parameters<DaemonTransport["onMessage"]>[0]>();
  const opens = new Set<() => void>();
  const closes = new Set<(event?: unknown) => void>();
  const errors = new Set<(event?: unknown) => void>();
  let channel: Omit<NativeChannel, "selectedOffer"> | undefined,
    closed = false,
    ready = false,
    pendingBytes = 0,
    pendingFrames = 0;
  let writes = Promise.resolve();
  const unsubscribe: (() => void)[] = [];
  const controller = new AbortController();
  const budget = beginConnectBudget(serverId);
  let route: OwnerTransportRoute | undefined;
  const close = (code = 1000) => {
    if (closed) return;
    if (!ready) {
      endConnectStage(budget, route ? "encrypted_admission" : "route_selection", "cancelled");
    }
    closed = true;
    controller.abort();
    for (const off of unsubscribe) off();
    channel?.close();
    for (const fn of closes)
      fn({ code, reason: code === 4004 ? "E2EE_UPDATE_REQUIRED" : "OWNER_CONNECTION_CLOSED" });
    disposeConnectBudget(budget);
  };
  // Preserve a bounded failure code so the UI can distinguish host-offline,
  // relay-unreachable and admission denials. Message text that is not a bounded
  // code is replaced rather than surfaced: raw provider/network detail must never
  // reach the user, and every unknown failure still fails closed.
  const failureCode = (error: unknown): string => {
    const message = error instanceof Error ? error.message : "";
    return /^[A-Z][A-Z0-9_]{2,63}$/.test(message) ? message : "PREVIEW_TRANSPORT_DISCONNECTED";
  };
  const fail = (error?: unknown) => {
    if (closed) return;
    endConnectStage(budget, route ? "encrypted_admission" : "route_selection", "failure");
    const code = failureCode(error);
    const update = code === "E2EE_UPDATE_REQUIRED";
    for (const fn of errors) fn(new Error(update ? "E2EE_UPDATE_REQUIRED" : code));
    close(update ? 4004 : 4003);
  };
  void (async () => {
    const record = await readOwnerRecord(serverId);
    requireOwnerLanEndpoint(record.offer, deps.expectedEndpoint);
    if (closed) return;
    channel = await openDiscoveredOwnerChannel(
      record,
      openNativeChannel,
      (onUpdate, signal) => discover(budget, onUpdate, signal),
      controller.signal,
      (selected) => {
        route = selected;
      },
      routeTimingObserver(budget),
    );
    endConnectStage(budget, "route_selection", "success");
    if (closed) {
      channel.close();
      return;
    }
    startConnectStage(budget, "encrypted_admission");
    const result = await exchange(channel, {
      type: "lyre.owner.admit",
      credential: record.credential,
    });
    const relayOffer = ownerRelayOfferFromReady(result, record.offer);
    const overlayOffer = ownerOverlayOfferFromReady(result, record.offer);
    endConnectStage(budget, "encrypted_admission", "success");
    if (closed) return;
    let lastLanOffer = record.lanOffer;
    const upgrade =
      route?.type === "relay" && (deps.monitorDirectRoutes || deps.canUpgradeLanRoute)
        ? watchOwnerRouteUpgrade({
            signal: controller.signal,
            failed: fail,
            check: async () => {
              const current = await readOwnerRecord(serverId);
              if (closed) return;
              if (
                current.credential !== record.credential ||
                current.principalId !== record.principalId ||
                JSON.stringify(current.offer) !== JSON.stringify(record.offer)
              )
                return;
              const lan = lastLanOffer;
              let proven: OwnerConnectionOffer | null = null;
              if (deps.canUpgradeLanRoute) {
                if (lan && (await deps.canUpgradeLanRoute(record, lan, controller.signal)))
                  proven = lan;
              } else {
                proven = await probeOwnerDirectRoute(
                  current,
                  openNativeChannel,
                  (onUpdate, signal) => discover(undefined, onUpdate, signal),
                  controller.signal,
                );
              }
              if (!proven || closed || JSON.stringify(lastLanOffer) !== JSON.stringify(lan)) return;
              const latest = await readOwnerRecord(serverId);
              if (closed || JSON.stringify(latest) !== JSON.stringify(current)) return;
              // Persist discovery's proven endpoint so the next connection uses it first.
              if ("kind" in proven && isOwnerLanOffer(proven))
                await deps.saveLanOffer?.(record, proven);
              // Drain accepted writes, then use the daemon client's normal session
              // reconnect. The saved pairing now tries the proven LAN route first.
              let draining;
              do {
                draining = writes;
                await draining;
              } while (!controller.signal.aborted && draining !== writes);
              if (!closed && JSON.stringify(lastLanOffer) === JSON.stringify(lan)) close();
            },
          })
        : undefined;
    const learnLanOffer = async (lan: OwnerLanOffer | null) => {
      const changed = JSON.stringify(lastLanOffer) !== JSON.stringify(lan ?? undefined);
      lastLanOffer = lan ?? undefined;
      await deps.saveLanOffer?.(record, lan);
      if (changed && lan && !closed) upgrade?.checkNow();
    };
    unsubscribe.push(
      channel.message((data) => {
        if (closed) return;
        try {
          const lanOffer = ownerLanOfferFromSessionMessage(data, record.offer);
          if (lanOffer !== undefined) void learnLanOffer(lanOffer).catch(fail);
          const overlayRoute = ownerOverlayOfferFromSessionMessage(data, record.offer);
          if (overlayRoute !== undefined)
            void Promise.resolve(deps.saveOverlayOffer?.(record, overlayRoute)).catch(fail);
        } catch (error) {
          fail(error);
          return;
        }
        for (const fn of messages) fn(data, typeof data !== "string");
      }),
      channel.closed((code) => close(code)),
    );
    if (relayOffer !== undefined) await deps.saveRelayOffer?.(record, relayOffer);
    if (overlayOffer !== undefined) await deps.saveOverlayOffer?.(record, overlayOffer);
    if (closed) return;
    ready = true;
    for (const fn of opens) fn();
  })().catch(fail);
  return {
    getConnectionRoute: () => (ready && !closed ? route : undefined),
    send(data) {
      if (!ready || closed || !channel) throw new Error("OWNER_CONNECTION_UNAVAILABLE");
      const size = typeof data === "string" ? Buffer.byteLength(data) : data.byteLength;
      if (size > MAX_PENDING_BYTES - pendingBytes || pendingFrames >= MAX_PENDING_FRAMES) {
        fail(new Error("OWNER_BUFFER_LIMIT"));
        throw new Error("OWNER_BUFFER_LIMIT");
      }
      // Check the budget before copying a binary attachment into the queue.
      const value = data instanceof Uint8Array ? Uint8Array.from(data).buffer : data;
      pendingBytes += size;
      pendingFrames++;
      writes = writes
        .then(async () => {
          if (!closed) await channel!.send(value);
          return undefined;
        })
        .catch(fail)
        .finally(() => {
          pendingBytes -= size;
          pendingFrames--;
        });
    },
    close: () => close(),
    onMessage(fn) {
      messages.add(fn);
      return () => {
        messages.delete(fn);
      };
    },
    onOpen(fn) {
      opens.add(fn);
      return () => {
        opens.delete(fn);
      };
    },
    onClose(fn) {
      closes.add(fn);
      return () => {
        closes.delete(fn);
      };
    },
    onError(fn) {
      errors.add(fn);
      return () => {
        errors.delete(fn);
      };
    },
  };
}
