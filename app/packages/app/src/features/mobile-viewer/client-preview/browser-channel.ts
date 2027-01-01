import { renamedWebStorage } from "@/storage/legacy-key-fallback";
import { fromAmbleWire } from "@getpaseo/protocol/amble-wire-names";
import {
  createHostedPreviewTransport,
  type HostedPreviewPorts,
  type HostedPreviewSession,
} from "@/features/app-development/app-preview/rendered/index";
import { openBuildDownloadSession, type BuildDownloadSession } from "./build-download-session";
import type { RenderedPreviewInput } from "@getpaseo/protocol/rendered-preview";
import type { PreviewReportContext } from "@getpaseo/protocol/preview-report-context";
import { z } from "zod";
import { PreviewOfferSchema } from "@getpaseo/protocol/client-preview";
import { StreamRelayLeaseSchema } from "@getpaseo/protocol/stream-relay";
import { StreamInputEventSchema, StreamSignalSchema } from "@getpaseo/protocol/remote-desktop";
import type { StreamInputEvent, StreamSignal } from "@getpaseo/protocol/remote-desktop";
import { NativePreviewShareSchema } from "@getpaseo/protocol/native-preview";
import type { NativeSimulatorChannel } from "./simulator-channel";

/**
 * A browser that is not served from the computer running the host cannot use the
 * loopback `/__lyre/preview` gateway: that service only exists there, and the
 * viewer URL it returns is a loopback address that resolves nowhere else. This
 * module talks to the host directly over the authenticated encrypted channel —
 * the same enrollment exchange the native clients use — and views a shared app
 * as a WebRTC stream rather than an iframe.
 *
 * It is deliberately not a `ClientPreviewBridge`. That contract opens an iframe
 * at a loopback URL; a stream session is a different surface with a different
 * lifecycle, and pretending otherwise would make the viewer's real state
 * unreadable to the existing recovery and library code.
 *
 * The credential lives in origin-scoped storage exactly as the loopback bridge
 * stores it, so clearing site data still removes saved access. Nothing here
 * creates an owner profile or any host-management authority: the only thing this
 * client can do is open the one source the host granted.
 */

export const BROWSER_STREAM_STORAGE_KEY = "amble.browser.stream-connections.v1";
const MAX_SAVED = 256;

/** A closed frame channel can race the switch notice; ask once using the old lease. */
async function detectSourceChange<T>(
  session: HostedPreviewSession,
  operation: () => Promise<T>,
): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof Error && error.message === "PREVIEW_SOURCE_CHANGED") throw error;
    try {
      await session.state();
    } catch (statusError) {
      if (statusError instanceof Error && statusError.message === "PREVIEW_SOURCE_CHANGED")
        throw statusError;
    }
    throw error;
  }
}

const SavedConnectionSchema = z.object({
  connectionId: z.string().min(1).max(200),
  label: z.string().max(80),
  credential: z.string().min(1).max(128),
  offer: PreviewOfferSchema,
  /**
   * The owner's chosen stream source, as the host reported it at enrollment.
   * Absent on a web-service-only share, which cannot be viewed away from the
   * host's own machine.
   */
  streamSourceId: z.string().min(1).max(200).optional(),
  renderedPreview: z.literal(true).optional(),
  buildDownloads: z.literal(true).optional(),
  nativePreview: NativePreviewShareSchema.optional(),
  previewIdleSettings: z.literal(true).optional(),
});
export type SavedStreamConnection = z.infer<typeof SavedConnectionSchema>;

/**
 * Not `.strict()`: the host may add optional fields to this envelope, and a
 * client that narrowed it would break against a newer host for no security gain.
 */
const EnrollResponseSchema = z.object({
  credential: z.string().min(1).max(128),
  id: z.string().min(1).max(200),
  label: z.string().max(80),
  streamSourceId: z.string().min(1).max(200).optional(),
  renderedPreview: z.literal(true).optional(),
  buildDownloads: z.literal(true).optional(),
  nativePreview: NativePreviewShareSchema.optional(),
  previewIdleSettings: z.literal(true).optional(),
});

/** One open channel to the host, as the shared relay/channel layer provides it. */
export interface StreamChannel {
  send(input: unknown): Promise<void>;
  message(listener: (data: string | ArrayBuffer) => void): () => void;
  closed(listener: (code: number) => void): () => void;
  close(): void;
}

export interface AppStreamSession {
  sourceId: string;
  /** Opaque engine session id. The client never interprets it. */
  sessionId: string;
  iceServers: readonly unknown[];
  encoder: string;
  softwareFallback: boolean;
  /** Whether the host maps normalized pointer coordinates for this source. */
  pointerSpace: "screen" | "normalized";
  /** The grant the host leased. It decides whether input is accepted. */
  grant: "view" | "control";
  /** Answer or ICE candidate back to the host, revalidated against the lease. */
  sendSignal(signal: StreamSignal): Promise<void>;
  /** The host's offer and ICE candidates for this lease. Returns an unsubscribe. */
  onSignal(listener: (signal: StreamSignal) => void): () => void;
  /**
   * Send one control event. Rejects with `STREAM_INPUT_DENIED` when the lease is
   * view-only: the grant comes from the lease, never from this call, so a client
   * cannot talk its way to control.
   */
  sendInput(event: StreamInputEvent): Promise<void>;
  /** Ends the lease and the engine session. */
  close(): Promise<void>;
}

export interface AppStreamClient {
  /** Redeem a one-use app invitation. Proves storage before consuming the code. */
  enroll(input: { code: string; offer: SavedStreamConnection["offer"] }): Promise<{
    connectionId: string;
    label: string;
  }>;
  connections(): {
    connectionId: string;
    label: string;
    serverId?: string;
    daemonPublicKeyB64?: string;
    streamSourceId?: string;
    renderedPreview?: true;
    buildDownloads?: true;
    nativePreview?: SavedStreamConnection["nativePreview"];
  }[];
  /** Exact saved native share only; never resolves an owner credential. */
  openNative(
    connectionId: string,
    signal: AbortSignal,
  ): Promise<NativeSimulatorChannel & { relayed: boolean }>;
  /**
   * Redeem a team invitation. A team grants one device per target, so this can
   * save several apps at once; each carries the team's single chosen source.
   * Every device is stored or none is, so a partial failure never leaves the
   * person with half a team.
   */
  enrollTeam(input: {
    code: string;
    offer: SavedStreamConnection["offer"];
  }): Promise<{ connectionId: string; label: string }[]>;
  /**
   * Re-prove this browser's identity against every saved credential.
   *
   * The credential in storage is what makes access persist across restarts; this
   * is what keeps the host able to attribute it. Without a refresh the saved
   * connection is still listed but eventually stops being recognised, which is
   * the "it worked yesterday" failure. Each link is independent, so one revoked
   * credential does not stop the others being refreshed.
   */
  refreshLinks(
    allow?: (offer: SavedStreamConnection["offer"]) => Promise<void>,
  ): Promise<{ refreshed: number; failed: number }>;
  /**
   * Open the app's live stream. Rejects with `PREVIEW_CLIENT_UNAVAILABLE` when the
   * share carries no stream source, because that viewer would have nowhere to
   * connect from a remote browser.
   */
  open(connectionId: string): Promise<AppStreamSession>;
  openRendered(connectionId: string, signal?: AbortSignal): Promise<AppRenderedSession>;
  openBuildDownloads(connectionId: string, signal?: AbortSignal): Promise<BuildDownloadSession>;
}

export interface AppRenderedSession {
  /** Missing on older adapters; never substitute client-invented identity. */
  reportContext?(): Promise<PreviewReportContext | undefined>;
  authentication?: import("@/features/mobile-viewer/preview-authentication").PreviewAuthenticationPort;
  width: number;
  height: number;
  frame(): Promise<Uint8Array>;
  input(event: RenderedPreviewInput): Promise<void>;
  close(): Promise<void>;
}

export interface AppStreamPorts {
  renderedPorts?: HostedPreviewPorts;
  openChannel(offer: SavedStreamConnection["offer"]): Promise<StreamChannel>;
  /** One request/response exchange on an open channel. */
  exchange(channel: StreamChannel, input: unknown, maxResponseChars?: number): Promise<unknown>;
  /**
   * Redeem a one-use code with the host's identity challenge answered.
   *
   * Separate from `exchange` on purpose: the host challenges every enrollment,
   * so this must go through the installation identity rather than sending the
   * code and hoping. Stream frames are authenticated by the saved credential on
   * the channel and need no second proof.
   */
  enrollRequest(offer: SavedStreamConnection["offer"], code: string): Promise<unknown>;
  /** Re-prove the identity link for one already-saved credential. */
  linkRequest(
    offer: SavedStreamConnection["offer"],
    credential: string,
    connection?: SavedStreamConnection,
  ): Promise<unknown>;
  connectNative?(
    connection: SavedStreamConnection,
    signal: AbortSignal,
  ): Promise<NativeSimulatorChannel & { relayed: boolean }>;
  /** Redeem a team code, answering the host's identity challenge. */
  enrollTeamRequest(offer: SavedStreamConnection["offer"], code: string): Promise<unknown>;
}

export function createAppStreamClient(
  backing: Pick<Storage, "getItem" | "setItem" | "removeItem">,
  ports: AppStreamPorts,
): AppStreamClient {
  const storage = renamedWebStorage(backing);
  const read = (): SavedStreamConnection[] =>
    z
      .array(SavedConnectionSchema)
      .max(MAX_SAVED)
      .parse(JSON.parse(storage.getItem(BROWSER_STREAM_STORAGE_KEY) ?? "[]"));

  const write = (next: SavedStreamConnection[]) =>
    storage.setItem(BROWSER_STREAM_STORAGE_KEY, JSON.stringify(next));

  const proveStorage = () => {
    const probe = `${BROWSER_STREAM_STORAGE_KEY}.probe`;
    try {
      storage.setItem(probe, "1");
      if (storage.getItem(probe) !== "1") throw new Error();
      storage.removeItem(probe);
    } catch {
      throw new Error("PREVIEW_SECURE_STORAGE_UNAVAILABLE");
    }
  };

  const request = async (offer: SavedStreamConnection["offer"], input: unknown) => {
    const channel = await ports.openChannel(offer);
    try {
      const download =
        input !== null &&
        typeof input === "object" &&
        "type" in input &&
        typeof input.type === "string" &&
        input.type.startsWith("lyre.preview.build.");
      return await ports.exchange(channel, input, download ? 65536 : undefined);
    } finally {
      channel.close();
    }
  };

  return {
    async enroll(input) {
      if (read().length >= MAX_SAVED) throw new Error("PREVIEW_ACCESS_DENIED");
      proveStorage();
      const result = EnrollResponseSchema.parse(await ports.enrollRequest(input.offer, input.code));
      // The host is the only authority for the granted source, so the stored
      // value is what it reported here, never something the link claimed.
      const connection = SavedConnectionSchema.parse({
        connectionId: result.id,
        label: result.label,
        credential: result.credential,
        offer: input.offer,
        ...(result.streamSourceId ? { streamSourceId: result.streamSourceId } : {}),
        ...(result.renderedPreview ? { renderedPreview: true } : {}),
        ...(result.buildDownloads ? { buildDownloads: true } : {}),
        ...(result.nativePreview ? { nativePreview: result.nativePreview } : {}),
        ...(result.previewIdleSettings ? { previewIdleSettings: true } : {}),
      });
      write([
        ...read().filter((entry) => entry.connectionId !== connection.connectionId),
        connection,
      ]);
      return { connectionId: connection.connectionId, label: connection.label };
    },

    connections() {
      return read().map(
        ({
          connectionId,
          label,
          streamSourceId,
          renderedPreview,
          buildDownloads,
          nativePreview,
          offer,
        }) => {
          const result: ReturnType<AppStreamClient["connections"]>[number] = {
            connectionId,
            label,
            serverId: offer.serverId,
            daemonPublicKeyB64: offer.daemonPublicKeyB64,
          };
          if (streamSourceId) result.streamSourceId = streamSourceId;
          if (renderedPreview) result.renderedPreview = renderedPreview;
          if (buildDownloads) result.buildDownloads = buildDownloads;
          if (nativePreview) result.nativePreview = nativePreview;
          return result;
        },
      );
    },

    async enrollTeam(input) {
      if (read().length >= MAX_SAVED) throw new Error("PREVIEW_ACCESS_DENIED");
      proveStorage();
      const result = z
        .object({
          teamId: z.string().min(1).max(128),
          devices: z
            .array(
              z.object({
                credential: z.string().min(1).max(128),
                id: z.string().min(1).max(200),
                label: z.string().max(80),
                streamSourceId: z.string().min(1).max(200).optional(),
                renderedPreview: z.literal(true).optional(),
                buildDownloads: z.literal(true).optional(),
                nativePreview: NativePreviewShareSchema.optional(),
                previewIdleSettings: z.literal(true).optional(),
              }),
            )
            .min(1)
            .max(MAX_SAVED),
        })
        .parse(await ports.enrollTeamRequest(input.offer, input.code));
      // Every member is the team's one chosen source, so a single reported value
      // covers them all; the host is still the authority for it.

      const legacySource = result.devices.find((device) => device.streamSourceId)?.streamSourceId;
      const joined = result.devices.map((device) =>
        SavedConnectionSchema.parse({
          connectionId: device.id,
          label: device.label,
          credential: device.credential,
          offer: input.offer,
          ...((device.streamSourceId ??
          (!device.renderedPreview && !device.nativePreview ? legacySource : undefined))
            ? { streamSourceId: device.streamSourceId ?? legacySource }
            : {}),
          ...(device.renderedPreview ? { renderedPreview: true } : {}),
          ...(device.buildDownloads ? { buildDownloads: true } : {}),
          ...(device.nativePreview ? { nativePreview: device.nativePreview } : {}),
          ...(device.previewIdleSettings ? { previewIdleSettings: true } : {}),
        }),
      );
      const existing = read().filter(
        (entry) => !joined.some((device) => device.connectionId === entry.connectionId),
      );
      if (existing.length + joined.length > MAX_SAVED) throw new Error("PREVIEW_ACCESS_DENIED");
      write([...existing, ...joined]);
      return joined.map(({ connectionId, label }) => ({ connectionId, label }));
    },

    async refreshLinks(allow) {
      let refreshed = 0;
      let failed = 0;
      // Sequential on purpose: each link is a separate authenticated exchange, and
      // a burst of them on one host is indistinguishable from an attack.
      for (const record of read()) {
        try {
          if (allow) await allow(record.offer);
          const reply = z
            .object({
              linked: z.literal(true),
              renderedPreview: z.literal(true).optional(),
              buildDownloads: z.literal(true).optional(),
            })
            .strict()
            .parse(await ports.linkRequest(record.offer, record.credential, record));
          write(
            read().map((current) => {
              if (
                current.connectionId !== record.connectionId ||
                current.credential !== record.credential
              )
                return current;
              const updated = Object.assign({}, current);
              delete updated.renderedPreview;
              delete updated.buildDownloads;
              if (reply.renderedPreview) updated.renderedPreview = true;
              if (reply.buildDownloads) updated.buildDownloads = true;
              return updated;
            }),
          );
          refreshed++;
        } catch {
          // A revoked or expired credential fails here and fails again on open.
          // It is left in place so the person sees the app and the real reason
          // rather than a silently vanished card.
          failed++;
        }
      }
      return { refreshed, failed };
    },

    async openRendered(connectionId, signal) {
      const connection = read().find((entry) => entry.connectionId === connectionId);
      if (!connection?.renderedPreview || !ports.renderedPorts)
        throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
      const session = await createHostedPreviewTransport(ports.renderedPorts).openAppOnly(
        { offer: connection.offer, credential: connection.credential },
        signal,
      );
      try {
        const opened = await session.renderOpen(1280, 800);
        signal?.throwIfAborted();
        // The visible viewer and explicit report capture share one in-flight
        // frame read; the transport deliberately refuses concurrent readers.
        let framePending: Promise<Uint8Array> | undefined;
        const frame = () => {
          if (!framePending)
            framePending = detectSourceChange(session, () =>
              session.renderFrame(opened.renderId),
            ).finally(() => {
              framePending = undefined;
            });
          return framePending;
        };
        return {
          width: opened.width,
          height: opened.height,
          authentication: {
            control: (input, callSignal) =>
              session.authentication(input, opened.renderId, callSignal),
          },
          frame,
          reportContext: () => session.reportContext(),
          input: (event) =>
            detectSourceChange(session, () => session.renderInput(opened.renderId, event)),
          close: () => session.close(),
        };
      } catch (error) {
        await session.close();
        throw error;
      }
    },
    async openBuildDownloads(connectionId, signal) {
      const connection = read().find((entry) => entry.connectionId === connectionId);
      if (!connection?.buildDownloads) throw new Error("PREVIEW_ACCESS_DENIED");
      return openBuildDownloadSession(
        (input) => {
          if (
            !(
              input &&
              typeof input === "object" &&
              "type" in input &&
              input.type === "lyre.preview.close"
            )
          )
            signal?.throwIfAborted();
          return request(connection.offer, input);
        },
        connection.credential,
        signal,
      );
    },
    async openNative(connectionId, signal) {
      if (signal.aborted) throw new Error("PREVIEW_DISCONNECTED");
      const record = read().find((entry) => entry.connectionId === connectionId);
      if (!record?.nativePreview) throw new Error("PREVIEW_ACCESS_DENIED");
      if (!ports.connectNative) throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
      const channel = await ports.connectNative(record, signal);
      if (signal.aborted) {
        channel.close();
        throw new Error("PREVIEW_DISCONNECTED");
      }
      return channel;
    },

    async open(connectionId) {
      const connection = read().find((entry) => entry.connectionId === connectionId);
      if (!connection) throw new Error("PREVIEW_ACCESS_DENIED");
      if (!connection.streamSourceId) throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
      const sourceId = connection.streamSourceId;
      const channel = await ports.openChannel(connection.offer);
      try {
        const lease = StreamRelayLeaseSchema.parse(
          await ports.exchange(channel, {
            type: "lyre.stream.open",
            credential: connection.credential,
            sourceId,
            // Never more than the lease the host granted; the host re-checks it.
            grant: "view",
          }),
        );
        const descriptor = z
          .object({
            ready: z.literal(true),
            session: z.object({
              sessionId: z.string().min(1).max(200),
              sourceId: z.string().min(1).max(200),
              encoder: z.string().min(1).max(32),
              softwareFallback: z.boolean().optional(),
              pointerSpace: z.enum(["screen", "normalized"]).optional(),
              iceServers: z.array(z.unknown()).max(8).optional(),
            }),
          })
          .parse(
            await ports.exchange(channel, {
              type: "lyre.stream.connect",
              credential: connection.credential,
              token: lease.token,
              sourceId,
            }),
          );
        // The host echoes the leased source; a mismatch means the session is not
        // the one this credential asked for, so it is refused rather than shown.
        if (descriptor.session.sourceId !== sourceId) throw new Error("STREAM_SIBLING_DENIED");
        return {
          sourceId,
          sessionId: descriptor.session.sessionId,
          iceServers: descriptor.session.iceServers ?? [],
          encoder: descriptor.session.encoder,
          softwareFallback: descriptor.session.softwareFallback === true,
          pointerSpace: descriptor.session.pointerSpace ?? "screen",
          // The lease's grant, never the one requested at open: the host refused
          // a control open on a view grant, and a relay that downgraded the lease
          // must not leave this client believing it can still interact.
          grant: lease.grant ?? "view",
          async sendSignal(signal: unknown) {
            await ports.exchange(channel, {
              type: "lyre.stream.signal",
              credential: connection.credential,
              token: lease.token,
              signal: StreamSignalSchema.parse(signal),
            });
          },
          async sendInput(event: unknown) {
            await ports.exchange(channel, {
              type: "lyre.stream.input",
              credential: connection.credential,
              token: lease.token,
              event: StreamInputEventSchema.parse(event),
            });
          },
          onSignal(listener: (signal: StreamSignal) => void) {
            // Only the relay's own signal envelope is delivered. Anything else on
            // this channel is not part of the stream contract and is ignored
            // rather than handed to the peer.
            return channel.message((data) => {
              if (typeof data !== "string" || data.length > 300000) return;
              let parsed: unknown;
              try {
                parsed = fromAmbleWire(JSON.parse(data));
              } catch {
                return;
              }
              const envelope = z
                .object({ type: z.literal("lyre.stream.signal"), signal: StreamSignalSchema })
                .safeParse(parsed);
              if (envelope.success) listener(envelope.data.signal);
            });
          },
          async close() {
            await ports
              .exchange(channel, {
                type: "lyre.stream.close",
                credential: connection.credential,
                token: lease.token,
              })
              .catch(() => undefined);
            channel.close();
          },
        };
      } catch (error) {
        channel.close();
        throw error;
      }
    },
  };
}
