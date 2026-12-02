import { WebSocket } from "ws";
import type { PaseoClientConfig } from "@getpaseo/client";
type WebSocketFactory = NonNullable<PaseoClientConfig["webSocketFactory"]>;
type WebSocketLike = ReturnType<WebSocketFactory>;
import {
  OwnerConnectionOfferSchema,
  type OwnerConnectionOffer,
} from "@getpaseo/protocol/owner-lan";
import { RemoteOfferSchema, type RemoteOffer } from "@getpaseo/protocol/remote-access";
import {
  OwnerPreviewRequestSchema,
  pinnedOwnerPreviewOffer,
} from "@getpaseo/protocol/owner-preview";
import {
  createStudioPreviewChannels,
  type StudioPreviewSocketPorts,
} from "../../../../app/src/features/app-development/app-preview/channel/index";
import type {
  HostedPreviewSession,
  HostedPreviewTransportFactory,
  HostedByteChannel,
} from "../../../../app/src/features/app-development/app-preview/contracts/index";
import { PreviewTargetSchema } from "@getpaseo/protocol/preview-target";
import { createStudioPreviewSocketTransport } from "./socket-transport";

export interface StudioPairedOwnerSessionDependencies {
  offer: OwnerConnectionOffer;
  relayOffer?: RemoteOffer;
  /** Re-read the connection owner's authenticated route before each explicit preview open. */
  readRelayOffer?(): RemoteOffer | undefined;
  /** Private selected-record reader, invoked only after explicit open and pinned encrypted owner establishment. */
  readCredential(): string | undefined | Promise<string | undefined>;
  currentAuthority(): "owner" | "developer" | "viewer" | null;
  isCurrent(): boolean;
  createHostedTransport: HostedPreviewTransportFactory;
  socketPorts?: StudioPreviewSocketPorts;
  persistentFrames?: boolean;
}
const safeFailure = (error: unknown): Error => {
  const message = error instanceof Error ? error.message : "";
  if (message === "E2EE_UPDATE_REQUIRED") return new Error(message);
  if (
    [
      "OWNER_IDENTITY_DENIED",
      "OWNER_ADMISSION_DENIED",
      "OWNER_ACCESS_DENIED",
      "PAIRING_IDENTITY_DENIED",
    ].includes(message)
  )
    return new Error("PREVIEW_ACCESS_DENIED");
  return new Error(
    [
      "PREVIEW_ACCESS_DENIED",
      "PREVIEW_ACCESS_UNAVAILABLE",
      "PREVIEW_ACCESS_REVOKED",
      "PREVIEW_DISCONNECTED",
      "PREVIEW_CONNECTION_TIMEOUT",
      "PREVIEW_SESSION_EXPIRED",
      "PREVIEW_BUFFER_LIMIT",
      "PREVIEW_SOURCE_CHANGED",
      "PREVIEW_PAID_REQUIRED",
    ].includes(message)
      ? message
      : "PREVIEW_DISCONNECTED",
  );
};
/** Node sockets for existing native encrypted routes; no globals, owner headers, IPC or passwords. */
function nodeSocketFactory(kind?: "owner-lan-v1" | "preview-lan-v1"): WebSocketFactory {
  return (url, options) =>
    new WebSocket(url, options?.protocols, {
      headers: {
        ...options?.headers,
        ...(kind ? { Origin: "lyre://native", "X-Lyre-Native-Transport": kind } : {}),
      },
      handshakeTimeout: 15_000,
      maxPayload: 32 * 1024 * 1024,
      perMessageDeflate: false,
      followRedirects: false,
    }) as unknown as WebSocketLike;
}
export function createStudioPairedOwnerSessionFactory(deps: StudioPairedOwnerSessionDependencies) {
  const parsed = OwnerConnectionOfferSchema.safeParse(deps.offer);
  const relay = deps.relayOffer ? RemoteOfferSchema.safeParse(deps.relayOffer) : null;
  if (!parsed.success || (relay && !relay.success)) throw new Error("PREVIEW_ACCESS_DENIED");
  const offer = Object.freeze(parsed.data);
  const relayOffer = relay?.success ? Object.freeze(relay.data) : undefined;
  if (
    relayOffer &&
    (relayOffer.serverId !== offer.serverId ||
      relayOffer.daemonPublicKeyB64 !== offer.daemonPublicKeyB64)
  )
    throw new Error("PREVIEW_ACCESS_DENIED");
  const identity = Object.freeze({
    serverId: offer.serverId,
    daemonPublicKeyB64: offer.daemonPublicKeyB64,
  });
  const channels = createStudioPreviewChannels(
    deps.socketPorts ?? {
      ownerSocketFactory: nodeSocketFactory("owner-lan-v1"),
      directSocketFactory: nodeSocketFactory("preview-lan-v1"),
      relaySocketFactory: nodeSocketFactory(),
      createWebSocketTransportFactory: createStudioPreviewSocketTransport,
    },
  );
  const permitted = () => {
    try {
      const role = deps.currentAuthority();
      return deps.isCurrent() && (role === "owner" || role === "developer");
    } catch {
      return false;
    }
  };
  return async (input: {
    serverId: string;
    target: { workspaceId: string; scriptName: string };
    signal: AbortSignal;
  }): Promise<HostedPreviewSession> => {
    if (input.serverId !== identity.serverId || !permitted() || input.signal.aborted)
      throw new Error("PREVIEW_ACCESS_DENIED");
    const target = PreviewTargetSchema.safeParse(input.target);
    if (!target.success) throw new Error("PREVIEW_ACCESS_DENIED");
    const controller = new AbortController();
    const owned = new Set<HostedByteChannel>();
    let session: HostedPreviewSession | undefined;
    let closed = false;
    let closing: Promise<void> | undefined;
    let monitor: ReturnType<typeof setInterval> | undefined;
    const current = () => {
      if (closed || controller.signal.aborted || input.signal.aborted || !permitted())
        throw new Error("PREVIEW_ACCESS_REVOKED");
    };
    const abort = () => {
      clearInterval(monitor);
      controller.abort();
      for (const channel of owned) channel.close();
      owned.clear();
    };
    input.signal.addEventListener("abort", abort, { once: true });
    monitor = setInterval(() => {
      if (!permitted()) abort();
    }, 1000);
    monitor.unref();
    const cleanup = () => {
      closed = true;
      clearInterval(monitor);
      input.signal.removeEventListener("abort", abort);
      abort();
    };
    const track = <T extends HostedByteChannel>(channel: T): T => {
      owned.add(channel);
      channel.closed(() => owned.delete(channel));
      return channel;
    };
    const awaitingCurrent = <T>(work: Promise<T>): Promise<T> =>
      new Promise((resolve, reject) => {
        const cancelled = () => {
          remove();
          reject(new Error("PREVIEW_ACCESS_REVOKED"));
        };
        const remove = () => controller.signal.removeEventListener("abort", cancelled);
        controller.signal.addEventListener("abort", cancelled, { once: true });
        if (controller.signal.aborted) {
          cancelled();
          return;
        }
        work.then(
          (value) => {
            remove();
            resolve(value);
            return undefined;
          },
          (error) => {
            remove();
            reject(error);
          },
        );
      });
    try {
      const nextRelay = deps.readRelayOffer?.() ?? relayOffer;
      const currentRelay = nextRelay ? RemoteOfferSchema.safeParse(nextRelay) : undefined;
      if (
        currentRelay &&
        (!currentRelay.success ||
          currentRelay.data.serverId !== identity.serverId ||
          currentRelay.data.daemonPublicKeyB64 !== identity.daemonPublicKeyB64)
      )
        throw new Error("PREVIEW_ACCESS_DENIED");
      const owner = track(
        await channels.openOwner(
          offer,
          controller.signal,
          currentRelay?.success ? currentRelay.data : undefined,
        ),
      );
      current();
      const credential = await awaitingCurrent(Promise.resolve(deps.readCredential()));
      current();
      const request = OwnerPreviewRequestSchema.safeParse({
        type: "lyre.owner.preview-offer",
        credential,
      });
      if (!request.success) throw new Error("PREVIEW_ACCESS_DENIED");
      let previewOffer;
      try {
        previewOffer = pinnedOwnerPreviewOffer(
          await channels.exchange(owner, request.data),
          identity,
        );
        current();
      } finally {
        owner.close();
        owned.delete(owner);
      }
      const transport = deps.createHostedTransport({
        openChannel: async (proposed, signal) => {
          current();
          if (
            proposed.serverId !== identity.serverId ||
            proposed.daemonPublicKeyB64 !== identity.daemonPublicKeyB64
          )
            throw new Error("PREVIEW_ACCESS_DENIED");
          const channel = track(await channels.openPreview(proposed, signal ?? controller.signal));
          try {
            current();
            return channel;
          } catch (error) {
            channel.close();
            owned.delete(channel);
            throw error;
          }
        },
        exchange: async (channel, body) => {
          current();
          const value = await channels.exchange(channel, body);
          current();
          return value;
        },
      });
      session = await transport.open(
        { offer: previewOffer, credential: request.data.credential },
        target.data,
        controller.signal,
        { persistentFrames: deps.persistentFrames === true },
      );
      current();
      const actual = session;
      const guarded = async <T>(work: () => Promise<T>): Promise<T> => {
        current();
        try {
          const value = await work();
          current();
          return value;
        } catch (error) {
          const safe = safeFailure(error);
          if (
            !permitted() ||
            controller.signal.aborted ||
            safe.message === "PREVIEW_ACCESS_DENIED" ||
            safe.message === "PREVIEW_SOURCE_CHANGED"
          )
            abort();
          throw safe;
        }
      };
      return {
        expiresAt: actual.expiresAt,
        authentication: (...args) => guarded(() => actual.authentication(...args)),
        state: () => guarded(() => actual.state()),
        keepRunning: () => guarded(() => actual.keepRunning()),
        connect: () => guarded(() => actual.connect()),
        renderOpen: (...args) => guarded(() => actual.renderOpen(...args)),
        renderFrame: (...args) => guarded(() => actual.renderFrame(...args)),
        renderVideo: (...args) => guarded(() => actual.renderVideo(...args)),
        renderInput: (...args) => guarded(() => actual.renderInput(...args)),
        renderClose: (...args) => guarded(() => actual.renderClose(...args)),
        close: () => {
          closing ??= (async () => {
            try {
              await actual.close();
            } finally {
              cleanup();
            }
          })();
          return closing;
        },
      };
    } catch (error) {
      await session?.close().catch(() => {});
      cleanup();
      throw safeFailure(error);
    }
  };
}
