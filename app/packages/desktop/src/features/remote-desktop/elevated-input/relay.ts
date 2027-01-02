import { connect as netConnect } from "node:net";
import type { Duplex } from "node:stream";
import {
  ELEVATED_PIPE_PATH,
  ElevatedPipeDecoder,
  encodeElevatedPipeFrame,
  type ElevatedPipeFrame,
} from "@getpaseo/protocol/desktop-elevated-pipe";
import { connectElevatedPipe } from "./pipe-connect.js";

/**
 * Relays one viewing device's frames to the elevated input service and back.
 *
 * The daemon, this process and every agent are untrusted here: they carry
 * bytes and hold no device key. The relay checks only framing and order, so a
 * misbehaving peer is cut off; the service decides everything else. A session
 * exists only for a control session on the native owner connection, and it is
 * re-checked on every frame. When the pipe is absent, refuses, or stalls, the
 * caller keeps today's protected-window message path.
 */

export interface ElevatedViewerChannel {
  /** One whole frame for the viewing device. */
  send(frame: Uint8Array): void;
  /** Called once when the relay session is over, for any reason. */
  end(reason: ElevatedRelayEnd): void;
}

export type ElevatedRelayEnd =
  | "closed"
  /** The service said it does not know the device and closed. Not a refusal. */
  | "pending"
  | "refused"
  | "malformed"
  | "overload"
  | "timeout"
  | "replaced"
  | "revoked";

export type ElevatedRelayOpen = "opened" | "denied" | "unavailable" | "busy";

export interface ElevatedInputRelayOptions {
  /** True only for a live control session on the native owner connection. */
  isControlSession(sessionId: string): boolean;
  path?: string;
  /** The key a viewing device said hello with, for revocation. */
  onDeviceKey?: (sessionId: string, key: Uint8Array) => void;
  /** Test seam; production connects through the installed service program. */
  connect?: (path: string) => Duplex;
  maxSessions?: number;
  connectTimeoutMs?: number;
  /** From the first frame until the service reports READY. */
  handshakeTimeoutMs?: number;
  idleTimeoutMs?: number;
  maxQueuedBytes?: number;
}

type Phase = "start" | "hello-sent" | "proof-sent" | "ready";

interface RelaySession {
  deviceId: string;
  sessionId: string;
  channel: ElevatedViewerChannel;
  socket: Duplex;
  fromViewer: ElevatedPipeDecoder;
  fromService: ElevatedPipeDecoder;
  phase: Phase;
  serviceSeen: "none" | "hello" | "ready";
  timer: ReturnType<typeof setTimeout> | undefined;
  done: boolean;
}

const VIEWER_FRAMES = new Set<ElevatedPipeFrame["type"]>([
  "hello-device",
  "device-proof",
  "sealed-input",
]);

/** A promise settled from outside, so one `settle` function owns its single resolution. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

export function createElevatedInputRelay(options: ElevatedInputRelayOptions) {
  const path = options.path ?? ELEVATED_PIPE_PATH;
  // A given path is a test's own pipe.
  const connect =
    options.connect ??
    (options.path ? (target: string) => netConnect(target) : () => connectElevatedPipe());
  const maxSessions = options.maxSessions ?? 4;
  const connectTimeoutMs = options.connectTimeoutMs ?? 2000;
  const handshakeTimeoutMs = options.handshakeTimeoutMs ?? 10_000;
  const idleTimeoutMs = options.idleTimeoutMs ?? 300_000;
  const maxQueuedBytes = options.maxQueuedBytes ?? 64 * 1024;
  const sessions = new Map<string, RelaySession>();

  const end = (session: RelaySession, reason: ElevatedRelayEnd) => {
    if (session.done) return;
    session.done = true;
    if (session.timer) clearTimeout(session.timer);
    if (sessions.get(session.deviceId) === session) sessions.delete(session.deviceId);
    try {
      session.socket.destroy();
    } catch {
      // Already gone.
    }
    try {
      session.channel.end(reason);
    } catch {
      // The viewer channel is the caller's to clean up.
    }
  };

  const arm = (session: RelaySession) => {
    if (session.timer) clearTimeout(session.timer);
    const wait = session.phase === "ready" ? idleTimeoutMs : handshakeTimeoutMs;
    session.timer = setTimeout(() => end(session, "timeout"), wait);
  };

  const controlLive = (session: RelaySession) => {
    try {
      return options.isControlSession(session.sessionId);
    } catch {
      return false;
    }
  };

  const fromService = (session: RelaySession, chunk: Buffer) => {
    // Checked in this direction too: what the service sends may be a picture of the screen.
    if (!controlLive(session)) return end(session, "revoked");
    let frames: ElevatedPipeFrame[];
    try {
      frames = session.fromService.push(chunk);
    } catch {
      end(session, "malformed");
      return;
    }
    for (const frame of frames) {
      if (session.done) return;
      const allowed =
        (frame.type === "hello-service" && session.serviceSeen === "none") ||
        (frame.type === "ready" &&
          session.serviceSeen === "hello" &&
          session.phase === "proof-sent") ||
        frame.type === "refused" ||
        // Only as the answer to the device's hello, once, from the service to the device.
        (frame.type === "enroll-pending" &&
          session.serviceSeen === "none" &&
          session.phase === "hello-sent") ||
        (frame.type === "sealed-input" && session.serviceSeen === "ready");
      if (!allowed) return end(session, "malformed");
      if (frame.type === "hello-service") session.serviceSeen = "hello";
      if (frame.type === "ready") {
        session.serviceSeen = "ready";
        session.phase = "ready";
      }
      session.channel.send(encodeElevatedPipeFrame(frame));
      if (frame.type === "refused") return end(session, "refused");
      if (frame.type === "enroll-pending") return end(session, "pending");
      arm(session);
    }
  };

  const api = {
    /** Opens the service connection for a viewing device, replacing its previous one. */
    open(input: {
      deviceId: string;
      sessionId: string;
      channel: ElevatedViewerChannel;
    }): Promise<ElevatedRelayOpen> {
      try {
        if (!options.isControlSession(input.sessionId)) return Promise.resolve("denied");
      } catch {
        return Promise.resolve("denied");
      }
      const previous = sessions.get(input.deviceId);
      if (!previous && sessions.size >= maxSessions) return Promise.resolve("busy");
      if (previous) end(previous, "replaced");
      const { promise, resolve } = deferred<ElevatedRelayOpen>();
      let socket: Duplex;
      try {
        socket = connect(path);
      } catch {
        return Promise.resolve("unavailable");
      }
      const session: RelaySession = {
        ...input,
        socket,
        fromViewer: new ElevatedPipeDecoder(),
        fromService: new ElevatedPipeDecoder(),
        phase: "start",
        serviceSeen: "none",
        timer: undefined,
        done: false,
      };
      let opened = false;
      let connectTimer: ReturnType<typeof setTimeout> | undefined;
      /** The one place the open resolves; later events are the session's. */
      const settle = (result: ElevatedRelayOpen) => {
        opened = true;
        clearTimeout(connectTimer);
        if (result !== "opened") {
          session.done = true;
          socket.destroy();
        }
        resolve(result);
      };
      connectTimer = setTimeout(() => {
        if (!opened) settle("unavailable");
      }, connectTimeoutMs);
      const onOpen = () => {
        if (opened) return;
        if (sessions.has(input.deviceId) || sessions.size >= maxSessions) {
          settle("busy");
          return;
        }
        sessions.set(input.deviceId, session);
        arm(session);
        settle("opened");
      };
      const onGone = () => {
        if (opened) end(session, "closed");
        else settle("unavailable");
      };
      socket.once("connect", onOpen);
      socket.on("data", (chunk: Buffer) => {
        if (opened && !session.done) fromService(session, chunk);
      });
      socket.on("error", onGone);
      socket.on("close", onGone);
      return promise;
    },

    /** Bytes from the viewing device. Returns false when the session ended. */
    fromViewer(deviceId: string, bytes: Uint8Array): boolean {
      const session = sessions.get(deviceId);
      if (!session || session.done) return false;
      if (!controlLive(session)) {
        end(session, "revoked");
        return false;
      }
      let frames: ElevatedPipeFrame[];
      try {
        frames = session.fromViewer.push(bytes);
      } catch {
        end(session, "malformed");
        return false;
      }
      for (const frame of frames) {
        const ordered =
          (frame.type === "hello-device" && session.phase === "start") ||
          (frame.type === "device-proof" && session.phase === "hello-sent") ||
          (frame.type === "sealed-input" && session.phase === "ready");
        if (!VIEWER_FRAMES.has(frame.type) || !ordered) {
          end(session, "malformed");
          return false;
        }
        if (frame.type === "hello-device") {
          session.phase = "hello-sent";
          options.onDeviceKey?.(session.sessionId, frame.deviceKey);
        }
        // The service must have sent its hello before the proof is acceptable.
        if (frame.type === "device-proof") {
          if (session.serviceSeen !== "hello") {
            end(session, "malformed");
            return false;
          }
          session.phase = "proof-sent";
        }
        if (session.socket.writableLength > maxQueuedBytes) {
          end(session, "overload");
          return false;
        }
        session.socket.write(encodeElevatedPipeFrame(frame));
        arm(session);
      }
      return true;
    },

    close(deviceId: string, reason: ElevatedRelayEnd = "closed"): void {
      const session = sessions.get(deviceId);
      if (session) end(session, reason);
    },

    /** The control session ended or was revoked: no frame outlives it. */
    closeSession(sessionId: string): void {
      for (const session of Array.from(sessions.values()))
        if (session.sessionId === sessionId) end(session, "revoked");
    },

    closeAll(): void {
      for (const session of Array.from(sessions.values())) end(session, "closed");
    },

    get size(): number {
      return sessions.size;
    },
  };
  return api;
}

export type ElevatedInputRelay = ReturnType<typeof createElevatedInputRelay>;
