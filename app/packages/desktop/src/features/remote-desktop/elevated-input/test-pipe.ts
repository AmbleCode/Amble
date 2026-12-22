import { createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  ElevatedPipeDecoder,
  type ElevatedPipeFrame,
} from "@getpaseo/protocol/desktop-elevated-pipe";

let counter = 0;
export const testPipePath = () =>
  process.platform === "win32"
    ? `\\\\.\\pipe\\amble-elevated-test-${process.pid}-${++counter}`
    : join(tmpdir(), `amble-elevated-test-${process.pid}-${++counter}.sock`);

/** A stand-in service pipe: records the frames it receives and lets a test reply. */
export async function startTestService(
  onFrame?: (frame: ElevatedPipeFrame, socket: Socket) => void,
  raw?: (chunk: Buffer, socket: Socket) => void,
) {
  const path = testPipePath();
  const received: ElevatedPipeFrame[] = [];
  const sockets = new Set<Socket>();
  const server: Server = createServer((socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    socket.on("error", () => undefined);
    const decoder = new ElevatedPipeDecoder();
    socket.on("data", (chunk) => {
      if (raw) return raw(chunk, socket);
      try {
        for (const frame of decoder.push(chunk)) {
          received.push(frame);
          onFrame?.(frame, socket);
        }
      } catch {
        socket.destroy();
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(path, resolve));
  return {
    path,
    received,
    sockets,
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}
