/**
 * The scrcpy server (Apache-2.0, Genymobile/scrcpy), run unmodified on the leased emulator and
 * driven by the Tango libraries (MIT, yume-chan/ya-webadb). Every byte goes through the local adb
 * server with a forward tunnel, so Amble opens no listener. Only emulators are ever addressed.
 */
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { AdbServerClient } from "@yume-chan/adb";
import { AdbScrcpyClient, AdbScrcpyOptions3_3_3 } from "@yume-chan/adb-scrcpy";
import { AdbServerNodeTcpConnector } from "@yume-chan/adb-server-node-tcp";
import {
  AndroidMotionEventAction,
  ScrcpyInstanceId,
  ScrcpyPointerId,
  type ScrcpyMediaStreamPacket,
} from "@yume-chan/scrcpy";
import { ReadableStream, WritableStream } from "@yume-chan/stream-extra";

/** Pinned: the server and the client library must agree on this version. */
export const SCRCPY_SERVER = {
  version: "3.3.3",
  url: "https://github.com/Genymobile/scrcpy/releases/download/v3.3.3/scrcpy-server-v3.3.3",
  sha256: "7e70323ba7f259649dd4acce97ac4fefbae8102b2c6d91e2e7be613fd5354be0",
  bytes: 90_164,
} as const;
const START_TIMEOUT_MS = 20_000;

function matches(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength === SCRCPY_SERVER.bytes &&
    createHash("sha256").update(bytes).digest("hex") === SCRCPY_SERVER.sha256
  );
}

/** The verified server, downloaded once. The bytes returned are the bytes that were checked. */
export async function loadScrcpyServer(
  directory: string,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
): Promise<Uint8Array> {
  const file = path.join(directory, `scrcpy-server-v${SCRCPY_SERVER.version}`);
  const cached = await readFile(file).catch(() => null);
  if (cached && matches(cached)) return cached;
  const response = await fetcher(SCRCPY_SERVER.url, { signal });
  if (!response.ok) throw new Error("NATIVE_SCRCPY_DOWNLOAD_FAILED");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!matches(bytes)) throw new Error("NATIVE_SCRCPY_CHECKSUM_MISMATCH");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const temporary = `${file}.${randomUUID()}`;
  try {
    await writeFile(temporary, bytes, { mode: 0o600 });
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
  return bytes;
}

/** The local adb server the SDK's own commands use, from the same environment they get. */
export function androidAdbServerPort(env: NodeJS.ProcessEnv): number {
  const socket = env.ADB_SERVER_SOCKET;
  let port = env.ANDROID_ADB_SERVER_PORT || "5037";
  if (socket) {
    const local = /^tcp:(?:(?:localhost|127\.0\.0\.1):)?([0-9]+)$/u.exec(socket)?.[1];
    if (!local) throw new Error("NATIVE_SCRCPY_UNAVAILABLE");
    port = local;
  }
  const value = Number(port);
  if (!Number.isInteger(value) || value < 1 || value > 65_535)
    throw new Error("NATIVE_SCRCPY_UNAVAILABLE");
  return value;
}

export interface AndroidScrcpyVideoOptions {
  bitRate: number;
  maxFps: number;
  /** Longest side of the picture; 0 keeps the screen's size. */
  maxSize: number;
}

export interface AndroidScrcpyVideoSession {
  readonly packets: {
    getReader(): {
      read(): Promise<{ done: boolean; value?: ScrcpyMediaStreamPacket | undefined }>;
      cancel(): Promise<void>;
    };
  };
  /** Restarts the encoder, which sends the parameter sets and a key picture again. */
  resetVideo(): Promise<void>;
  close(): Promise<void>;
}

export type AndroidTouchAction = "down" | "move" | "up" | "cancel";

export interface AndroidScrcpyControlSession {
  /** Screen pixels in the display's current orientation, like `adb shell input`. */
  touch(action: AndroidTouchAction, x: number, y: number): Promise<void>;
  /** Puts the text on the emulator's clipboard and pastes it. */
  paste(text: string): Promise<void>;
  close(): Promise<void>;
}

export interface AndroidScrcpyTarget {
  serial: string;
  adbServerPort: number;
  /** Where the verified server is kept on the host. */
  directory: string;
  signal: AbortSignal;
}

async function start(input: AndroidScrcpyTarget, video: AndroidScrcpyVideoOptions | null) {
  if (!/^emulator-[0-9]{1,5}$/u.test(input.serial)) throw new Error("NATIVE_INPUT_INVALID");
  const server = await loadScrcpyServer(input.directory, input.signal);
  input.signal.throwIfAborted();
  const adb = await new AdbServerClient(
    new AdbServerNodeTcpConnector({ host: "127.0.0.1", port: input.adbServerPort }),
  ).createAdb({ serial: input.serial });
  // One socket name and one file per session, so sessions never touch each other's.
  let devicePath: string | undefined;
  const removeServer = async () => {
    if (devicePath) await adb.rm(devicePath).catch(() => {});
  };
  try {
    const scid = ScrcpyInstanceId.random();
    devicePath = `/data/local/tmp/amble-scrcpy-${scid.toOptionValue()}.jar`;
    await AdbScrcpyClient.pushServer(
      adb,
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(server);
          controller.close();
        },
      }),
      devicePath,
    );
    const client = await AdbScrcpyClient.start(
      adb,
      devicePath,
      new AdbScrcpyOptions3_3_3(
        {
          scid,
          tunnelForward: true,
          audio: false,
          control: true,
          // The library only reads the server's "clipboard set" reply with this on; what the
          // emulator then copies is read below and discarded. The video session needs neither.
          clipboardAutosync: video === null,
          video: video !== null,
          // Without video the device name would arrive on the control socket, where the library
          // does not expect it and would read it as device messages.
          sendDeviceMeta: video !== null,
          ...(video
            ? {
                videoCodec: "h264" as const,
                videoBitRate: video.bitRate,
                maxFps: video.maxFps,
                maxSize: video.maxSize,
              }
            : {}),
        },
        { version: SCRCPY_SERVER.version },
      ),
    );
    // The server is loaded; a session that is killed would otherwise leave its file behind.
    await removeServer();
    // Every stream must be read or the connection stalls.
    void client.output.pipeTo(new WritableStream()).catch(() => {});
    void client.clipboard?.pipeTo(new WritableStream()).catch(() => {});
    const close = async () => {
      await client.close().catch(() => {});
      await client.controller?.close().catch(() => {});
      await adb.close().catch(() => {});
    };
    return { client, close };
  } catch (error) {
    await removeServer();
    await adb.close().catch(() => {});
    throw error;
  }
}

/** Bounded start; a session that arrives after the caller gave up is closed. */
async function bounded<T extends { close(): Promise<void> }>(
  signal: AbortSignal,
  open: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const stop = AbortSignal.any([signal, AbortSignal.timeout(START_TIMEOUT_MS)]);
  stop.throwIfAborted();
  const work = open(stop);
  let onAbort = () => {};
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(new Error("NATIVE_SCRCPY_UNAVAILABLE"));
    stop.addEventListener("abort", onAbort, { once: true });
  });
  try {
    return await Promise.race([work, aborted]);
  } catch (error) {
    void work.then((late) => late.close()).catch(() => {});
    throw error;
  } finally {
    stop.removeEventListener("abort", onAbort);
  }
}

export function openAndroidScrcpyVideo(
  input: AndroidScrcpyTarget & { video: AndroidScrcpyVideoOptions },
): Promise<AndroidScrcpyVideoSession> {
  return bounded(input.signal, async (signal) => {
    const session = await start({ ...input, signal }, input.video);
    try {
      const stream = await session.client.videoStream;
      const controller = session.client.controller;
      if (!stream || !controller) throw new Error("NATIVE_SCRCPY_UNAVAILABLE");
      return {
        packets: stream.stream,
        resetVideo: () => controller.resetVideo(),
        close: session.close,
      };
    } catch (error) {
      await session.close();
      throw error;
    }
  });
}

export function openAndroidScrcpyControl(
  input: AndroidScrcpyTarget,
): Promise<AndroidScrcpyControlSession> {
  return bounded(input.signal, async (signal) => {
    const session = await start({ ...input, signal }, null);
    const controller = session.client.controller;
    if (!controller) {
      await session.close();
      throw new Error("NATIVE_SCRCPY_UNAVAILABLE");
    }
    const actions = {
      down: AndroidMotionEventAction.Down,
      move: AndroidMotionEventAction.Move,
      up: AndroidMotionEventAction.Up,
      cancel: AndroidMotionEventAction.Cancel,
    };
    let sequence = 0n;
    return {
      touch: (action, x, y) =>
        controller.injectTouch({
          action: actions[action],
          pointerId: ScrcpyPointerId.Finger,
          pointerX: x,
          pointerY: y,
          // Without video the server takes the point as a screen point and ignores these.
          videoWidth: 0xffff,
          videoHeight: 0xffff,
          pressure: action === "down" || action === "move" ? 1 : 0,
          actionButton: 0,
          buttons: 0,
        }),
      async paste(text) {
        sequence += 1n;
        // Resolves when the device confirms the clipboard was set.
        await controller.setClipboard({ sequence, paste: true, content: text });
      },
      close: session.close,
    };
  });
}
