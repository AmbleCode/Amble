import { CAPTION_SAMPLE_RATE } from "../../shared/captions";
import type { MediaClip, VideoAsset } from "../../shared/editor";
import { decodeUrl } from "../audio/decode";
import type { SilenceSource } from "../silence/analyze";
import { chunksToCues, clipAudioSlice, type CaptionCue } from "./cues";
import type { CaptionEngine } from "./engine";

/** The clip's speech as caption cues, using an engine that is already loaded. */
export async function recogniseClip(input: {
  engine: CaptionEngine;
  browser: SilenceSource["browser"];
  source: SilenceSource;
  asset: VideoAsset;
  clip: MediaClip;
  signal: AbortSignal;
  onDecoding?: () => void;
  onProgress?: (fraction: number) => void;
}): Promise<CaptionCue[]> {
  const { engine, browser, source, asset, clip, signal } = input;
  input.onDecoding?.();
  const buffer = await decodeUrl(browser, await source.resolve(asset), CAPTION_SAMPLE_RATE);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) =>
    buffer.getChannelData(index),
  );
  const audio = clipAudioSlice(channels, buffer.sampleRate, clip);
  if (signal.aborted) throw new Error("VIDEO_EDITOR_CAPTION_CANCELLED");
  input.onProgress?.(0);
  const chunks = await engine.transcribe(audio, {
    signal,
    ...(input.onProgress ? { onProgress: input.onProgress } : {}),
  });
  return chunksToCues(chunks, clip);
}
