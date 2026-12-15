/**
 * Types text Android's `input text` cannot, through the scrcpy server (Apache-2.0,
 * Genymobile/scrcpy) driven by the Tango libraries (MIT, yume-chan/ya-webadb): the text is put on
 * the emulator's clipboard and pasted. Traffic goes through the local adb server, so no port is
 * opened. Only the emulator Amble leased is ever addressed.
 */
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { AdbServerClient } from "@yume-chan/adb";
import { AdbScrcpyClient, AdbScrcpyOptions3_3_3 } from "@yume-chan/adb-scrcpy";
import { AdbServerNodeTcpConnector } from "@yume-chan/adb-server-node-tcp";
import { ReadableStream, WritableStream } from "@yume-chan/stream-extra";

/** Pinned: the server and the client library must agree on this version. */
export const SCRCPY_SERVER = {
  version: "3.3.3",
  url: "https://github.com/Genymobile/scrcpy/releases/download/v3.3.3/scrcpy-server-v3.3.3",
  sha256: "7e70323ba7f259649dd4acce97ac4fefbae8102b2c6d91e2e7be613fd5354be0",
  bytes: 90_164,
} as const;
const DEVICE_PATH = "/data/local/tmp/amble-scrcpy-server.jar";
const TIMEOUT_MS = 15_000;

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

export interface AndroidPasteSession {
  paste(text: string): Promise<void>;
  close(): Promise<void>;
}

async function openSession(input: {
  serial: string;
  adbServerPort: number;
  directory: string;
  signal: AbortSignal;
}): Promise<AndroidPasteSession> {
  const server = await loadScrcpyServer(input.directory, input.signal);
  const adb = await new AdbServerClient(
    new AdbServerNodeTcpConnector({ host: "127.0.0.1", port: input.adbServerPort }),
  ).createAdb({ serial: input.serial });
  try {
    await AdbScrcpyClient.pushServer(
      adb,
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(server);
          controller.close();
        },
      }),
      DEVICE_PATH,
    );
    const client = await AdbScrcpyClient.start(
      adb,
      DEVICE_PATH,
      new AdbScrcpyOptions3_3_3(
        { video: false, audio: false, control: true, clipboardAutosync: false },
        { version: SCRCPY_SERVER.version },
      ),
    );
    // Both streams must be read or the connection stalls.
    void client.output.pipeTo(new WritableStream()).catch(() => {});
    void client.clipboard?.pipeTo(new WritableStream()).catch(() => {});
    let sequence = 0n;
    return {
      async paste(text) {
        if (!client.controller) throw new Error("NATIVE_SCRCPY_UNAVAILABLE");
        sequence += 1n;
        // Resolves when the device confirms the clipboard was set.
        await client.controller.setClipboard({ sequence, paste: true, content: text });
      },
      async close() {
        await client.close().catch(() => {});
        await adb.close().catch(() => {});
      },
    };
  } catch (error) {
    await adb.close().catch(() => {});
    throw error;
  }
}

/** One lazily started session per running emulator. A failure is retried on the next paste. */
export function createAndroidPaste(input: {
  serial: string;
  adbServerPort: number;
  directory: string;
  signal: AbortSignal;
  open?: typeof openSession;
}) {
  const open = input.open ?? openSession;
  let session: Promise<AndroidPasteSession> | undefined;
  async function close(): Promise<void> {
    const current = session;
    session = undefined;
    await current?.then((value) => value.close()).catch(() => {});
  }
  input.signal.addEventListener("abort", () => void close(), { once: true });
  return {
    async paste(text: string, signal: AbortSignal): Promise<void> {
      const stop = AbortSignal.any([signal, input.signal, AbortSignal.timeout(TIMEOUT_MS)]);
      stop.throwIfAborted();
      session ??= open(input);
      const work = session.then((value) => {
        stop.throwIfAborted();
        return value.paste(text);
      });
      let onAbort = () => {};
      const aborted = new Promise<never>((_, reject) => {
        onAbort = () => reject(stop.reason);
        stop.addEventListener("abort", onAbort, { once: true });
      });
      try {
        await Promise.race([work, aborted]);
      } catch (error) {
        void close();
        throw error;
      } finally {
        stop.removeEventListener("abort", onAbort);
      }
    },
    close,
  };
}
