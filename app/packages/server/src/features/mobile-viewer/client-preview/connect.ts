import { connect, type Socket } from "node:net";
import { pipeline, Duplex } from "node:stream";
import type { PreviewSessions, PreviewTarget } from "./sessions.js";

interface ConnectionInput {
  sessions: PreviewSessions;
  principalId: string;
  token: string;
  target?: PreviewTarget;
}

/** The caller owns piping, error handling and downstream cleanup; no client-selected destination. */
export function connectPreviewService(input: ConnectionInput): Socket {
  const access = input.sessions.resolve(input);
  return connect({ host: "127.0.0.1", port: access.port, signal: access.signal });
}

interface BridgeInput extends ConnectionInput {
  /** An already authenticated, decrypted channel carrying app bytes only. */
  channel: Duplex;
  onClose(error: NodeJS.ErrnoException | null): void;
  onServiceWrite?(bytes: number): void;
}

/** Retains TCP read/write backpressure and acknowledges only completed service writes. */
function meteredDestination(service: Socket, acknowledge: (bytes: number) => void): Duplex {
  const destination = new Duplex({
    highWaterMark: service.readableHighWaterMark,
    read() {
      service.resume();
    },
    write(chunk: Buffer, _encoding, callback) {
      service.write(chunk, (error) => {
        if (!error) acknowledge(chunk.length);
        callback(error);
      });
    },
    final(callback) {
      if (service.writableEnded) callback();
      else service.end(callback);
    },
    destroy(error, callback) {
      service.destroy(error ?? undefined);
      callback(error);
    },
  });
  const data = (chunk: Buffer) => {
    if (!destination.push(chunk)) service.pause();
  };
  const end = () => destination.push(null);
  const error = (failure: Error) => destination.destroy(failure);
  const close = () => {
    if (!service.readableEnded) destination.destroy();
    service.off("data", data);
    service.off("end", end);
    service.off("error", error);
  };
  service.on("data", data);
  service.on("end", end);
  service.on("error", error);
  service.once("close", close);
  return destination;
}

/** One channel per TCP connection, including HTTP connections upgraded to WebSocket. */
export function bridgePreviewService(input: BridgeInput): void {
  let service: Socket;
  try {
    service = connectPreviewService(input);
  } catch (error) {
    input.channel.destroy();
    throw error;
  }
  // The same duplex closes both directions on revocation, transport failure or EOF.
  // pipeline propagates backpressure instead of buffering an unbounded message queue.
  const destination = input.onServiceWrite
    ? meteredDestination(service, input.onServiceWrite)
    : service;
  // Once response writes finish, end the request side of the circular bridge.
  // Request EOF closes the service only after its pending destination writes finish.
  const responseFinished = () => input.channel.push(null);
  const requestFinished = () => destination.destroy();
  if (input.onServiceWrite) {
    input.channel.once("finish", responseFinished);
    destination.once("finish", requestFinished);
  }
  pipeline(input.channel, destination, input.channel, (error) => {
    input.channel.off("finish", responseFinished);
    destination.off("finish", requestFinished);
    input.onClose(error);
  });
}
