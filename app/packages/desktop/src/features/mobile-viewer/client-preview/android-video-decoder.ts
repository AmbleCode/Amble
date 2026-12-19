/** Private Electron peer contract. No serial, target selection, credentials or input.
 * The daemon/RTC owner must supply the source only after exact native admission.
 * Structural types keep this factory injectable and serializable into the peer page.
 */
export interface AndroidEncodedVideoUnit {
  sourceId: string;
  sessionId: string;
  codec: string;
  format: "annex-b";
  width: number;
  height: number;
  bytes: Uint8Array;
  keyframe: boolean;
  sequence: number;
  timestampUs: number;
  timestampOrigin: "host-arrival";
  discontinuity: boolean;
  configurationGeneration: number;
}

export interface AndroidDecodedFrame {
  displayWidth: number;
  displayHeight: number;
  timestamp: number;
  close(): void;
}

export interface AndroidDecoderPlatform {
  createDecoder(callbacks: { output(frame: AndroidDecodedFrame): void; error(): void }): {
    configure(config: {
      codec: string;
      codedWidth: number;
      codedHeight: number;
      optimizeForLatency: true;
    }): void;
    decode(chunk: unknown): void;
    close(): void;
  };
  createChunk(input: { type: "key" | "delta"; timestamp: number; data: Uint8Array }): unknown;
  /** Draw on the existing peer canvas, attach its existing capture track and requestFrame.
   * Must resolve only after those operations; must not retain the VideoFrame.
   */
  paint(frame: AndroidDecodedFrame, current: () => boolean): Promise<void>;
  failed(code: "NATIVE_FRAME_INVALID" | "NATIVE_COMMAND_FAILED"): void;
}

/** One decode/paint in flight, no waiting queue. Successful submit is the exact
 * source/sequence acknowledgement. No flush-per-frame (it would require each next
 * frame to be a keyframe). A decoder that buffers indefinitely fails after 5s.
 * This function intentionally has no free runtime references, for peer embedding.
 */
export function createAndroidVideoDecoder(
  binding: { sourceId: string; sessionId: string; width: number; height: number },
  platform: AndroidDecoderPlatform,
) {
  if (
    !binding.sourceId ||
    !binding.sessionId ||
    !Number.isSafeInteger(binding.width) ||
    !Number.isSafeInteger(binding.height) ||
    binding.width < 1 ||
    binding.height < 1 ||
    binding.width > 7680 ||
    binding.height > 4320 ||
    binding.width * binding.height > 4_000_000
  )
    throw new Error("NATIVE_FRAME_INVALID");
  // Snapshot admission. Later mutation cannot select another source or viewport.
  const admitted = { ...binding };
  let closed = false;
  let sequence = -1;
  let timestamp = -1;
  let generation = 0;
  let codec = "";
  let epoch = 0;
  let decoder: ReturnType<AndroidDecoderPlatform["createDecoder"]> | undefined;
  let pending:
    | {
        resolve(ok: boolean): void;
        timer: ReturnType<typeof setTimeout>;
        timestamp: number;
        releaseFrame?: () => void;
      }
    | undefined;
  const close = () => {
    if (closed) return;
    closed = true;
    epoch++;
    if (pending) {
      clearTimeout(pending.timer);
      pending.releaseFrame?.();
      pending.resolve(false);
      pending = undefined;
    }
    try {
      decoder?.close();
    } catch {
      /* WebCodecs may already be closed after error. */
    }
    decoder = undefined;
  };
  const fail = (code: "NATIVE_FRAME_INVALID" | "NATIVE_COMMAND_FAILED") => {
    if (closed) return;
    close();
    platform.failed(code);
  };
  const output = (frame: AndroidDecodedFrame, decoderEpoch: number) => {
    const work = pending;
    const current = () => !closed && epoch === decoderEpoch && pending === work;
    if (!work || !current()) {
      frame.close();
      return;
    }
    if (work.releaseFrame) {
      frame.close();
      fail("NATIVE_FRAME_INVALID");
      return;
    }
    if (
      frame.displayWidth !== admitted.width ||
      frame.displayHeight !== admitted.height ||
      frame.timestamp !== work.timestamp
    ) {
      frame.close();
      fail("NATIVE_FRAME_INVALID");
      return;
    }
    let released = false;
    work.releaseFrame = () => {
      if (!released) {
        released = true;
        frame.close();
      }
    };
    void Promise.resolve()
      .then(async () => {
        if (!current()) return undefined;
        await platform.paint(frame, current);
        if (!current()) return undefined;
        clearTimeout(work.timer);
        work.releaseFrame?.();
        pending = undefined;
        work.resolve(true);
        return undefined;
      })
      .catch(() => {
        if (current()) fail("NATIVE_COMMAND_FAILED");
        return undefined;
      })
      .finally(() => work.releaseFrame?.());
  };
  return {
    close,
    submit(unit: AndroidEncodedVideoUnit): Promise<boolean> {
      if (closed || pending) return Promise.resolve(false);
      if (unit.sourceId !== admitted.sourceId || unit.sessionId !== admitted.sessionId)
        return Promise.resolve(false);
      if (
        unit.width !== admitted.width ||
        unit.height !== admitted.height ||
        unit.format !== "annex-b" ||
        unit.timestampOrigin !== "host-arrival" ||
        !/^avc1\.[0-9a-f]{6}$/i.test(unit.codec) ||
        !(unit.bytes instanceof Uint8Array) ||
        unit.bytes.byteLength < 5 ||
        unit.bytes.byteLength > 4 * 1024 * 1024 ||
        !(
          unit.bytes[0] === 0 &&
          unit.bytes[1] === 0 &&
          (unit.bytes[2] === 1 || (unit.bytes[2] === 0 && unit.bytes[3] === 1))
        ) ||
        !Number.isSafeInteger(unit.sequence) ||
        unit.sequence <= sequence ||
        !Number.isSafeInteger(unit.timestampUs) ||
        unit.timestampUs <= timestamp ||
        !Number.isSafeInteger(unit.configurationGeneration) ||
        unit.configurationGeneration < 1 ||
        typeof unit.keyframe !== "boolean" ||
        typeof unit.discontinuity !== "boolean"
      ) {
        fail("NATIVE_FRAME_INVALID");
        return Promise.resolve(false);
      }
      const changed =
        generation !== 0 && (generation !== unit.configurationGeneration || codec !== unit.codec);
      const gap = unit.sequence !== sequence + 1 || unit.discontinuity;
      const restart = !decoder || changed || gap;
      if (generation > unit.configurationGeneration) {
        fail("NATIVE_FRAME_INVALID");
        return Promise.resolve(false);
      }
      sequence = unit.sequence;
      timestamp = unit.timestampUs;
      // A fresh viewer can attach mid-stream. Deltas before the first keyframe
      // reference pictures it never saw, so consume them without output and
      // wait for the fresh keyframe. PNG preview remains live meanwhile.
      if (restart && !unit.keyframe) {
        if (decoder && (changed || gap)) {
          epoch++;
          try {
            decoder.close();
          } catch {
            /* WebCodecs may already be closed after error. */
          }
          decoder = undefined;
        }
        return Promise.resolve(true);
      }
      try {
        if (restart) {
          epoch++;
          decoder?.close();
          const decoderEpoch = epoch;
          decoder = platform.createDecoder({
            output: (frame) => output(frame, decoderEpoch),
            error: () => {
              if (epoch === decoderEpoch) fail("NATIVE_COMMAND_FAILED");
            },
          });
          decoder.configure({
            codec: unit.codec,
            codedWidth: admitted.width,
            codedHeight: admitted.height,
            optimizeForLatency: true,
          });
          generation = unit.configurationGeneration;
          codec = unit.codec;
        }
        // Copy before returning: caller mutation cannot change asynchronously decoded bytes.
        const chunk = platform.createChunk({
          type: unit.keyframe ? "key" : "delta",
          timestamp: unit.timestampUs,
          data: new Uint8Array(unit.bytes),
        });
        if (closed) return Promise.resolve(false);
        return new Promise<boolean>((resolve) => {
          const timer = setTimeout(() => fail("NATIVE_COMMAND_FAILED"), 5000);
          pending = { resolve, timer, timestamp: unit.timestampUs };
          try {
            decoder!.decode(chunk);
          } catch {
            fail("NATIVE_COMMAND_FAILED");
          }
        });
      } catch {
        fail("NATIVE_COMMAND_FAILED");
        return Promise.resolve(false);
      }
    },
  };
}
