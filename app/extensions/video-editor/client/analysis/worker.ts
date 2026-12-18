// The open panel's side of detection jobs started from chat: take one queued job, run it with
// the same detectors as the panel buttons, and report progress and the result. No React and no
// browser here, so it is tested with fakes.

import type { AnalysisResult, AnalysisSettings } from "../../shared/actions/analysis";
import type { AnalysisKind } from "../../shared/analysis";
import type { MediaClip, VideoAsset, VideoClip } from "../../shared/editor";
import { errorCode } from "../format";

export type AnalysisPhase = "loading" | "decoding" | "recognising" | "analysing";

export interface AnalysisWork {
  jobId: string;
  kind: AnalysisKind;
  clip: MediaClip;
  asset: VideoAsset;
  settings: AnalysisSettings;
}

export type AnalysisDetector = (
  work: AnalysisWork,
  run: { signal: AbortSignal; report(phase: AnalysisPhase, progress: number | null): void },
) => Promise<AnalysisResult>;

export interface AnalysisWorkerCalls {
  claim(input: { rendererId: string }): Promise<{
    work: (Omit<AnalysisWork, "clip"> & { clip: VideoClip }) | null;
  }>;
  heartbeat(input: {
    jobId: string;
    rendererId: string;
    phase: AnalysisPhase;
    progress: number | null;
  }): Promise<{ running: boolean }>;
  complete(input: {
    jobId: string;
    rendererId: string;
    result: AnalysisResult;
  }): Promise<{ accepted: boolean }>;
  fail(input: { jobId: string; rendererId: string; error: string }): Promise<{ accepted: boolean }>;
}

export const ANALYSIS_HEARTBEAT_MS = 5_000;

export interface AnalysisWorker {
  /** Takes and runs at most one job. Does nothing while one is running. */
  tick(): Promise<void>;
  dispose(): void;
}

export function createAnalysisWorker(input: {
  rendererId: string;
  calls: AnalysisWorkerCalls;
  detect: AnalysisDetector;
  /** Tells the person in the panel what is running for the agent. */
  announce?: (kind: AnalysisKind, outcome: "started" | "completed" | "failed") => void;
  heartbeatMs?: number;
}): AnalysisWorker {
  const { rendererId, calls, detect, announce } = input;
  let busy = false;
  let disposed = false;
  let controller: AbortController | null = null;
  let jobId: string | null = null;

  const run = async (work: AnalysisWork) => {
    const abort = new AbortController();
    controller = abort;
    jobId = work.jobId;
    let phase: AnalysisPhase = "loading";
    let progress: number | null = null;
    const beat = () => {
      void calls
        .heartbeat({ jobId: work.jobId, rendererId, phase, progress })
        .then((result) => {
          // Cancelled (or given up on) by the server: stop working on it.
          if (!result.running) abort.abort();
          return undefined;
        })
        .catch(() => undefined);
    };
    const timer = setInterval(beat, input.heartbeatMs ?? ANALYSIS_HEARTBEAT_MS);
    try {
      announce?.(work.kind, "started");
      const result = await detect(work, {
        signal: abort.signal,
        report(next, fraction) {
          const changed = next !== phase;
          phase = next;
          progress = fraction;
          if (changed) beat();
        },
      });
      if (abort.signal.aborted) return;
      const { accepted } = await calls.complete({ jobId: work.jobId, rendererId, result });
      if (accepted) announce?.(work.kind, "completed");
    } catch (failure) {
      if (abort.signal.aborted) return;
      announce?.(work.kind, "failed");
      await calls
        .fail({ jobId: work.jobId, rendererId, error: errorCode(failure).slice(0, 200) })
        .catch(() => undefined);
    } finally {
      clearInterval(timer);
      controller = null;
      jobId = null;
    }
  };

  return {
    async tick() {
      if (busy || disposed) return;
      busy = true;
      try {
        const { work } = await calls.claim({ rendererId });
        if (!work || work.clip.kind !== "media") return;
        if (disposed) {
          await calls.fail({
            jobId: work.jobId,
            rendererId,
            error: "VIDEO_EDITOR_ANALYSIS_PANEL_CLOSED",
          });
          return;
        }
        await run({ ...work, clip: work.clip });
      } catch {
        // The host is unreachable; the next tick tries again.
      } finally {
        busy = false;
      }
    },
    dispose() {
      disposed = true;
      if (!jobId) return;
      controller?.abort();
      void calls
        .fail({ jobId, rendererId, error: "VIDEO_EDITOR_ANALYSIS_PANEL_CLOSED" })
        .catch(() => undefined);
    },
  };
}
