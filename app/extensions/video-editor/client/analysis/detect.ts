// Runs one detection job with the editor's own detectors, the ones behind the panel buttons.

import { BEAT_DEFAULTS, SILENCE_DEFAULTS } from "../../shared/analysis";
import { MAX_MARKERS } from "../../shared/features/markers";
import { analyzeClipBeats } from "../beats/analyze";
import { createCaptionEngine, captionSupport, type CaptionAssetRead } from "../captions/engine";
import { recogniseClip } from "../captions/recognise";
import { analyzeClipSilence, type SilenceSource } from "../silence/analyze";
import type { AnalysisDetector } from "./worker";

export function createDetector(input: {
  source: SilenceSource;
  readCaption: CaptionAssetRead;
  createEngine?: typeof createCaptionEngine;
}): AnalysisDetector {
  const { source, readCaption } = input;
  const { browser } = source;
  return async (work, run) => {
    const { asset, clip, settings } = work;
    if (work.kind === "silence") {
      run.report("analysing", null);
      const silences = await analyzeClipSilence({
        source,
        asset,
        clip,
        settings: { ...SILENCE_DEFAULTS, ...settings },
        signal: run.signal,
      });
      return { silences };
    }
    if (work.kind === "beats") {
      run.report("analysing", null);
      const beats = await analyzeClipBeats({
        source,
        asset,
        clip,
        settings: { ...BEAT_DEFAULTS, ...settings },
        limit: MAX_MARKERS,
      });
      return { beats };
    }
    const support = captionSupport(browser);
    if (!support.ok) throw new Error(support.reason);
    const engine = (input.createEngine ?? createCaptionEngine)({ browser, read: readCaption });
    try {
      run.report("loading", 0);
      await engine.load(
        (progress) =>
          run.report("loading", progress.phase === "starting" ? null : progress.fraction),
        run.signal,
      );
      const cues = await recogniseClip({
        engine,
        browser,
        source,
        asset,
        clip,
        signal: run.signal,
        onDecoding: () => run.report("decoding", null),
        onProgress: (fraction) => run.report("recognising", fraction),
      });
      return { cues };
    } finally {
      engine.dispose();
    }
  };
}
