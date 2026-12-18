// The edits that analysis results turn into. Pure, so the panel buttons (client/) and the
// agent's apply_video_analysis (server/) produce exactly the same operations.

import { MAX_SILENCE_SPANS, type SilenceSpan } from "./features/silence-ops";
import { MAX_CUES_PER_OPERATION } from "./features/subtitles";

export interface CaptionCue {
  start: number;
  end: number;
  text: string;
}

export interface AddSubtitleOperation {
  type: "add_subtitle";
  cues: CaptionCue[];
}

/** The edit for these cues: one add_subtitle, or a batch of them past 200 cues. One history step either way. */
export function captionOperation(
  cues: readonly CaptionCue[],
): AddSubtitleOperation | { type: "batch"; operations: AddSubtitleOperation[] } {
  const operations: AddSubtitleOperation[] = [];
  for (let index = 0; index < cues.length; index += MAX_CUES_PER_OPERATION) {
    operations.push({
      type: "add_subtitle",
      cues: cues.slice(index, index + MAX_CUES_PER_OPERATION) as CaptionCue[],
    });
  }
  return operations.length === 1 ? operations[0]! : { type: "batch", operations };
}

/** Edits that drop a labelled marker on each beat: one batch per 20 beats. */
export function beatOperations(times: readonly number[]): Array<{
  type: "batch";
  operations: Array<{ type: "add_marker"; time: number; label: string }>;
}> {
  const chunks: Array<{
    type: "batch";
    operations: Array<{ type: "add_marker"; time: number; label: string }>;
  }> = [];
  for (let index = 0; index < times.length; index += 20) {
    chunks.push({
      type: "batch",
      operations: times.slice(index, index + 20).map((time, offset) => ({
        type: "add_marker" as const,
        time,
        label: `Beat ${index + offset + 1}`,
      })),
    });
  }
  return chunks;
}

/**
 * The edit for these spans: one `remove_silences`, or a batch of them when the spans exceed
 * what one operation takes. Chunks run last-first so the earlier spans keep their positions.
 */
export function silenceOperation(
  clipId: string,
  spans: readonly SilenceSpan[],
  ripple = true,
):
  | { type: "remove_silences"; clipId: string; spans: SilenceSpan[]; ripple: boolean }
  | {
      type: "batch";
      operations: Array<{
        type: "remove_silences";
        clipId: string;
        spans: SilenceSpan[];
        ripple: boolean;
      }>;
    } {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const chunks: SilenceSpan[][] = [];
  for (let index = 0; index < sorted.length; index += MAX_SILENCE_SPANS) {
    chunks.push(sorted.slice(index, index + MAX_SILENCE_SPANS));
  }
  const operations = chunks
    .toReversed()
    .map((chunk) => ({ type: "remove_silences" as const, clipId, spans: chunk, ripple }));
  return operations.length === 1 ? operations[0]! : { type: "batch", operations };
}
