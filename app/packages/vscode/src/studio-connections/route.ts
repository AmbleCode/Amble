/**
 * Owner admission.
 *
 * Every fact here is the protocol's own, read from the owner rather than restated:
 *
 * - The route URL comes from `../transport`'s `studioOwnerRouteUrl`, which calls
 *   `buildRelayWebSocketUrl` and `OWNER_LAN_PATH`.
 * - The admission request is the frame `remote-access` reads first inside the
 *   already-encrypted channel: `{ type: 'lyre.owner.admit', credential }`.
 * - The reply is `OwnerReadySchema` on success and `IdentityDeniedSchema` on
 *   refusal. Both are parsed here, so a malformed or substituted frame cannot be
 *   mistaken for an admission.
 * - Learned routes are pinned with the owner router's own `ownerRelayOfferFromReady`,
 *   `ownerLanOfferFromSessionMessage` and `ownerOverlayOfferFromReady`.
 *
 * Route selection is not implemented here. It stays with
 * `@getpaseo/client/owner-routing`.
 */
import type { DaemonTransport } from "@getpaseo/client";
import {
  OwnerReadySchema,
  type OwnerOverlayOffer,
  type RemoteOffer,
} from "@getpaseo/protocol/remote-access";
import { IdentityDeniedSchema } from "@getpaseo/protocol/client-identity";
import {
  ownerRelayOfferFromReady,
  ownerOverlayOfferFromReady,
} from "@getpaseo/client/owner-routing";
import {
  recordPin,
  pinMatches,
  type SavedStudioRoute,
  type StudioOwnerOffer,
  type StudioSavedRoute,
} from "./records";
import { sanitizeHostCode, sanitizeHostCodeFromText, studioConnectionError } from "./errors";

/** The admission request the host expects first, inside the encrypted channel. */
export function admitFrame(credential: string): string {
  return JSON.stringify({ type: "lyre.owner.admit", credential });
}

export type AdmissionOutcome =
  | {
      readonly kind: "ready";
      /** The relay route the host advertised, pinned to the saved offer. */
      readonly relayOffer: RemoteOffer | null;
      /** The overlay route the host advertised, pinned to the saved offer. */
      readonly overlayOffer: OwnerOverlayOffer | null;
    }
  | { readonly kind: "denied"; readonly code: string };

function toBytes(data: unknown): string | null {
  if (typeof data === "string") return data;
  try {
    if (data instanceof ArrayBuffer) return new TextDecoder().decode(new Uint8Array(data));
    if (ArrayBuffer.isView(data)) return new TextDecoder().decode(data);
  } catch {
    return null;
  }
  return null;
}

/**
 * Reads one admission reply through the protocol's own schemas. Anything that is
 * neither shape is not an admission reply and is not evidence of anything.
 *
 * `savedOffer` is the record's pinned offer; the owner router checks any learned
 * route in the frame against it.
 */
export function readAdmissionReply(
  data: unknown,
  savedOffer: StudioOwnerOffer,
): AdmissionOutcome | null {
  const text = toBytes(data);
  if (text === null || !text.startsWith("{")) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const frame = parsed as Record<string, unknown>;

  if (frame.type === "lyre.identity.denied") {
    const denied = IdentityDeniedSchema.safeParse(frame);
    return {
      kind: "denied",
      code:
        sanitizeHostCode(denied.success ? denied.data.code : undefined) ?? "OWNER_ADMISSION_DENIED",
    };
  }
  const ready = OwnerReadySchema.safeParse(frame);
  if (!ready.success) return null;
  let relayOffer: RemoteOffer | null = null;
  let overlayOffer: OwnerOverlayOffer | null = null;
  // The owner router pins a learned offer against the saved identity. Its refusal
  // is a substitution, so it is surfaced and admission fails closed rather than
  // being dropped and the connection accepted.
  try {
    relayOffer = ownerRelayOfferFromReady(frame, savedOffer) ?? null;
    overlayOffer = ownerOverlayOfferFromReady(frame, savedOffer) ?? null;
  } catch (error) {
    return {
      kind: "denied",
      code:
        sanitizeHostCodeFromText(error instanceof Error ? error.message : "") ??
        "OWNER_IDENTITY_DENIED",
    };
  }
  return { kind: "ready", relayOffer, overlayOffer };
}

/** Only a bare uppercase token may cross; a socket error can contain anything. */
export function safeCloseReason(value: unknown): string {
  if (typeof value !== "string") return "OWNER_CONNECTION_CLOSED";
  return sanitizeHostCode(value) ?? "OWNER_CONNECTION_CLOSED";
}

export interface OpenedStudioRoute {
  /** A real transport for the SDK or the bridge, or `null` when refused. */
  readonly transport: DaemonTransport | null;
  readonly record: SavedStudioRoute;
  /** Which saved route actually won. Null when admission was refused. */
  readonly selection: { readonly type: "directTcp" | "relay"; readonly endpoint: string } | null;
  /** The permissions the record was granted. They may be narrower than the host's. */
  readonly granted: readonly string[];
  readonly relayOffer: RemoteOffer | null;
  readonly overlayOffer: OwnerOverlayOffer | null;
  /** Releases the channel and every listener this module attached. */
  dispose(): void;
}

export interface AdmitChannelInput {
  channel: DaemonTransport;
  readCredential: () => Promise<string>;
  record: SavedStudioRoute;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Re-read at the moment the credential would be read. */
  isTrusted?: () => boolean;
  /**
   * Receives frames that arrive after lyre.owner.ready, in order and with their
   * binary flag. The host sends its own hello immediately after admission, and a
   * synchronous caller cannot have attached a listener yet, so these must be
   * buffered rather than dropped.
   */
  onFrames?: (data: unknown, isBinary: boolean) => void;
  onLearned?: (route: StudioSavedRoute) => void;
}

/**
 * Drives one channel from open to admitted.
 *
 * The credential is read only when the encrypted channel is already open, is
 * held only for the length of one frame, never appears in an error, a URL or a
 * message bus, and is never re-read for a channel that has already settled.
 */
/** A readable message from an error or close event, if there is one. */
function describeEvent(event: unknown): string {
  if (event instanceof Error) return event.message;
  if (typeof event === "string") return event;
  return "";
}

export function admitChannel(input: AdmitChannelInput): Promise<OpenedStudioRoute> {
  const { channel, record } = input;
  const savedOffer = record.offer;
  if (!savedOffer) {
    return Promise.reject(
      studioConnectionError("AMBLE_STUDIO_CONNECTION_ROUTE_UNAVAILABLE", {
        operation: "open",
        recordId: record.id,
      }),
    );
  }
  const identity = recordPin(record);
  const deadline = input.timeoutMs ?? 20_000;
  const granted: string[] = [...record.granted];
  let settled = false;
  let relayOffer: RemoteOffer | null = null;
  let overlayOffer: OwnerOverlayOffer | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let admitted = false;

  return new Promise<OpenedStudioRoute>((resolve, reject) => {
    const cleanups: Array<() => void> = [];
    const frameCleanups: Array<() => void> = [];
    const releaseFrames = () => {
      admitted = false;
      for (const cleanup of frameCleanups.splice(0)) cleanup();
    };
    const release = () => {
      if (timer) clearTimeout(timer);
      for (const cleanup of cleanups.splice(0)) cleanup();
    };
    const failWith = (code: string, message?: string) => {
      if (settled) return;
      // Re-entrancy guard: closing the channel synchronously re-enters the
      // onClose handler below, which would otherwise call back in here forever.
      settled = true;
      const hostCode = sanitizeHostCodeFromText(message ?? "") ?? code;
      release();
      releaseFrames();
      try {
        channel.close(4001, safeCloseReason(hostCode));
      } catch {
        /* Already closed. */
      }
      reject(
        studioConnectionError("AMBLE_STUDIO_CONNECTION_ADMISSION_DENIED", {
          operation: "open",
          recordId: record.id,
          hostCode,
        }),
      );
    };

    const dispose = () => {
      release();
      releaseFrames();
      try {
        channel.close(1000, "Studio host switched");
      } catch {
        /* Already closed. */
      }
    };

    const finish = (value: OpenedStudioRoute) => {
      if (settled) return;
      settled = true;
      release();
      resolve(value);
    };

    const selection =
      "kind" in savedOffer
        ? ({
            type: "directTcp" as const,
            endpoint: `${savedOffer.endpoint.address}:${savedOffer.endpoint.port}`,
          } as const)
        : ({ type: "relay" as const, endpoint: savedOffer.relayEndpoint } as const);

    const ready = (reply: Extract<AdmissionOutcome, { kind: "ready" }>) => {
      relayOffer = reply.relayOffer;
      overlayOffer = reply.overlayOffer;
      // A ready frame may only advertise the host this record is pinned to.
      if (reply.relayOffer && !pinMatches(reply.relayOffer, identity)) {
        failWith("OWNER_IDENTITY_DENIED");
        return;
      }
      if (reply.overlayOffer && !pinMatches(reply.overlayOffer, identity)) {
        failWith("OWNER_IDENTITY_DENIED");
        return;
      }
      if (reply.relayOffer || reply.overlayOffer) {
        const learned: StudioSavedRoute = { offer: savedOffer };
        if (reply.relayOffer) learned.relayOffer = reply.relayOffer;
        if (reply.overlayOffer) learned.overlayOffer = reply.overlayOffer;
        input.onLearned?.(learned);
      }
      admitted = true;
      finish({
        transport: channel,
        record,
        selection,
        granted,
        relayOffer,
        overlayOffer,
        dispose,
      });
    };

    frameCleanups.push(
      channel.onMessage((data, isBinary) => {
        if (admitted) {
          input.onFrames?.(data, isBinary === true);
          return;
        }
        if (settled) return;
        const reply = readAdmissionReply(data, savedOffer);
        if (!reply) return;
        if (reply.kind === "denied") {
          failWith(reply.code);
          return;
        }
        ready(reply);
      }),
      channel.onClose(releaseFrames),
    );
    cleanups.push(
      channel.onError((event) => {
        failWith("OWNER_ADMISSION_DENIED", describeEvent(event));
      }),
      channel.onClose((event) => {
        if (settled) return;
        const details =
          typeof event === "object" && event !== null ? (event as Record<string, unknown>) : {};
        failWith(
          typeof details.code === "number" && details.code === 4003
            ? "OWNER_ADMISSION_DENIED"
            : "OWNER_CONNECTION_CLOSED",
          typeof details.reason === "string" ? details.reason : "",
        );
      }),
    );

    const abort = () => {
      if (settled) return;
      settled = true;
      dispose();
      reject(
        studioConnectionError("AMBLE_STUDIO_CONNECTION_DISPOSED", {
          operation: "open",
          recordId: record.id,
        }),
      );
    };
    input.signal?.addEventListener("abort", abort, { once: true });
    cleanups.push(() => input.signal?.removeEventListener("abort", abort));

    timer = setTimeout(() => {
      if (settled) return;
      failWith("OWNER_ADMISSION_TIMEOUT");
    }, deadline);
    timer.unref?.();

    // Register only. `DaemonTransport.onOpen` returns its own unsubscribe, so
    // this must not be invoked.
    cleanups.push(
      channel.onOpen(async () => {
        if (settled) return;
        // Trust is re-read here, not only when the open began. A workspace that
        // lost trust while the channel was coming up must not have its credential
        // read at all.
        if (input.isTrusted && input.isTrusted() !== true) {
          settled = true;
          release();
          releaseFrames();
          try {
            channel.close(1000, "Workspace not trusted");
          } catch {
            /* Already closed. */
          }
          reject(
            studioConnectionError("AMBLE_STUDIO_CONNECTION_UNTRUSTED", {
              operation: "open",
              recordId: record.id,
            }),
          );
          return;
        }
        let credential: string;
        try {
          credential = await input.readCredential();
        } catch {
          if (settled) return;
          settled = true;
          dispose();
          reject(
            studioConnectionError("AMBLE_STUDIO_CONNECTION_CREDENTIAL_MISSING", {
              operation: "open",
              recordId: record.id,
            }),
          );
          return;
        }
        if (settled) return;
        if (input.isTrusted && input.isTrusted() !== true) {
          settled = true;
          dispose();
          reject(
            studioConnectionError("AMBLE_STUDIO_CONNECTION_UNTRUSTED", {
              operation: "open",
              recordId: record.id,
            }),
          );
          return;
        }
        try {
          channel.send(admitFrame(credential));
        } catch {
          failWith("OWNER_CONNECTION_CLOSED");
        }
      }),
    );
  });
}
