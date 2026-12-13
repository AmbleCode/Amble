// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { WebSocket } from "ws";

import type { LiveCallTransport } from "./types.js";

/** The part of a socket a live call uses, so a test can hand in a fake. */
export interface LiveCallSocket {
  on(event: "open", handler: () => void): void;
  on(event: "message", handler: (data: unknown) => void): void;
  on(event: "close", handler: (code: number, reason: Buffer | string) => void): void;
  on(event: "error", handler: (error: Error) => void): void;
  send(data: string): void;
  close(): void;
}

export type LiveCallSocketFactory = (
  url: string,
  headers: Record<string, string>,
) => LiveCallSocket;

const defaultFactory: LiveCallSocketFactory = (url, headers) =>
  new WebSocket(url, { headers }) as unknown as LiveCallSocket;

function textOf(data: unknown): string {
  if (typeof data === "string") return data;
  if (Buffer.isBuffer(data)) return data.toString("utf8");
  if (Array.isArray(data)) return Buffer.concat(data as Buffer[]).toString("utf8");
  return String(data);
}

/**
 * A live call's socket. The provider key travels only in this connection's headers (or its
 * URL, for Gemini), never in a frame, a log line or a relay.
 */
export function createWebSocketTransport(params: {
  url: string;
  headers: Record<string, string>;
  factory?: LiveCallSocketFactory;
}): LiveCallTransport {
  const socket = (params.factory ?? defaultFactory)(params.url, params.headers);
  const messageHandlers: Array<(data: string) => void> = [];
  const closeHandlers: Array<(event: { code: number; reason: string }) => void> = [];
  const errorHandlers: Array<(error: Error) => void> = [];

  socket.on("message", (data) => {
    const text = textOf(data);
    for (const handler of messageHandlers) handler(text);
  });
  socket.on("close", (code, reason) => {
    const text = typeof reason === "string" ? reason : reason.toString("utf8");
    for (const handler of closeHandlers) handler({ code, reason: text });
  });
  socket.on("error", (error) => {
    for (const handler of errorHandlers) handler(error);
  });

  return {
    connect: () =>
      new Promise<void>((resolve, reject) => {
        let settled = false;
        socket.on("open", () => {
          settled = true;
          resolve();
        });
        socket.on("error", (error) => {
          if (settled) return;
          settled = true;
          reject(error);
        });
        socket.on("close", (code) => {
          if (settled) return;
          settled = true;
          reject(new Error(`Live call socket closed before it opened (${code})`));
        });
      }),
    send: (text) => socket.send(text),
    close: () => socket.close(),
    onMessage: (handler) => {
      messageHandlers.push(handler);
    },
    onClose: (handler) => {
      closeHandlers.push(handler);
    },
    onError: (handler) => {
      errorHandlers.push(handler);
    },
  };
}
