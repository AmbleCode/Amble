import { expect, test, vi } from "vitest";
import type { AnalysisResult } from "../../shared/actions/analysis";
import type { MediaClip, VideoAsset } from "../../shared/editor";
import type { BrowserWindow } from "../dom";
import { createDetector } from "./detect";
import { createAnalysisWorker, type AnalysisWork, type AnalysisWorkerCalls } from "./worker";

const RATE = 16_000;

/** Ten seconds: a tone with a silent stretch from 4s to 6s and a loud click at 8s. */
function samples(): Float32Array {
  const out = new Float32Array(RATE * 10);
  for (let index = 0; index < out.length; index += 1) {
    const second = index / RATE;
    if (second >= 4 && second < 6) continue;
    const level = second >= 8 && second < 8.05 ? 0.9 : 0.1;
    out[index] = level * Math.sin(2 * Math.PI * 440 * second);
  }
  return out;
}

const browser = {
  fetch: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }),
  OfflineAudioContext: class {
    decodeAudioData = async () => {
      const data = samples();
      return {
        numberOfChannels: 1,
        length: data.length,
        sampleRate: RATE,
        getChannelData: () => data,
      };
    };
  },
} as unknown as BrowserWindow;

const clip = {
  id: "clip1",
  kind: "media",
  assetId: "asset1",
  trackId: "V1",
  start: 0,
  duration: 10,
  inPoint: 0,
} as unknown as MediaClip;
const asset = {
  id: "asset1",
  kind: "audio",
  bytes: 10,
  duration: 10,
  missing: false,
} as unknown as VideoAsset;

const detect = createDetector({
  source: { browser, resolve: async () => "http://media.test/clip" },
  readCaption: async () => {
    throw new Error("unused");
  },
});

function calls(work: AnalysisWork | null, running = true) {
  let pending = work;
  const results: AnalysisResult[] = [];
  const failures: string[] = [];
  const api: AnalysisWorkerCalls = {
    claim: async () => {
      const next = pending;
      pending = null;
      return { work: next };
    },
    heartbeat: async () => ({ running }),
    complete: async ({ result }) => {
      results.push(result);
      return { accepted: true };
    },
    fail: async ({ error }) => {
      failures.push(error);
      return { accepted: true };
    },
  };
  return { api, results, failures };
}

test("runs the editor's own silence and beat detectors and returns their results", async () => {
  for (const kind of ["silence", "beats"] as const) {
    const fake = calls({ jobId: "job", kind, clip, asset, settings: {} });
    const announce = vi.fn();
    const worker = createAnalysisWorker({
      rendererId: "renderer1",
      calls: fake.api,
      detect,
      announce,
    });
    await worker.tick();
    expect(fake.failures).toEqual([]);
    if (kind === "silence") {
      const [span] = fake.results[0]!.silences!;
      expect(span!.start).toBeCloseTo(4.1, 1);
      expect(span!.end).toBeCloseTo(5.9, 1);
    } else {
      expect(fake.results[0]!.beats!.some((time) => Math.abs(time - 8) < 0.05)).toBe(true);
    }
    expect(announce.mock.calls.map((call) => call[1])).toEqual(["started", "completed"]);
  }
});

test("reports a detector failure with its code", async () => {
  const fake = calls({
    jobId: "job",
    kind: "silence",
    clip: { ...clip, reverse: true },
    asset,
    settings: {},
  });
  await createAnalysisWorker({ rendererId: "renderer1", calls: fake.api, detect }).tick();
  expect(fake.failures).toEqual(["VIDEO_EDITOR_SILENCE_REVERSED"]);
  expect(fake.results).toEqual([]);
});

test("drops the result when cancelled and reports a closing panel", async () => {
  const work: AnalysisWork = { jobId: "job", kind: "captions", clip, asset, settings: {} };
  const cancelled = calls(work, false);
  await createAnalysisWorker({
    rendererId: "renderer1",
    calls: cancelled.api,
    detect: async (_work, run) => {
      run.report("recognising", 0);
      await vi.waitFor(() => expect(run.signal.aborted).toBe(true));
      return { cues: [] };
    },
  }).tick();
  expect(cancelled.results).toEqual([]);
  expect(cancelled.failures).toEqual([]);

  const closed = calls(work);
  let release = () => {};
  const worker = createAnalysisWorker({
    rendererId: "renderer1",
    calls: closed.api,
    detect: () =>
      new Promise((resolve) => {
        release = () => resolve({ cues: [] });
      }),
  });
  const running = worker.tick();
  await vi.waitFor(() => expect(release.toString()).toContain("resolve"));
  worker.dispose();
  release();
  await running;
  expect(closed.failures).toEqual(["VIDEO_EDITOR_ANALYSIS_PANEL_CLOSED"]);
  expect(closed.results).toEqual([]);
});
