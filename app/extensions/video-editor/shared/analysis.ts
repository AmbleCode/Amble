// Audio analysis (captions, silence, beats): the settings, limits and checks shared by the
// panel buttons and the agent operations. Detection itself needs decoded audio, so it runs
// in the open panel (client/); nothing here touches audio.

import type { MediaClip, VideoAsset } from "./editor";

export const ANALYSIS_KINDS = ["captions", "silence", "beats"] as const;
export type AnalysisKind = (typeof ANALYSIS_KINDS)[number];

export const SILENCE_RANGES = {
  thresholdDb: [-70, -10],
  minSeconds: [0.1, 10],
  paddingSeconds: [0, 1],
} as const;

export const SILENCE_DEFAULTS = { thresholdDb: -35, minSeconds: 0.4, paddingSeconds: 0.1 } as const;

export interface SilenceSettings {
  thresholdDb: number;
  minSeconds: number;
  paddingSeconds: number;
}

export const BEAT_RANGES = {
  /** 0 finds only strong hits, 1 finds nearly every rise. */
  sensitivity: [0, 1],
  minGapSeconds: [0.15, 2],
} as const;

export const BEAT_DEFAULTS = { sensitivity: 0.5, minGapSeconds: 0.3 } as const;

export interface BeatSettings {
  sensitivity: number;
  minGapSeconds: number;
}

/** Media above these limits is not decoded for waveforms or analysis. */
export const AUDIO_DECODE_MAX_BYTES = 96 * 1024 * 1024;
export const AUDIO_DECODE_MAX_SECONDS = 1200;

/** Why a clip's audio cannot be analysed, or null when it can. */
export function audioBlocker(asset: VideoAsset | undefined, clip: MediaClip): string | null {
  if (!asset || asset.kind === "image" || asset.missing) return "VIDEO_EDITOR_SILENCE_NO_AUDIO";
  if (clip.reverse) return "VIDEO_EDITOR_SILENCE_REVERSED";
  if (
    asset.bytes > AUDIO_DECODE_MAX_BYTES ||
    (asset.duration !== null && asset.duration > AUDIO_DECODE_MAX_SECONDS)
  )
    return "VIDEO_EDITOR_SILENCE_TOO_LARGE";
  return null;
}

/** What a result depends on. A clip that differs in any of these makes the result stale. */
export function analysisClipKey(clip: MediaClip, asset: VideoAsset | undefined): string {
  return `${clip.id}|${clip.start}|${clip.duration}|${clip.inPoint}|${clip.speed ?? 1}|${clip.reverse === true}|${clip.assetId}|${asset?.bytes ?? 0}`;
}

/** A panel that asked for work this recently counts as open. */
export const ANALYSIS_PANEL_PRESENT_MS = 10_000;
/** A running analysis that has not reported for this long was interrupted. */
export const ANALYSIS_STALE_MS = 120_000;
/** A queued analysis nobody picked up is dropped after this long. */
export const ANALYSIS_QUEUE_MS = 30 * 60_000;
export const MAX_ACTIVE_ANALYSES = 4;
export const MAX_KEPT_ANALYSES = 20;
