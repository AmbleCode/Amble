import { audioBlocker } from "../../shared/analysis";
import type { MediaClip, VideoAsset } from "../../shared/editor";
import type { SilenceSpan } from "../../shared/features/silence-ops";
import { decodeUrl } from "../audio/decode";
import type { BrowserWindow } from "../dom";
import { detectClipSilence, type SilenceSettings } from "./detect";

/** Energy needs no more than this; it keeps the decoded copy small. */
export const SILENCE_ANALYSIS_RATE = 16_000;

export interface SilenceSource {
  browser: BrowserWindow;
  resolve(asset: VideoAsset): Promise<string>;
}

/** Why a clip cannot be analysed, or null when it can. */
export const silenceBlocker = audioBlocker;

/**
 * Decodes the clip's asset at a low rate and returns the silent spans of the part the clip
 * plays, in absolute timeline seconds. Throws a `VIDEO_EDITOR_*` code the panel can explain.
 */
export async function analyzeClipSilence(input: {
  source: SilenceSource;
  asset: VideoAsset;
  clip: MediaClip;
  settings: SilenceSettings;
  signal?: AbortSignal;
}): Promise<SilenceSpan[]> {
  const blocker = silenceBlocker(input.asset, input.clip);
  if (blocker) throw new Error(blocker);
  const url = await input.source.resolve(input.asset);
  if (input.signal?.aborted) throw new Error("VIDEO_EDITOR_SILENCE_CANCELLED");
  const buffer = await decodeUrl(input.source.browser, url, SILENCE_ANALYSIS_RATE);
  if (input.signal?.aborted) throw new Error("VIDEO_EDITOR_SILENCE_CANCELLED");
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, channel) =>
    buffer.getChannelData(channel),
  );
  if (channels.length === 0 || buffer.length === 0)
    throw new Error("VIDEO_EDITOR_SILENCE_NO_AUDIO");
  return detectClipSilence(channels, buffer.sampleRate, input.clip, input.settings);
}
