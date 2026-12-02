import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";

export const SYSTEM_AUDIO_PACKET_BYTES = 38_400;
const BUFFER_BOUND = SYSTEM_AUDIO_PACKET_BYTES + 65_540;

/** Length framing is validated before bytes can reach the capture renderer. */
export class SystemAudioPackets {
  private pending = Buffer.alloc(0);

  push(chunk: Buffer): Buffer[] {
    if (this.pending.length + chunk.length > BUFFER_BOUND) throw new Error("STREAM_UNAVAILABLE");
    this.pending = Buffer.concat([this.pending, chunk]);
    const packets: Buffer[] = [];
    while (this.pending.length >= 4) {
      const length = this.pending.readUInt32LE(0);
      if (length < 8 || length > SYSTEM_AUDIO_PACKET_BYTES || length % 8 !== 0)
        throw new Error("STREAM_UNAVAILABLE");
      if (this.pending.length < length + 4) break;
      const packet = Buffer.from(this.pending.subarray(4, length + 4));
      for (let offset = 0; offset < length; offset += 4)
        if (!Number.isFinite(packet.readFloatLE(offset))) throw new Error("STREAM_UNAVAILABLE");
      packets.push(packet);
      this.pending = this.pending.subarray(length + 4);
    }
    return packets;
  }

  clear(): void {
    this.pending = Buffer.alloc(0);
  }
}

export interface SystemAudioCapture {
  start(): Promise<boolean>;
  ack(sequence: number): void;
  close(): void;
}

/** One selected whole-screen capture owns its helper, PCM and bounded IPC delivery. */
export function createSystemAudioCapture(options: {
  helperPath: string;
  displayId: string;
  send(packet: { sequence: number; pcm: Buffer }): void;
  onUnavailable(): void;
  spawnHelper?: (path: string, displayId: string) => ChildProcessWithoutNullStreams;
  timeoutMs?: number;
}): SystemAudioCapture {
  const spawnHelper =
    options.spawnHelper ??
    ((path, displayId) => spawn(path, [displayId], { stdio: ["pipe", "pipe", "pipe"] }));
  const packets = new SystemAudioPackets();
  let child: ChildProcessWithoutNullStreams | null = null;
  let closed = false;
  let ready = false;
  let helperReady = false;
  let status = "";
  let sequence = 0;
  let inFlight: number | null = null;
  let latest: Buffer | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let settle: ((ready: boolean) => void) | undefined;
  let starting: Promise<boolean> | undefined;
  const close = () => {
    if (closed) return;
    closed = true;
    ready = false;
    clearTimeout(timer);
    settle?.(false);
    settle = undefined;
    latest = null;
    packets.clear();
    const owned = child;
    child = null;
    owned?.stdin.end();
    owned?.kill();
    if (owned) {
      const killTimer = setTimeout(() => {
        if (owned.exitCode === null && owned.signalCode === null) owned.kill("SIGKILL");
      }, 1_000);
      killTimer.unref?.();
      owned.once("exit", () => clearTimeout(killTimer));
    }
  };
  const fail = () => {
    if (closed) return;
    const wasReady = ready;
    close();
    if (wasReady) options.onUnavailable();
  };
  const send = (pcm: Buffer) => {
    if (!ready || closed) return;
    if (inFlight !== null) {
      latest = pcm;
      return;
    }
    inFlight = ++sequence;
    timer = setTimeout(fail, options.timeoutMs ?? 2_000);
    timer.unref?.();
    try {
      options.send({ sequence, pcm });
    } catch {
      fail();
    }
  };
  const activate = () => {
    ready = true;
    clearTimeout(timer);
    settle?.(true);
    settle = undefined;
    const pcm = latest;
    latest = null;
    if (pcm) send(pcm);
  };
  return {
    start() {
      if (starting) return starting;
      if (
        closed ||
        !/^[1-9]\d{0,9}$/.test(options.displayId) ||
        Number(options.displayId) > 0xffffffff
      )
        return Promise.resolve(false);
      starting = new Promise<boolean>((resolve) => {
        settle = resolve;
        timer = setTimeout(fail, options.timeoutMs ?? 5_000);
        timer.unref?.();
        try {
          const owned = spawnHelper(options.helperPath, options.displayId);
          child = owned;
          owned.stdin.on("error", fail);
          owned.once("error", fail);
          owned.once("exit", fail);
          owned.stdout.on("data", (chunk: Buffer) => {
            if (closed) return;
            try {
              for (const packet of packets.push(chunk)) {
                if (!helperReady) latest = packet;
                else send(packet);
              }
            } catch {
              fail();
            }
          });
          owned.stderr.on("data", (chunk: Buffer) => {
            if (closed) return;
            status += chunk.toString("utf8");
            if (status.length > 1_024) {
              fail();
              return;
            }
            let newline = status.indexOf("\n");
            while (newline >= 0) {
              if (closed) return;
              const token = status.slice(0, newline);
              status = status.slice(newline + 1);
              if (token === "ready" && !helperReady) {
                helperReady = true;
                // The bundled helper emits this only after authorized SCStream
                // startCapture succeeds. A quiet computer need not emit PCM yet:
                // negotiate the destination track now so later sound can arrive.
                // Process existence alone still grants no readiness; real packets
                // retain framing/sample validation and their bounded ACK deadline.
                activate();
              } else {
                fail();
              }
              newline = status.indexOf("\n");
            }
          });
        } catch {
          fail();
        }
      });
      return starting;
    },
    ack(value) {
      if (closed || value !== inFlight) return;
      clearTimeout(timer);
      inFlight = null;
      const pending = latest;
      latest = null;
      if (pending) send(pending);
    },
    close,
  };
}
