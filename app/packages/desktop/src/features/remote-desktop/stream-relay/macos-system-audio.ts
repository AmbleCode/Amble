import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { join } from "node:path";
import { app } from "electron";

const MAX_FRAME_BYTES = (48_000 * 2 * 4) / 10;
const MAX_BUFFERED_BYTES = MAX_FRAME_BYTES * 4;
const START_TIMEOUT_MS = 6_000;

export interface MacSystemAudioSession {
  close(): void;
}

/** Only the selected, host-resolved display may start this bundled helper. */
export async function startMacSystemAudio(
  displayId: string,
  onFrame: (pcm: Uint8Array) => void,
  onEnded: () => void,
  options?: { spawnHelper?: (displayId: string) => ChildProcessWithoutNullStreams },
): Promise<MacSystemAudioSession | null> {
  if (!/^\d{1,10}$/.test(displayId)) return null;
  const helperPath = app.isPackaged
    ? join(process.resourcesPath, "native-desktop-audio", "amble-audio")
    : join(app.getAppPath(), "toolchain", "native-desktop-audio", "runtime", "amble-audio");
  let child: ChildProcessWithoutNullStreams;
  try {
    child =
      options?.spawnHelper?.(displayId) ??
      spawn(helperPath, [displayId], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  } catch {
    return null;
  }

  let closed = false;
  let started = false;
  let pending = Buffer.alloc(0);
  let finishStart!: (session: MacSystemAudioSession | null) => void;
  const result = new Promise<MacSystemAudioSession | null>((resolve) => {
    finishStart = resolve;
  });
  const timeout = setTimeout(() => end(), START_TIMEOUT_MS);
  timeout.unref?.();

  const close = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timeout);
    pending = Buffer.alloc(0);
    try {
      child.stdin.end();
    } catch {
      /* Helper may already have exited. */
    }
    const kill = setTimeout(() => {
      if (!child.killed) child.kill();
    }, 500);
    kill.unref?.();
  };
  const session: MacSystemAudioSession = { close };
  function end() {
    if (closed) return;
    const wasStarted = started;
    close();
    if (wasStarted) onEnded();
    else finishStart(null);
  }
  child.on("error", end);
  child.on("exit", end);
  child.stdout.on("data", (chunk: Buffer) => {
    if (closed) return;
    if (pending.length + chunk.length > MAX_BUFFERED_BYTES) return end();
    pending = Buffer.concat([pending, chunk]);
    while (pending.length >= 4) {
      const length = pending.readUInt32LE(0);
      if (length === 0 || length > MAX_FRAME_BYTES || length % 8 !== 0) return end();
      if (pending.length < 4 + length) break;
      const frame = Uint8Array.from(pending.subarray(4, 4 + length));
      pending = pending.subarray(4 + length);
      if (!started) {
        started = true;
        clearTimeout(timeout);
        finishStart(session);
      }
      try {
        onFrame(frame);
      } catch {
        return end();
      }
    }
  });
  // Status is deliberately not logged: native errors can include local paths.
  child.stderr.resume();
  return result;
}
