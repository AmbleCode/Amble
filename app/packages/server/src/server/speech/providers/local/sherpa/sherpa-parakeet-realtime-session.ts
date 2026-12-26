// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { EventEmitter } from "node:events";
import { v4 as uuidv4 } from "uuid";

import type { StreamingTranscriptionSession } from "../../../speech-provider.js";
import { pcm16lePeakAbs, pcm16leToFloat32 } from "../../../audio.js";
import { SherpaOfflineRecognizerEngine } from "./sherpa-offline-recognizer.js";

const DEFAULT_MIN_DECODE_INTERVAL_MS = 350;
// Never spend more than about a third of the worker's time on partial decodes:
// wait this many decode-lengths between partials so a slow CPU backs off
// instead of falling further behind (a decode blocks the whole worker).
const DECODE_BACKOFF_FACTOR = 2;

/**
 * Dictation session over the offline Parakeet recognizer.
 *
 * The open segment is re-decoded while the speaker talks, which gives
 * non-final partials. `commit()` hands the segment off to a serial queue, so
 * its final decode always runs after any in-flight partial and a late partial
 * can never land on the next segment's id.
 */
export class SherpaParakeetRealtimeTranscriptionSession
  extends EventEmitter
  implements StreamingTranscriptionSession
{
  private readonly engine: SherpaOfflineRecognizerEngine;
  private connected = false;

  public readonly requiredSampleRate: number;
  private currentSegmentId: string | null = null;
  private previousSegmentId: string | null = null;
  private lastPartialText = "";

  private pcm16: Buffer = Buffer.alloc(0);
  private nextPartialAt = 0;
  private partialInFlight = false;
  private queue: Promise<void> = Promise.resolve();
  private readonly minDecodeIntervalMs: number;

  constructor(params: { engine: SherpaOfflineRecognizerEngine; minDecodeIntervalMs?: number }) {
    super();
    this.engine = params.engine;
    this.requiredSampleRate = this.engine.sampleRate;
    this.minDecodeIntervalMs = params.minDecodeIntervalMs ?? DEFAULT_MIN_DECODE_INTERVAL_MS;
  }

  async connect(): Promise<void> {
    if (this.connected) {
      return;
    }
    this.currentSegmentId = uuidv4();
    this.connected = true;
  }

  appendPcm16(chunk: Buffer): void {
    if (!this.connected || !this.currentSegmentId) {
      this.emit("error", new Error("Parakeet realtime session not connected"));
      return;
    }

    this.pcm16 = this.pcm16.length === 0 ? chunk : Buffer.concat([this.pcm16, chunk]);
    this.maybeDecodePartial();
  }

  commit(): void {
    if (!this.connected || !this.currentSegmentId) {
      this.emit("error", new Error("Parakeet realtime session not connected"));
      return;
    }

    const segmentId = this.currentSegmentId;
    const previousSegmentId = this.previousSegmentId;
    const snapshot = this.pcm16;

    this.previousSegmentId = segmentId;
    this.currentSegmentId = uuidv4();
    this.lastPartialText = "";
    this.pcm16 = Buffer.alloc(0);

    this.emit("committed", { segmentId, previousSegmentId });
    this.enqueue(() => {
      const startedAt = Date.now();
      const transcript = this.decode(snapshot);
      // A final decode blocks the worker like a partial one: the next partial
      // waits a full interval (or a backed-off one) after it.
      this.nextPartialAt =
        Date.now() +
        Math.max(this.minDecodeIntervalMs, (Date.now() - startedAt) * DECODE_BACKOFF_FACTOR);
      if (this.connected) {
        this.emit("transcript", { segmentId, transcript, isFinal: true });
      }
    });
  }

  clear(): void {
    if (!this.connected) {
      return;
    }
    this.pcm16 = Buffer.alloc(0);
    this.currentSegmentId = uuidv4();
    this.lastPartialText = "";
  }

  close(): void {
    this.connected = false;
    this.currentSegmentId = null;
    this.pcm16 = Buffer.alloc(0);
  }

  private enqueue(job: () => void): void {
    this.queue = this.queue.then(() => {
      try {
        job();
      } catch (err) {
        this.emit("error", err instanceof Error ? err : new Error(String(err)));
      }
      return undefined;
    });
  }

  private maybeDecodePartial(): void {
    if (this.partialInFlight || this.pcm16.length === 0 || Date.now() < this.nextPartialAt) {
      return;
    }

    const segmentId = this.currentSegmentId;
    const snapshot = this.pcm16;
    this.partialInFlight = true;
    this.enqueue(() => {
      try {
        const startedAt = Date.now();
        const text = this.decode(snapshot);
        const decodeMs = Date.now() - startedAt;
        this.nextPartialAt =
          Date.now() + Math.max(this.minDecodeIntervalMs, decodeMs * DECODE_BACKOFF_FACTOR);
        // Committed or cleared while decoding: the segment no longer exists.
        if (!this.connected || segmentId !== this.currentSegmentId) {
          return;
        }
        if (text !== this.lastPartialText) {
          this.lastPartialText = text;
          this.emit("transcript", {
            segmentId,
            transcript: text,
            isFinal: false,
          });
        }
      } finally {
        this.partialInFlight = false;
      }
    });
  }

  private decode(pcm16: Buffer): string {
    if (pcm16.length === 0) {
      return "";
    }

    const peak = pcm16lePeakAbs(pcm16);
    const peakFloat = peak / 32768.0;
    const targetPeak = 0.6;
    const maxGain = 50;
    const gain =
      peakFloat > 0 && peakFloat < targetPeak ? Math.min(maxGain, targetPeak / peakFloat) : 1;

    const stream = this.engine.createStream();
    try {
      const floatSamples = pcm16leToFloat32(pcm16, gain);
      this.engine.acceptWaveform(stream, this.engine.sampleRate, floatSamples);
      this.engine.recognizer.decode(stream);
      const result = this.engine.recognizer.getResult(stream);
      return String(
        (typeof result === "object" && result && "text" in result ? result.text : undefined) ??
          result ??
          "",
      ).trim();
    } finally {
      try {
        stream.free?.();
      } catch {
        // ignore
      }
    }
  }
}
