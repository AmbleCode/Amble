import type { MediaClip, VideoAsset } from "../../shared/editor";
import { decodeUrl } from "../audio/decode";
import { silenceBlocker, type SilenceSource } from "../silence/analyze";
import { detectClipBeats, type BeatSettings } from "./detect";

const BEAT_ANALYSIS_RATE = 16_000;

/**
 * Decodes the clip's asset and returns beat times in absolute timeline seconds. Throws a
 * `VIDEO_EDITOR_*` code the panel can explain.
 */
export async function analyzeClipBeats(input: {
  source: SilenceSource;
  asset: VideoAsset;
  clip: MediaClip;
  settings: BeatSettings;
  limit: number;
}): Promise<number[]> {
  // Same limits as the silence finder: audio, not reversed, not too large.
  const blocker = silenceBlocker(input.asset, input.clip);
  if (blocker) throw new Error(blocker);
  const url = await input.source.resolve(input.asset);
  const buffer = await decodeUrl(input.source.browser, url, BEAT_ANALYSIS_RATE);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, channel) =>
    buffer.getChannelData(channel),
  );
  if (channels.length === 0 || buffer.length === 0)
    throw new Error("VIDEO_EDITOR_SILENCE_NO_AUDIO");
  return detectClipBeats(channels, buffer.sampleRate, input.clip, input.settings, input.limit);
}
