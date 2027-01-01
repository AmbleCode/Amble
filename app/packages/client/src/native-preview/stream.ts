import { fromAmbleWire } from "@getpaseo/protocol/amble-wire-names";
import {
  createNativePreviewStreamReader,
  isNativePreviewStreamRecord,
  NativePreviewStreamStateSchema,
  type NativePreviewStreamRequest,
  type NativePreviewStreamUnit,
} from "@getpaseo/protocol/native-preview-stream";
import type { NativePreviewBinding } from "@getpaseo/protocol/native-preview";
import type { NativeSimulatorTransport } from "./index.js";

export type { NativePreviewStreamUnit } from "@getpaseo/protocol/native-preview-stream";

export interface NativeSimulatorStreamListener {
  /** Resolving tells the host these pictures are consumed and more may be sent. */
  units(units: NativePreviewStreamUnit[]): void | Promise<void>;
  /** No more pictures will come; screenshots keep working on the same session. */
  ended(reason: "unavailable" | "ended"): void;
}
export interface NativeSimulatorStreamControl {
  /** Starting again replaces the previous stream. */
  start(
    listener: NativeSimulatorStreamListener,
    options?: { maxDimension?: number },
  ): { stop(): void };
}

/**
 * Splits pushed video off the shared preview channel, so screenshot and input replies are
 * matched exactly as they are without video.
 */
export function createNativeStreamDemux(transport: NativeSimulatorTransport) {
  const others = new Set<(data: string | ArrayBuffer) => void>();
  let binding: NativePreviewBinding | undefined;
  let numbers = 0;
  let current:
    | {
        number: number;
        listener: NativeSimulatorStreamListener;
        reader: ReturnType<typeof createNativePreviewStreamReader>;
        queue: Promise<unknown>;
      }
    | undefined;

  const send = (request: NativePreviewStreamRequest, stream: NonNullable<typeof current>): void => {
    void transport.send(JSON.stringify(request)).catch(() => finish(stream, "ended"));
  };
  const ids = (stream: number) => ({
    sessionId: binding!.sessionId,
    grantId: binding!.grantId,
    generation: binding!.generation,
    stream,
  });
  const finish = (stream: typeof current, reason: "unavailable" | "ended") => {
    if (!stream || current !== stream) return;
    current = undefined;
    stream.listener.ended(reason);
  };
  const stop = (stream: typeof current) => {
    if (!stream || current !== stream) return;
    current = undefined;
    send({ type: "lyre.native.stream.stop", ...ids(stream.number) }, stream);
  };

  const off = transport.message((data) => {
    if (data instanceof ArrayBuffer && isNativePreviewStreamRecord(data)) {
      const stream = current;
      if (!stream) return;
      let batch: ReturnType<typeof stream.reader.push>;
      try {
        batch = stream.reader.push(data);
      } catch {
        stop(stream);
        stream.listener.ended("ended");
        return;
      }
      if (!batch) return;
      const { units, bytes } = batch;
      stream.queue = stream.queue.then(async () => {
        if (current !== stream) return undefined;
        try {
          await stream.listener.units(units);
        } catch {
          stop(stream);
          stream.listener.ended("ended");
          return undefined;
        }
        if (current === stream)
          send({ type: "lyre.native.stream.ack", ...ids(stream.number), bytes }, stream);
        return undefined;
      });
      return;
    }
    if (typeof data === "string" && data.includes('"lyre.native.stream.state"')) {
      let state;
      try {
        state = NativePreviewStreamStateSchema.safeParse(fromAmbleWire(JSON.parse(data)));
      } catch {
        state = undefined;
      }
      if (state?.success) {
        const stream = current;
        if (stream && state.data.stream === stream.number && state.data.state !== "started")
          finish(stream, state.data.state);
        return;
      }
    }
    for (const listener of others) listener(data);
  });

  const control: NativeSimulatorStreamControl = {
    start(listener, options) {
      if (!binding) throw new Error("PREVIEW_DISCONNECTED");
      // Number first: the host only accepts rising stream numbers.
      const stream = {
        number: ++numbers,
        listener,
        reader: createNativePreviewStreamReader(numbers),
        queue: Promise.resolve() as Promise<unknown>,
      };
      current = stream;
      send(
        {
          type: "lyre.native.stream.start",
          ...ids(stream.number),
          ...(options?.maxDimension
            ? { maxDimension: Math.min(7680, Math.max(240, Math.round(options.maxDimension))) }
            : {}),
        },
        stream,
      );
      return { stop: () => stop(stream) };
    },
  };

  return {
    transport: {
      send: (data: string | ArrayBuffer) => transport.send(data),
      message(listener: (data: string | ArrayBuffer) => void) {
        others.add(listener);
        return () => {
          others.delete(listener);
        };
      },
      closed: (listener: (code: number) => void) => transport.closed(listener),
      close: () => transport.close(),
    } satisfies NativeSimulatorTransport,
    control,
    bind(value: NativePreviewBinding) {
      binding = value;
    },
    dispose() {
      off();
      const stream = current;
      current = undefined;
      stream?.listener.ended("ended");
    },
  };
}
