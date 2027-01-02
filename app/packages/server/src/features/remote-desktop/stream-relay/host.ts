import { fromAmbleWire } from "@getpaseo/protocol/amble-wire-names";
import { z } from "zod";
import type { PreviewAccess } from "../../mobile-viewer/client-preview/access.js";
import type { PreviewSocket } from "../../mobile-viewer/client-preview/channel.js";
import type {
  StreamDenialCode,
  StreamEngineHost,
  StreamGrant,
  StreamIceServer,
  StreamSignal,
} from "@getpaseo/protocol/remote-desktop";
import { StreamIceServerSchema, StreamSourceIdSchema } from "@getpaseo/protocol/remote-desktop";
import {
  StreamRelayAdmissionSchema,
  StreamRelayDenialSchema,
  StreamRelayLeaseSchema,
  StreamRelaySignalMessageSchema,
} from "@getpaseo/protocol/stream-relay";
import { StreamGrants } from "./grants.js";
import { StreamRelaySessions } from "./sessions.js";
import type {
  RemoteAccessTime,
  RemoteTimeReservation,
} from "../../remote-routes/remote-access-time/index.js";

export interface StreamRelayHostDependencies {
  remoteAccessTime?: Pick<RemoteAccessTime, "open">;
  /**
   * Live capability for relayed (non-local, non-LAN) streams. Free and signed-out hosts are
   * local and LAN only, so a relayed open is refused before any session is created. Absent
   * means unrestricted, for hosts that meter through `remoteAccessTime` instead.
   */
  remoteAllowed?(): boolean;
  serverId: string;
  /** Shared pairing authority. No second trust system: same credentials as preview. */
  access: PreviewAccess;
  grants: StreamGrants;
  /**
   * Host engine (the Amble-native desktop engine in production). The engine is
   * the single session authority: this relay door and the main-protocol
   * `stream.session.*` door open on the same host. The engine owns the
   * source registry; unknown ids fail closed with no whole-desktop fallback.
   */
  engine: StreamEngineHost;
  /** Short-lived TURN servers for an admitted app stream; no credentials are persisted. */
  iceServers?(): Promise<StreamIceServer[]>;
  /**
   * Viewer signal binding, normally the shared `StreamEngineRegistry`. Absent
   * means no media signaling on this door; sessions still open and fail closed.
   */
  signals?: {
    bindViewer(sessionId: string, sink: (signal: StreamSignal) => void): () => void;
  };
}

const CredentialInput = z.object({ credential: z.string().max(128) });

/**
 * True when an admitted preview socket's first frame belongs to this door.
 * Composition uses this to hand the socket to `PrivateStreamRelayHost` instead
 * of preview admission; the door itself then validates and denies the frame.
 * Malformed JSON and oversized frames stay with preview admission.
 */
export function isStreamRelayFrame(raw: unknown): boolean {
  if (typeof raw !== "string" || Buffer.byteLength(raw) > 8192) return false;
  try {
    const parsed: unknown = fromAmbleWire(JSON.parse(raw));
    if (typeof parsed !== "object" || parsed === null) return false;
    const type = (parsed as { type?: unknown }).type;
    return typeof type === "string" && type.startsWith("lyre.stream.");
  } catch {
    return false;
  }
}

/**
 * Preview-admission router for the relay door. Keeps the composition root free
 * of the frame check and stays fail-closed while the door is not yet assigned.
 */
export function createStreamRelayAdmission(
  host: () => PrivateStreamRelayHost | undefined,
): (socket: PreviewSocket, raw: unknown, transport?: string) => boolean {
  return (socket, raw, transport) => {
    const relay = host();
    if (!relay || !isStreamRelayFrame(raw)) return false;
    // Only host-assigned IPC/direct-LAN ingress is exempt; unknown is remote.
    relay.attach(socket, raw, transport !== "local" && transport !== "direct");
    return true;
  };
}

/**
 * Private viewer relay host. Admission runs inside the already-E2EE preview
 * channel (relay, LAN, or direct), so payloads here are plaintext only
 * because the transport already authenticated and decrypted them.
 *
 * Auth chain per request: PreviewAccess.authenticate (who) -> StreamGrants
 * (which source, view vs control) -> engine.openSession (Phase A policy) ->
 * StreamRelaySessions (lease binding, expiry, revocation). Relay leases
 * drive engine sessions: every lease teardown closes its engine session, and
 * device revocation calls engine.revokeDevice. Paid-remote gating is
 * inherited from the preview relay path, which already requires entitlement
 * before this channel exists.
 */
export class PrivateStreamRelayHost {
  private readonly remoteTime = new Map<string, RemoteTimeReservation>();
  private readonly remoteLeases = new Set<string>();
  private readonly sessions: StreamRelaySessions;
  private readonly engineSessions = new Map<string, string>();
  private readonly sockets = new Set<PreviewSocket>();
  private readonly principals = new Map<PreviewSocket, string>();
  private readonly viewerBindings = new Map<
    PreviewSocket,
    { token: string; unsubscribe: () => void }
  >();
  private closed = false;

  constructor(private readonly dependencies: StreamRelayHostDependencies) {
    const { grants, engine } = dependencies;
    this.sessions = new StreamRelaySessions({
      allows: (principalId, target) => grants.allows(principalId, target.sourceId, target.grant),
      resolveSource: (sourceId) =>
        engine.listSources().some((source) => source.sourceId === sourceId) ? { sourceId } : null,
      now: Date.now,
      schedule: (fn, duration) => {
        const timer = setTimeout(fn, duration);
        timer.unref();
        return () => clearTimeout(timer);
      },
      onRevoke: (token) => {
        this.remoteLeases.delete(token);
        this.remoteTime.get(token)?.release();
        this.remoteTime.delete(token);
        const engineSessionId = this.engineSessions.get(token);
        this.engineSessions.delete(token);
        this.releaseViewers(token);
        if (engineSessionId !== undefined) engine.closeSession(engineSessionId);
      },
    });
  }

  /** Entry for an already-E2EE socket. `initialFrame` admits in one round trip. */
  attach(socket: PreviewSocket, initialFrame?: unknown, remote = true): void {
    if (this.closed || this.sockets.size >= 256) {
      socket.close(4003, "STREAM_ACCESS_DENIED");
      return;
    }
    this.sockets.add(socket);
    let admitted = false;
    const timer = setTimeout(() => socket.close(4003, "PAIR_REQUIRED"), 5000);
    timer.unref();
    socket.on("close", () => {
      clearTimeout(timer);
      this.sockets.delete(socket);
      this.principals.delete(socket);
      this.releaseViewer(socket);
    });
    socket.on("error", () => socket.close(4003, "STREAM_ACCESS_DENIED"));
    const handle = (raw: unknown) => {
      const admission = admitted ? this.handleFrame(socket, raw) : this.admit(socket, raw, remote);
      if (!admitted) {
        admitted = true;
        clearTimeout(timer);
      }
      void admission.catch((error: unknown) =>
        this.deny(socket, error instanceof Error ? error.message : "STREAM_ACCESS_DENIED"),
      );
    };
    socket.on("message", handle);
    if (initialFrame !== undefined) handle(initialFrame);
  }

  /** Revoke every lease for a paired device and end its live streams. */
  revokeDevice(deviceId: string): void {
    this.dependencies.grants.revokeDevice(deviceId);
    this.sessions.revokePrincipal(deviceId);
    this.dependencies.engine.revokeDevice(deviceId);
    for (const [socket, principal] of this.principals)
      if (principal === deviceId) {
        void Promise.resolve(socket.send(JSON.stringify({ type: "lyre.stream.revoked" }))).catch(
          () => socket.close(),
        );
        socket.close(4003, "STREAM_REVOKED");
      }
  }

  /** Retire one source everywhere (app removed, binding revoked). */
  revokeSource(sourceId: string): void {
    this.dependencies.grants.revokeSource(sourceId);
    this.sessions.revokeSource(sourceId);
    // Sockets stay open: their next status/connect revalidation fails closed.
  }

  private async deny(socket: PreviewSocket, code: string): Promise<void> {
    const parsed = z
      .enum([
        "STREAM_ACCESS_DENIED",
        "STREAM_PAIRING_REQUIRED",
        "STREAM_REVOKED",
        "STREAM_SIBLING_DENIED",
        "STREAM_INPUT_DENIED",
        "STREAM_UNAVAILABLE",
        "STREAM_ENCODER_UNSUPPORTED",
      ])
      .safeParse(code);
    const denial: StreamDenialCode = parsed.success ? parsed.data : "STREAM_ACCESS_DENIED";
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        Promise.resolve().then(() =>
          socket.send(
            JSON.stringify(
              StreamRelayDenialSchema.parse({ type: "lyre.stream.denied", code: denial }),
            ),
          ),
        ),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, 1000);
          timer.unref();
        }),
      ]);
    } catch {
      // Admission remains denied if its public reason cannot be delivered.
    } finally {
      clearTimeout(timer);
      socket.close(4003, denial);
    }
  }

  private authenticate(credential: string): { id: string } {
    try {
      return this.dependencies.access.authenticate(credential);
    } catch {
      // A credential the pairing store does not know is not a paired device.
      throw new Error("STREAM_PAIRING_REQUIRED");
    }
  }

  private checkGrant(deviceId: string, sourceId: string, grant: StreamGrant): void {
    const parsed = StreamSourceIdSchema.parse(sourceId);
    if (!this.dependencies.grants.allows(deviceId, parsed, grant)) {
      // Ungranted source reads as a sibling-target denial; view asking for
      // control reads as an input denial. Either way viewing is not implied.
      throw new Error(grant === "control" ? "STREAM_INPUT_DENIED" : "STREAM_SIBLING_DENIED");
    }
  }

  /** Ends relayed leases when the host stops allowing them (plan downgrade, sign-out). */
  revokeRemoteIfDisallowed(): void {
    if (this.dependencies.remoteAllowed?.() !== false) return;
    for (const token of this.remoteLeases) this.sessions.revoke(token);
  }

  private async openStream(
    socket: PreviewSocket,
    deviceId: string,
    input: Extract<z.infer<typeof StreamRelayAdmissionSchema>, { type: "lyre.stream.open" }>,
    remote: boolean,
  ): Promise<void> {
    if (remote && this.dependencies.remoteAllowed?.() === false)
      throw new Error("STREAM_ACCESS_DENIED");
    this.checkGrant(deviceId, input.sourceId, input.grant);
    if (this.closed) throw new Error("STREAM_UNAVAILABLE");
    const offeredIce = await this.dependencies.iceServers?.().catch(() => []);
    if (this.closed || !this.sockets.has(socket)) throw new Error("STREAM_UNAVAILABLE");
    this.checkGrant(deviceId, input.sourceId, input.grant);
    const parsedIce = z
      .array(StreamIceServerSchema)
      .max(8)
      .safeParse(offeredIce ?? []);
    const iceServers = parsedIce.success ? parsedIce.data : [];
    const outcome = this.dependencies.engine.openSession({
      deviceId: deviceId,
      principalId: deviceId,
      paired: true,
      sourceId: input.sourceId,
      grant: input.grant,
      ...(iceServers.length ? { iceServers } : {}),
    });
    if (outcome.status === "denied") throw new Error(outcome.code);
    this.principals.set(socket, deviceId);
    const lease = this.sessions.issue({
      principalId: deviceId,
      target: { sourceId: input.sourceId, grant: input.grant },
    });
    try {
      this.engineSessions.set(lease.token, outcome.session.sessionId);
      if (remote) this.remoteLeases.add(lease.token);
      if (remote && this.dependencies.remoteAccessTime) {
        const live = this.sessions.resolve({ principalId: deviceId, token: lease.token });
        const time = await this.dependencies.remoteAccessTime.open(live.signal, () => {
          this.sessions.revoke(lease.token);
          socket.close(4003, "STREAM_ACCESS_DENIED");
        });
        if (!time.allowed()) throw new Error("STREAM_ACCESS_DENIED");
        this.remoteTime.set(lease.token, time);
        this.sessions.resolve({ principalId: deviceId, token: lease.token });
      }
      this.bindViewer(socket, lease.token, outcome.session.sessionId);
      await socket.send(
        JSON.stringify(StreamRelayLeaseSchema.parse({ ...lease, grant: input.grant })),
      );
    } catch (error) {
      this.sessions.revoke(lease.token);
      throw error;
    }
    return;
  }

  private async admit(socket: PreviewSocket, raw: unknown, remote: boolean): Promise<void> {
    if (typeof raw !== "string" || Buffer.byteLength(raw) > 8192)
      throw new Error("STREAM_ACCESS_DENIED");
    const input = StreamRelayAdmissionSchema.parse(fromAmbleWire(JSON.parse(raw)));
    const { credential } = CredentialInput.parse(input);
    const device = this.authenticate(credential);

    if (input.type === "lyre.stream.open") return this.openStream(socket, device.id, input, remote);

    // connect/status/close all revalidate the lease against live authority.
    if (input.type === "lyre.stream.status") {
      this.sessions.resolve({ principalId: device.id, token: input.token });
      this.principals.set(socket, device.id);
      await socket.send(JSON.stringify({ active: true }));
      return;
    }
    if (input.type === "lyre.stream.close") {
      this.sessions.resolve({ principalId: device.id, token: input.token });
      this.sessions.revoke(input.token);
      this.principals.set(socket, device.id);
      await socket.send(JSON.stringify({ closed: true }));
      return;
    }
    // lyre.stream.connect: bind the lease, then hand the client its engine
    // session descriptor. An optional source echo must equal the leased
    // source; the grant comes from the lease so view can never upgrade.
    if (input.type !== "lyre.stream.connect") throw new Error("STREAM_ACCESS_DENIED");
    const bound = this.sessions.resolve({ principalId: device.id, token: input.token });
    if (input.sourceId !== undefined && input.sourceId !== bound.target.sourceId)
      throw new Error("STREAM_SIBLING_DENIED");
    const engineSessionId = this.engineSessions.get(input.token);
    const session =
      engineSessionId !== undefined ? this.dependencies.engine.getSession(engineSessionId) : null;
    if (!session || session.sourceId !== bound.target.sourceId) {
      this.sessions.revoke(input.token);
      throw new Error("STREAM_REVOKED");
    }
    this.principals.set(socket, device.id);
    this.bindViewer(socket, input.token, session.sessionId);
    await socket.send(JSON.stringify({ ready: true, session }));
  }

  /**
   * Later frames on an admitted socket. Only `lyre.stream.signal` may follow
   * admission; credential and lease token are revalidated on every frame, and
   * any failure denies and closes the socket so a revoked device cannot keep
   * signaling.
   */
  private async handleFrame(socket: PreviewSocket, raw: unknown): Promise<void> {
    if (typeof raw !== "string" || Buffer.byteLength(raw) > 8192)
      throw new Error("STREAM_ACCESS_DENIED");
    const input = StreamRelayAdmissionSchema.parse(fromAmbleWire(JSON.parse(raw)));
    const { credential } = CredentialInput.parse(input);
    const device = this.authenticate(credential);
    if (input.type !== "lyre.stream.signal" && input.type !== "lyre.stream.input")
      throw new Error("STREAM_ACCESS_DENIED");
    const bound = this.sessions.resolve({ principalId: device.id, token: input.token });
    const engineSessionId = this.engineSessions.get(input.token);
    const session =
      engineSessionId !== undefined ? this.dependencies.engine.getSession(engineSessionId) : null;
    if (!session || session.sourceId !== bound.target.sourceId) {
      this.sessions.revoke(input.token);
      throw new Error("STREAM_REVOKED");
    }
    if (input.type === "lyre.stream.input") {
      // The lease's grant decides, never the frame. A `view` lease is refused
      // here, so a client cannot upgrade itself by simply asking to control.
      if (bound.target.grant !== "control") throw new Error("STREAM_INPUT_DENIED");
      const outcome = this.dependencies.engine.sendInput(session.sessionId, input.event);
      if (outcome.status === "denied") throw new Error(outcome.code);
      await socket.send(JSON.stringify({ ok: true }));
      return;
    }
    this.dependencies.engine.signalSession(session.sessionId, input.signal);
  }

  /**
   * Routes host signals for one engine session to the socket holding its
   * lease. Without a signal binder the session still opens; media signaling
   * simply never starts.
   */
  private bindViewer(socket: PreviewSocket, token: string, engineSessionId: string): void {
    const signals = this.dependencies.signals;
    if (!signals) return;
    this.releaseViewer(socket);
    const unsubscribe = signals.bindViewer(engineSessionId, (signal) => {
      void Promise.resolve(
        socket.send(
          JSON.stringify(
            StreamRelaySignalMessageSchema.parse({ type: "lyre.stream.signal", signal }),
          ),
        ),
      ).catch(() => socket.close());
    });
    this.viewerBindings.set(socket, { token, unsubscribe });
  }

  private releaseViewer(socket: PreviewSocket): void {
    const binding = this.viewerBindings.get(socket);
    if (!binding) return;
    this.viewerBindings.delete(socket);
    binding.unsubscribe();
  }

  private releaseViewers(token: string): void {
    for (const [socket, binding] of Array.from(this.viewerBindings)) {
      if (binding.token !== token) continue;
      this.viewerBindings.delete(socket);
      binding.unsubscribe();
    }
  }

  close(): void {
    this.closed = true;
    this.sessions.close();
    for (const socket of Array.from(this.viewerBindings.keys())) this.releaseViewer(socket);
    for (const socket of this.sockets) socket.close(1001);
    this.sockets.clear();
    this.principals.clear();
    this.engineSessions.clear();
  }
}
