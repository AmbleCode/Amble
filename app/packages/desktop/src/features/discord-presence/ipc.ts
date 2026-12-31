import { randomUUID } from "node:crypto";
import { createConnection, type Socket } from "node:net";
import path from "node:path";

// Wire format: https://docs.discord.com/developers/topics/rpc#rpc-over-ipc
const HANDSHAKE = 0;
const FRAME = 1;
const CLOSE = 2;
const PING = 3;
const PONG = 4;
const HEADER_BYTES = 8;
const MAX_PAYLOAD_BYTES = 64 * 1024;

interface Activity {
  type: 0;
  details: "Using Amble";
  timestamps: { start: number };
  state?: string;
}

interface PendingReply {
  matches: (message: Record<string, unknown>) => boolean;
  finish: (received: boolean) => void;
}

function encodeFrame(opcode: number, body: Buffer): Buffer {
  const header = Buffer.alloc(HEADER_BYTES);
  header.writeUInt32LE(opcode, 0);
  header.writeUInt32LE(body.length, 4);
  return Buffer.concat([header, body]);
}

export function discordIpcPaths(): string[] {
  const directory =
    process.env.XDG_RUNTIME_DIR ||
    process.env.TMPDIR ||
    process.env.TMP ||
    process.env.TEMP ||
    "/tmp";
  return Array.from({ length: 10 }, (_, index) =>
    process.platform === "win32"
      ? `\\\\?\\pipe\\discord-ipc-${index}`
      : path.join(directory, `discord-ipc-${index}`),
  );
}

export class DiscordIpc {
  private readonly disconnected = new AbortController();
  private buffer: Buffer = Buffer.alloc(0);
  private pending: PendingReply | undefined;

  constructor(private readonly socket: Socket) {
    socket.on("data", (chunk: Buffer) => this.receive(chunk));
    socket.on("error", () => this.close());
    socket.on("close", () => this.close());
  }

  get closed(): AbortSignal {
    return this.disconnected.signal;
  }

  close(): void {
    this.socket.destroy();
    this.disconnected.abort();
  }

  handshake(applicationId: string, signal: AbortSignal): Promise<boolean> {
    return this.request(
      HANDSHAKE,
      { v: 1, client_id: applicationId },
      (message) => message.cmd === "DISPATCH" && message.evt === "READY",
      signal,
    );
  }

  setActivity(activity: Activity | null, signal: AbortSignal): Promise<boolean> {
    const nonce = randomUUID();
    return this.request(
      FRAME,
      { cmd: "SET_ACTIVITY", nonce, args: { pid: process.pid, ...(activity && { activity }) } },
      (message) => message.cmd === "SET_ACTIVITY" && message.nonce === nonce,
      signal,
    );
  }

  private request(
    opcode: number,
    body: object,
    matches: PendingReply["matches"],
    signal: AbortSignal,
  ): Promise<boolean> {
    const lifetime = AbortSignal.any([signal, this.closed]);
    if (lifetime.aborted) return Promise.resolve(false);
    return new Promise((resolve) => {
      const abort = () => finish(false);
      const finish = (received: boolean) => {
        this.pending = undefined;
        lifetime.removeEventListener("abort", abort);
        resolve(received);
      };
      this.pending = { matches, finish };
      lifetime.addEventListener("abort", abort, { once: true });
      this.socket.write(encodeFrame(opcode, Buffer.from(JSON.stringify(body))));
    });
  }

  private receive(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= HEADER_BYTES) {
      const opcode = this.buffer.readUInt32LE(0);
      const length = this.buffer.readUInt32LE(4);
      if (length > MAX_PAYLOAD_BYTES || opcode === CLOSE) {
        this.close();
        return;
      }
      const end = HEADER_BYTES + length;
      if (this.buffer.length < end) return;
      const body = this.buffer.subarray(HEADER_BYTES, end);
      this.buffer = this.buffer.subarray(end);

      if (opcode === PING) {
        this.socket.write(encodeFrame(PONG, Buffer.alloc(0)));
        continue;
      }
      if (opcode !== FRAME || !this.pending) continue;
      try {
        const message: unknown = JSON.parse(body.toString("utf8"));
        if (!message || typeof message !== "object") continue;
        const reply = message as Record<string, unknown>;
        if (this.pending.matches(reply)) this.pending.finish(reply.evt !== "ERROR");
      } catch {
        this.close();
        return;
      }
    }
  }
}

export async function openDiscordIpc(
  paths: readonly string[],
  applicationId: string,
  signal: AbortSignal,
): Promise<DiscordIpc | undefined> {
  for (const endpoint of paths) {
    if (signal.aborted) return;
    const ipc = new DiscordIpc(createConnection(endpoint));
    // Writes queue until the local socket connects. A refused socket simply closes.
    if (await ipc.handshake(applicationId, signal)) return ipc;
    ipc.close();
  }
  return undefined;
}
