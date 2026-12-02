import type { Duplex } from "node:stream";
import type { StreamInputEvent, StreamInputOutcome } from "@getpaseo/protocol/remote-desktop";
import {
  SecureDesktopDecoder,
  secureDesktopHello,
  secureDesktopInput,
  type SecureDesktopPacket,
  type SecureDesktopSelection,
} from "./transport.js";
import { connectWindowsOwnerDesktop } from "./client.js";

export type { SecureDesktopPacket, SecureDesktopSelection } from "./transport.js";
export interface WindowsSecureDesktopSession {
  readonly selection: SecureDesktopSelection;
  isSecure(): boolean;
  attach(receive: (packet: SecureDesktopPacket) => void, failed: () => void): () => void;
  ack(sequence: number): void;
  input(event: StreamInputEvent): StreamInputOutcome;
  close(): void;
}

/** Only the trusted capture factory calls this after host-derived owner admission. */
export function openWindowsSecureDesktop(
  selection: SecureDesktopSelection,
  dependencies: { connect?: () => Duplex | null; timeoutMs?: number; platform?: string } = {},
): Promise<WindowsSecureDesktopSession | null> {
  if ((dependencies.platform ?? process.platform) !== "win32") return Promise.resolve(null);
  const socket = (dependencies.connect ?? connectWindowsOwnerDesktop)();
  if (!socket) return Promise.resolve(null);
  let resolveReady!: (session: WindowsSecureDesktopSession | null) => void;
  const ready = new Promise<WindowsSecureDesktopSession | null>((resolve) => {
    resolveReady = resolve;
  });
  let settled = false;
  let closed = false;
  let secure = false;
  let acknowledged: number | undefined;
  let awaiting: number | undefined;
  let lastAckAt = 0;
  let latest: SecureDesktopPacket | undefined;
  let receive: ((packet: SecureDesktopPacket) => void) | undefined;
  let failListener: (() => void) | undefined;
  const finish = (session: WindowsSecureDesktopSession | null) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    resolveReady(session);
  };
  const close = () => {
    if (closed) return;
    closed = true;
    latest = undefined;
    receive = undefined;
    socket.destroy();
    finish(null);
  };
  const fail = () => {
    const listener = failListener;
    failListener = undefined;
    close();
    listener?.();
  };
  const deliver = (packet: SecureDesktopPacket) => {
    if (!receive || awaiting !== undefined) {
      latest = packet;
      return;
    }
    if (packet.rgba) awaiting = packet.sequence;
    receive(packet);
  };
  const session: WindowsSecureDesktopSession = {
    selection,
    isSecure: () => secure && !closed,
    attach: (listener, failed) => {
      if (closed) {
        failed();
        return () => {};
      }
      receive = listener;
      failListener = failed;
      if (latest) {
        const packet = latest;
        latest = undefined;
        deliver(packet);
      }
      return () => {
        receive = undefined;
        failListener = undefined;
      };
    },
    ack: (sequence) => {
      if (closed || sequence !== awaiting) return;
      acknowledged = sequence;
      lastAckAt = Date.now();
      awaiting = undefined;
      socket.resume();
      if (latest) {
        const packet = latest;
        latest = undefined;
        deliver(packet);
      }
    },
    input: (event) => {
      if (
        closed ||
        !secure ||
        !selection.control ||
        acknowledged === undefined ||
        Date.now() - lastAckAt > 500 ||
        socket.writableLength > 64 * 1024
      )
        return { status: "denied", code: "STREAM_INPUT_DENIED" };
      const commands = secureDesktopInput(event, acknowledged);
      if (!commands) return { status: "denied", code: "STREAM_INPUT_DENIED" };
      try {
        socket.write(Buffer.concat(commands));
        return { status: "accepted" };
      } catch {
        fail();
        return { status: "denied", code: "STREAM_UNAVAILABLE" };
      }
    },
    close,
  };
  const decoder = new SecureDesktopDecoder((packet) => {
    if (closed) return;
    if (secure !== packet.secure) {
      acknowledged = undefined;
      lastAckAt = 0;
    }
    secure = packet.secure;
    finish(session);
    deliver(packet);
    if (awaiting !== undefined) socket.pause();
  });
  const timer = setTimeout(close, dependencies.timeoutMs ?? 1500);
  socket.once("connect", () => {
    try {
      socket.write(secureDesktopHello(selection));
    } catch {
      fail();
    }
  });
  socket.on("data", (chunk: Buffer) => {
    try {
      decoder.push(chunk);
    } catch {
      fail();
    }
  });
  socket.once("error", fail);
  socket.once("close", fail);
  return ready;
}
