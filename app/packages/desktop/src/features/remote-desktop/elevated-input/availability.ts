import { connect as netConnect } from "node:net";
import type { Duplex } from "node:stream";
import {
  ELEVATED_PIPE_PATH,
  ElevatedPipeDecoder,
  elevatedProbeFrame,
} from "@getpaseo/protocol/desktop-elevated-pipe";
import { connectElevatedPipe } from "./pipe-connect.js";

export interface ElevatedProbeOptions {
  path?: string;
  platform?: NodeJS.Platform;
  timeoutMs?: number;
  /** How long an answer is reused. The settings screen asks on every render. */
  cacheMs?: number;
  now?: () => number;
  /** Test seam; production connects through the installed service program. */
  connect?: (path: string) => Duplex;
}

/** A promise settled from outside, so one `settle` function owns its single resolution. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/**
 * A probe that is true only when the service pipe exists and answers a hello.
 * It sends a keyless hello, which a real service refuses as malformed, so no
 * device identity is needed and nothing is granted. It never throws.
 */
export function createElevatedInputProbe(
  options: ElevatedProbeOptions = {},
): () => Promise<boolean> {
  const platform = options.platform ?? process.platform;
  const path = options.path ?? ELEVATED_PIPE_PATH;
  const timeoutMs = options.timeoutMs ?? 1000;
  const cacheMs = options.cacheMs ?? 3000;
  const now = options.now ?? Date.now;
  // A given path is a test's own pipe.
  const connect =
    options.connect ??
    (options.path ? (target: string) => netConnect(target) : () => connectElevatedPipe());
  let cached: { at: number; value: boolean } | undefined;
  let inFlight: Promise<boolean> | undefined;

  const ask = (): Promise<boolean> => {
    const { promise, resolve } = deferred<boolean>();
    let socket: Duplex | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let settled = false;
    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      try {
        socket?.destroy();
      } catch {
        // Closing a probe socket cannot matter to the answer.
      }
      resolve(value);
    };
    try {
      timer = setTimeout(() => finish(false), timeoutMs);
      const decoder = new ElevatedPipeDecoder();
      socket = connect(path);
      socket.on("error", () => finish(false));
      socket.on("close", () => finish(false));
      socket.on("data", (chunk: Buffer) => {
        try {
          const [first] = decoder.push(chunk);
          if (first) finish(first.type === "refused" && first.code === "malformed");
        } catch {
          finish(false);
        }
      });
      socket.write(elevatedProbeFrame());
    } catch {
      finish(false);
    }
    return promise;
  };

  return async () => {
    try {
      if (platform !== "win32") return false;
      if (cached && now() - cached.at < cacheMs) return cached.value;
      inFlight ??= ask().finally(() => {
        inFlight = undefined;
      });
      const value = await inFlight;
      cached = { at: now(), value };
      return value;
    } catch {
      return false;
    }
  };
}

export const elevatedInputAvailable = createElevatedInputProbe();
