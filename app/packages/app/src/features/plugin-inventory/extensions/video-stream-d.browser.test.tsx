import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { VideoEditorPanel } from "../../../../../../extensions/video-editor/client/panel";
import { CompositionEngine } from "../../../../../../extensions/video-editor/client/composition";
import {
  decodePeaks,
  peaksStore,
} from "../../../../../../extensions/video-editor/client/audio/peaks";
import { renderOfflineMix } from "../../../../../../extensions/video-editor/client/audio/offline";
import type { BrowserWindow } from "../../../../../../extensions/video-editor/client/dom";
import {
  applyEditorOperation,
  type EditorDocument,
  type EditorOperation,
  type VideoAsset,
} from "../../../../../../extensions/video-editor/shared/editor";
import { darkTheme, lightTheme } from "@/styles/theme";
import type { AssetUrls } from "../../../../../../extensions/video-editor/client/media";
import { storedAssetUrls } from "./video-asset-urls.test-support";
import { toPluginTheme } from "@/plugins/theme";

const openScreen = () => undefined;

// Stream D (audio) cases. Real Web Audio, no fakes: the offline mix renders tone clips with
// fades and gain above 1 through an OfflineAudioContext and the samples are read back; the
// preview engine plays a real media element through the stage chain into an analyser; the
// panel shows the Audio tab and the timeline waveform for a real WAV served by the mock host.

const fixture = vi.hoisted(() => ({
  handlers: {} as Record<string, (input: unknown) => unknown>,
}));

vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@amble/plugin/client", () => ({
  useRpc: (contract: { name: string }) => async (input: unknown) => {
    const handler = fixture.handlers[contract.name];
    if (!handler) throw new Error(`UNMOCKED_RPC ${contract.name}`);
    return handler(input);
  },
  useWorkspace: (_id: string, select: (item: unknown) => unknown) =>
    select({ projectId: "project-1", name: "Launch video", archivingAt: null }),
  usePaseo: () => ({}),
}));
vi.mock("@amble/plugin/client/react-native", () => ({
  copyText: async () => {},
}));

const host = { id: "test-host", label: "Test computer" };
const NOW = "2026-11-02T12:00:00.000Z";
const RATE = 44_100;

// ---- Test media -------------------------------------------------------------------------

interface Segment {
  seconds: number;
  /** Hz; 0 is silence. */
  freq: number;
  amp?: number;
}

/** A 16-bit mono PCM WAV made of sine segments. */
function wav(segments: Segment[]): Uint8Array {
  const frames = segments.reduce((sum, segment) => sum + Math.round(segment.seconds * RATE), 0);
  const bytes = new Uint8Array(44 + frames * 2);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index += 1)
      bytes[offset + index] = value.charCodeAt(index);
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + frames * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, frames * 2, true);
  let at = 44;
  for (const segment of segments) {
    const count = Math.round(segment.seconds * RATE);
    for (let index = 0; index < count; index += 1) {
      const sample =
        segment.freq === 0
          ? 0
          : (segment.amp ?? 0.5) * Math.sin((2 * Math.PI * segment.freq * index) / RATE);
      view.setInt16(at, Math.round(sample * 32767), true);
      at += 2;
    }
  }
  return bytes;
}

function audioAsset(id: string, seconds: number): VideoAsset {
  return {
    id,
    kind: "audio",
    name: `${id}.wav`,
    mime: "audio/wav",
    bytes: 44 + seconds * RATE * 2,
    duration: seconds,
    width: null,
    height: null,
    missing: false,
    source: { kind: "store", key: `key-${id}` },
  };
}

function clip(
  id: string,
  assetId: string,
  trackId: string,
  start: number,
  duration: number,
  extra: Record<string, unknown> = {},
) {
  return {
    id,
    kind: "media" as const,
    trackId,
    assetId,
    start,
    duration,
    inPoint: 0,
    opacity: 1,
    volume: 1,
    muted: false,
    ...extra,
  };
}

const tracks = [
  { id: "V1", kind: "video" as const, name: "Video 1", muted: false, hidden: false },
  { id: "A1", kind: "audio" as const, name: "Audio 1", muted: false, hidden: false },
  { id: "A2", kind: "audio" as const, name: "Voice", muted: false, hidden: false },
  { id: "T1", kind: "title" as const, name: "Titles", muted: false, hidden: false },
];

function documentOf(assets: VideoAsset[], clips: unknown[]): EditorDocument {
  return {
    schemaVersion: 2,
    revision: 3,
    title: "Audio test",
    width: 640,
    height: 360,
    fps: 30,
    background: "#000000",
    updatedAt: NOW,
    assets,
    tracks,
    clips,
  } as EditorDocument;
}

const files = new Map<string, Uint8Array>();
// Each asset's store key is `key-<id>` (see audioAsset).
let assetUrls: AssetUrls | null = null;
const urlFor = (asset: VideoAsset) => {
  assetUrls ??= storedAssetUrls((key) => files.get(key.replace(/^key-/, "")));
  return assetUrls.resolve(asset);
};

// ---- Measurement ------------------------------------------------------------------------

function peak(data: Float32Array, rate: number, from: number, to: number): number {
  let max = 0;
  for (
    let index = Math.floor(from * rate);
    index < Math.min(data.length, Math.floor(to * rate));
    index += 1
  ) {
    max = Math.max(max, Math.abs(data[index]!));
  }
  return max;
}

function rms(data: Float32Array, rate: number, from: number, to: number): number {
  let sum = 0;
  let count = 0;
  for (
    let index = Math.floor(from * rate);
    index < Math.min(data.length, Math.floor(to * rate));
    index += 1
  ) {
    sum += data[index]! * data[index]!;
    count += 1;
  }
  return count ? Math.sqrt(sum / count) : 0;
}

/** Positive-going zero crossings per second inside the window. */
function frequency(data: Float32Array, rate: number, from: number, to: number): number {
  let crossings = 0;
  for (let index = Math.floor(from * rate) + 1; index < Math.floor(to * rate); index += 1) {
    if (data[index - 1]! < 0 && data[index]! >= 0) crossings += 1;
  }
  return crossings / (to - from);
}

function renderMix(
  document: EditorDocument,
  options: { range?: { in: number; out: number }; sampleRate?: number } = {},
) {
  return renderOfflineMix({
    document,
    resolveUrl: async (asset) => urlFor(asset),
    browser: window as unknown as BrowserWindow,
    ...options,
  });
}

async function mix(
  document: EditorDocument,
  options: { range?: { in: number; out: number }; sampleRate?: number } = {},
) {
  const result = await renderMix(document, options);
  expect(result).not.toBeNull();
  return {
    left: result!.buffer.getChannelData(0),
    right: result!.buffer.getChannelData(1),
    rate: result!.sampleRate,
    duration: result!.duration,
  };
}

const TONE = (seconds: number, freq = 440, amp = 0.25): Segment[] => [{ seconds, freq, amp }];

beforeEach(() => {
  assetUrls?.dispose();
  assetUrls = null;
  files.clear();
  files.set("tone", wav(TONE(4)));
});

// ---- Offline mix ------------------------------------------------------------------------

test("offline mix: fades and gain 2 shape the rendered samples", async () => {
  const document = documentOf(
    [audioAsset("tone", 4)],
    [clip("c1", "tone", "A1", 0, 4, { volume: 2, fadeIn: 1, fadeOut: 1 })],
  );
  const { left, right, rate, duration } = await mix(document);
  expect(duration).toBe(4);
  expect(left.length).toBe(4 * rate);
  // Tone amplitude 0.25 x volume 2 = 0.5 at full level.
  const full = peak(left, rate, 1.5, 2.5);
  expect(full).toBeGreaterThan(0.47);
  expect(full).toBeLessThan(0.53);
  // Linear fades: half level half way through each.
  expect(peak(left, rate, 0.49, 0.51)).toBeGreaterThan(0.2);
  expect(peak(left, rate, 0.49, 0.51)).toBeLessThan(0.3);
  expect(peak(left, rate, 3.49, 3.51)).toBeGreaterThan(0.2);
  expect(peak(left, rate, 3.49, 3.51)).toBeLessThan(0.3);
  // Silent at both ends.
  expect(peak(left, rate, 0, 0.005)).toBeLessThan(0.02);
  expect(peak(left, rate, 3.995, 4)).toBeLessThan(0.02);
  // Mono source, no pan: both channels carry it equally.
  expect(peak(right, rate, 1.5, 2.5)).toBeCloseTo(full, 3);
});

test("offline mix: clip volume above 1 is real gain, and mute / solo are respected", async () => {
  const base = (extra: Record<string, unknown>, trackFlags: Record<string, unknown> = {}) => {
    const document = documentOf([audioAsset("tone", 4)], [clip("c1", "tone", "A1", 0, 4, extra)]);
    return {
      ...document,
      tracks: document.tracks.map((track) =>
        track.id === "A1" ? Object.assign({}, track, trackFlags) : track,
      ),
    };
  };
  const unity = await mix(base({}));
  const doubled = await mix(base({ volume: 2 }));
  expect(peak(doubled.left, doubled.rate, 1, 3) / peak(unity.left, unity.rate, 1, 3)).toBeCloseTo(
    2,
    1,
  );
  const half = await mix(base({ volume: 0.5 }));
  expect(peak(half.left, half.rate, 1, 3) / peak(unity.left, unity.rate, 1, 3)).toBeCloseTo(0.5, 1);
  // A muted clip or track leaves nothing to render.
  expect(await renderMix(base({ muted: true }))).toBeNull();
  expect(await renderMix(base({}, { muted: true }))).toBeNull();
  // Solo on another track silences this one.
  const soloed = base({});
  const other = {
    ...soloed,
    tracks: soloed.tracks.map((track) =>
      track.id === "A2" ? Object.assign({}, track, { solo: true }) : track,
    ),
  };
  expect(await renderMix(other)).toBeNull();
});

test("offline mix: pan, speed and reverse come out as the document says", async () => {
  files.set(
    "two",
    wav([
      { seconds: 2, freq: 440 },
      { seconds: 2, freq: 880 },
    ]),
  );
  const assets = [audioAsset("tone", 4), audioAsset("two", 4)];
  const panned = await mix(
    documentOf(assets, [clip("c1", "tone", "A1", 0, 4, { audio: { pan: -1 } })]),
  );
  expect(peak(panned.left, panned.rate, 1, 3)).toBeGreaterThan(0.2);
  expect(peak(panned.right, panned.rate, 1, 3)).toBeLessThan(0.01);
  // Speed 2 doubles the pitch and halves the time: 440 Hz sounds as 880 Hz for 2 s.
  const sped = await mix(documentOf(assets, [clip("c1", "tone", "A1", 0, 2, { speed: 2 })]));
  expect(sped.duration).toBe(2);
  expect(frequency(sped.left, sped.rate, 0.2, 1.8)).toBeGreaterThan(860);
  expect(frequency(sped.left, sped.rate, 0.2, 1.8)).toBeLessThan(900);
  // Reverse plays the second tone (880 Hz) first, then the first (440 Hz).
  const reversed = await mix(
    documentOf(assets, [clip("c1", "two", "A1", 0, 4, { reverse: true })]),
  );
  expect(frequency(reversed.left, reversed.rate, 0.3, 1.7)).toBeGreaterThan(850);
  expect(frequency(reversed.left, reversed.rate, 2.3, 3.7)).toBeLessThan(460);
  expect(frequency(reversed.left, reversed.rate, 2.3, 3.7)).toBeGreaterThan(420);
});

test("offline mix: EQ, compressor, reverb and delay change the signal", async () => {
  files.set("hi", wav(TONE(2, 12000, 0.4)));
  files.set(
    "burst",
    wav([
      { seconds: 0.2, freq: 440, amp: 0.5 },
      { seconds: 1.8, freq: 0 },
    ]),
  );
  files.set("loud", wav(TONE(3, 440, 0.8)));
  const assets = [audioAsset("hi", 2), audioAsset("burst", 2), audioAsset("loud", 3)];
  const level = async (
    assetId: string,
    duration: number,
    audio: unknown,
    from: number,
    to: number,
  ) => {
    const { left, rate } = await mix(
      documentOf(assets, [clip("c1", assetId, "A1", 0, duration, audio ? { audio } : {})]),
    );
    return rms(left, rate, from, to);
  };
  // A -24 dB high shelf takes the 12 kHz tone way down.
  const dry = await level("hi", 2, undefined, 0.5, 1.5);
  const cut = await level("hi", 2, { eq: { high: -24 } }, 0.5, 1.5);
  expect(cut / dry).toBeLessThan(0.2);
  // A hard compressor lowers a loud tone.
  const plain = await level("loud", 3, undefined, 1.5, 2.8);
  const squashed = await level(
    "loud",
    3,
    { compressor: { threshold: -40, ratio: 20, attack: 0.001, makeup: 0 } },
    1.5,
    2.8,
  );
  expect(squashed / plain).toBeLessThan(0.6);
  // After a 0.2 s burst the dry mix is silent; reverb rings on and delay repeats it.
  expect(await level("burst", 2, undefined, 0.5, 1.5)).toBeLessThan(0.001);
  expect(await level("burst", 2, { reverb: { mix: 0.5, decay: 1.5 } }, 0.5, 1.5)).toBeGreaterThan(
    0.005,
  );
  expect(
    await level("burst", 2, { delay: { mix: 1, time: 0.5, feedback: 0 } }, 0.55, 0.65),
  ).toBeGreaterThan(0.05);
  expect(
    await level("burst", 2, { delay: { mix: 1, time: 0.5, feedback: 0 } }, 1.2, 1.9),
  ).toBeLessThan(0.005);
});

test("offline mix: ducking lowers the music only while the chosen voice track plays", async () => {
  files.set("music", wav(TONE(8, 220, 0.4)));
  files.set("voice", wav(TONE(2, 880, 0.2)));
  const assets = [audioAsset("music", 8), audioAsset("voice", 2)];
  const document = documentOf(assets, [
    clip("m", "music", "A1", 0, 8, {
      audio: {
        duck: { enabled: true, amount: 0.75, attack: 0.1, release: 0.2, sourceTrackId: "A2" },
      },
    }),
    clip("v", "voice", "A2", 3, 2),
  ]);
  const { left, rate } = await mix(document);
  const musicBefore = peak(left, rate, 1, 2);
  const duringVoice = peak(left, rate, 3.3, 4.7);
  const noDuck = await mix(
    documentOf(assets, [clip("m", "music", "A1", 0, 8), clip("v", "voice", "A2", 3, 2)]),
  );
  const musicRms = (data: Float32Array, from: number, to: number) => rms(data, rate, from, to);
  // Before and after the voice the music is untouched.
  expect(musicRms(left, 1, 2)).toBeCloseTo(musicRms(noDuck.left, 1, 2), 2);
  expect(musicRms(left, 6, 7)).toBeCloseTo(musicRms(noDuck.left, 6, 7), 2);
  expect(musicBefore).toBeGreaterThan(0.35);
  // During the voice the music alone drops to 25 % (the voice adds 0.2 on top).
  const ducked = musicRms(left, 3.4, 4.6);
  const undamped = musicRms(noDuck.left, 3.4, 4.6);
  expect(ducked).toBeLessThan(undamped * 0.7);
  expect(duringVoice).toBeLessThan(0.4 * 0.25 + 0.2 + 0.05);
  // Release is smooth and complete a little after the voice ends.
  expect(musicRms(left, 5.4, 5.9)).toBeCloseTo(musicRms(noDuck.left, 5.4, 5.9), 2);
});

test("offline mix: a range renders only that window", async () => {
  const document = documentOf(
    [audioAsset("tone", 4)],
    [clip("c1", "tone", "A1", 0, 4, { fadeIn: 2 })],
  );
  const { left, rate, duration } = await mix(document, { range: { in: 1, out: 3 } });
  expect(duration).toBe(2);
  expect(left.length).toBe(2 * rate);
  // The window opens half way through the 2 s fade-in (level 0.5 -> 1.0).
  expect(peak(left, rate, 0, 0.02)).toBeGreaterThan(0.1);
  expect(peak(left, rate, 0, 0.02)).toBeLessThan(0.16);
  expect(peak(left, rate, 1.98, 2)).toBeGreaterThan(0.2);
});

test("peaks: a real WAV decodes at a low rate into loud and quiet bins", async () => {
  files.set(
    "shape",
    wav([
      { seconds: 1, freq: 220, amp: 0.1 },
      { seconds: 1, freq: 220, amp: 0.9 },
    ]),
  );
  const asset = audioAsset("shape", 2);
  const peaks = await decodePeaks(
    { id: "t", browser: window as unknown as BrowserWindow, resolve: async (a) => urlFor(a) },
    asset,
  );
  expect(peaks.length).toBe(2048);
  expect(Math.max(...peaks.slice(0, 900))).toBeGreaterThan(0.08);
  expect(Math.max(...peaks.slice(0, 900))).toBeLessThan(0.15);
  expect(Math.max(...peaks.slice(1200))).toBeGreaterThan(0.8);
});

// ---- Preview graph with a real media element ---------------------------------------------

/** A window whose AudioContext routes its destination into an analyser we can read. */
function probedWindow() {
  const probe: { analyser: AnalyserNode | null; context: AudioContext | null } = {
    analyser: null,
    context: null,
  };
  // A constructor that hands back a proxy of a real context, so `new AudioContext()` in the code
  // under test routes its destination through the analyser.
  function ProbedContext() {
    const real = new AudioContext();
    const analyser = real.createAnalyser();
    analyser.fftSize = 2048;
    analyser.connect(real.destination);
    probe.analyser = analyser;
    probe.context = real;
    return new Proxy(real, {
      get(target, key) {
        if (key === "destination") return analyser;
        const value = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  }
  const browser = new Proxy(window, {
    get(target, key) {
      if (key === "AudioContext") return ProbedContext;
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as unknown as BrowserWindow;
  const level = () => {
    const data = new Float32Array(probe.analyser!.fftSize);
    probe.analyser!.getFloatTimeDomainData(data);
    return Math.max(...data.map(Math.abs));
  };
  return { browser, probe, level };
}

let lastProbe = "";

async function playedLevel(
  clipExtra: Record<string, unknown>,
  atTime = 1,
  waitMs = 700,
): Promise<number> {
  // Playback needs a user gesture in Chromium, as it does for a real click on Play.
  await userEvent.click(window.document.body);
  files.set("tone", wav(TONE(6, 440, 0.25)));
  const document = documentOf([audioAsset("tone", 6)], [clip("c1", "tone", "A1", 0, 6, clipExtra)]);
  const { browser, level, probe } = probedWindow();
  const engine = new CompositionEngine({
    document,
    resolveUrl: async (asset) => urlFor(asset),
    browser,
  });
  try {
    await engine.prepare();
    await engine.syncPlayback(atTime, true);
    let max = 0;
    const until = performance.now() + waitMs;
    while (performance.now() < until) {
      await engine.syncPlayback(atTime + (waitMs - (until - performance.now())) / 1000, true);
      max = Math.max(max, level());
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    lastProbe = `context ${probe.context?.state ?? "none"}`;
    return max;
  } finally {
    engine.pause();
    engine.dispose();
  }
}

test("preview: clip volume above 1 reaches the speakers through the gain stage", async () => {
  const unity = await playedLevel({ volume: 1 });
  const doubled = await playedLevel({ volume: 2 });
  const quiet = await playedLevel({ volume: 0.5 });
  expect(unity, lastProbe).toBeGreaterThan(0.2);
  expect(doubled / unity).toBeGreaterThan(1.7);
  expect(doubled / unity).toBeLessThan(2.3);
  expect(quiet / unity).toBeGreaterThan(0.4);
  expect(quiet / unity).toBeLessThan(0.6);
});

test("preview: a muted clip is silent and a fade-in starts quiet", async () => {
  expect(await playedLevel({ muted: true })).toBeLessThan(0.01);
  // Playback starts at 0 of a 5 s fade-in: the first 0.4 s stay below a fifth of full level.
  const fading = await playedLevel({ fadeIn: 5 }, 0, 400);
  expect(fading).toBeLessThan(0.25 * 0.35);
});

// ---- Panel: Audio tab and waveform --------------------------------------------------------

let current: EditorDocument;
let applied: EditorOperation[];
let rejected: string[];
let nextId: number;

function snapshot(document: EditorDocument) {
  return {
    document,
    canUndo: true,
    canRedo: false,
    undoLabel: "Edit",
    redoLabel: null,
    jobs: [],
    limits: { assets: 100, clips: 500, duration: 3600, importBytes: 512 * 1024 * 1024 },
  };
}

function installHost(document: EditorDocument) {
  current = document;
  applied = [];
  rejected = [];
  nextId = 0;
  fixture.handlers.get_video_editor = () => snapshot(current);
  fixture.handlers.read_media_chunk = (input) => {
    const { key, offset, length } = input as { key: string; offset: number; length: number };
    const bytes = files.get(key.replace("key-", ""));
    if (!bytes) throw new Error("VIDEO_EDITOR_TEST_NO_MEDIA");
    const slice = bytes.slice(offset, offset + length);
    let binary = "";
    for (const byte of slice) binary += String.fromCharCode(byte);
    return {
      data: btoa(binary),
      offset,
      length: slice.length,
      eof: offset + slice.length >= bytes.length,
    };
  };
  fixture.handlers.apply_video_edit = (input) => {
    const { operation } = input as { operation: EditorOperation };
    applied.push(operation);
    try {
      current = applyEditorOperation(current, operation, {
        now: NOW,
        actor: "manual",
        id: () => `new${++nextId}`,
      }).document;
    } catch (failure) {
      rejected.push((failure as Error).message);
      throw failure;
    }
    return snapshot(current);
  };
}

let root: ReturnType<typeof createRoot> | null = null;
let container: HTMLElement | null = null;

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  fixture.handlers = {};
});

const settle = (ms = 400) => new Promise((resolve) => setTimeout(resolve, ms));

async function mount(options: { dark: boolean } = { dark: true }) {
  await page.viewport(1280, 900);
  container = document.createElement("div");
  container.style.cssText = "width:1280px;height:900px;display:flex;position:relative";
  document.body.style.margin = "0";
  document.body.appendChild(container);
  const theme = toPluginTheme(options.dark ? darkTheme : lightTheme);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const errors: string[] = [];
  const onError = (event: ErrorEvent) => errors.push(event.message);
  window.addEventListener("error", onError);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      <QueryClientProvider client={client}>
        <div style={{ flex: 1, display: "flex", background: theme.colors.surface0 }}>
          <VideoEditorPanel
            context="workspace"
            workspaceId="ws-1"
            host={host}
            openScreen={openScreen}
            theme={theme}
            layout={{ compact: false, platform: "web" }}
          />
        </div>
      </QueryClientProvider>,
    );
  });
  await settle(2000);
  window.removeEventListener("error", onError);
  return errors;
}

async function shot(name: string) {
  await page.screenshot({
    path: `.vitest-screenshots/video-stream-d/${name}.png`,
    element: container!,
  });
}

const byLabel = (label: string) =>
  container!.querySelector(`[aria-label="${label}"]`) as HTMLElement | null;

async function fillNumber(label: string, value: string) {
  const input = container!.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement | null;
  expect(input, `input ${label}`).not.toBeNull();
  await act(async () => {
    await page.elementLocator(input!).fill(value);
    input!.blur();
  });
  await settle();
}

async function openAudioTab() {
  await act(async () => {
    await page.getByRole("button", { name: "Clip music.wav", exact: true }).first().click();
  });
  await settle();
  await act(async () => {
    await page.getByRole("tab", { name: "Audio tab", exact: true }).first().click();
  });
  await settle();
}

function populated(): EditorDocument {
  files.set(
    "music",
    wav([
      { seconds: 1, freq: 220, amp: 0.1 },
      { seconds: 1, freq: 220, amp: 0.8 },
      { seconds: 2, freq: 220, amp: 0.4 },
      { seconds: 2, freq: 220, amp: 0.9 },
    ]),
  );
  files.set("voice", wav(TONE(3, 880, 0.3)));
  return documentOf(
    [audioAsset("music", 6), audioAsset("voice", 3)],
    [clip("c1", "music", "A1", 0, 6), clip("c2", "voice", "A2", 1.5, 3)],
  );
}

test("the timeline draws a waveform on audio clips, from the real file", async () => {
  installHost(populated());
  const errors = await mount();
  expect(errors).toEqual([]);
  const clipBlock = byLabel("Clip music.wav")!;
  expect(clipBlock).not.toBeNull();
  const waveform = clipBlock.querySelector('[aria-label="Audio waveform"]') as HTMLElement | null;
  expect(waveform, "waveform element").not.toBeNull();
  const bars = [...waveform!.children] as HTMLElement[];
  expect(
    bars.length,
    `width ${waveform!.getBoundingClientRect().width}, cached ${peaksStore.size}`,
  ).toBeGreaterThan(8);
  // The file is loud in its last stretch and quiet in its first second: bar heights follow it.
  const heights = bars.map((bar) => bar.getBoundingClientRect().height);
  const early = Math.max(...heights.slice(0, Math.floor(bars.length / 6)));
  const late = Math.max(...heights.slice(-Math.floor(bars.length / 4)));
  expect(late).toBeGreaterThan(early * 1.3);
  await shot("timeline-waveform-dark");
});

test("the Audio tab edits fades, volume above 100%, pan, EQ, effects and ducking with real operations", async () => {
  installHost(populated());
  const errors = await mount();
  await openAudioTab();
  expect(container!.textContent).toContain("Fades");
  expect(container!.textContent).toContain("Equalizer");
  await shot("audio-tab-dark");

  await fillNumber("Volume value", "150");
  expect(applied.at(-1)).toMatchObject({ type: "set_clip", clipId: "c1", volume: 1.5 });
  expect(container!.textContent).toContain("boosts the clip");

  await fillNumber("Fade in value", "1.5");
  expect(applied.at(-1)).toMatchObject({ type: "set_clip_fade", clipId: "c1", fadeIn: 1.5 });
  await fillNumber("Fade out value", "2");
  expect(applied.at(-1)).toMatchObject({ type: "set_clip_fade", clipId: "c1", fadeOut: 2 });
  expect((current.clips[0] as { fadeIn?: number; fadeOut?: number }).fadeIn).toBe(1.5);

  // The slider never offers more than the clip has left: 6 s clip - 1.5 s fade-in = 4.5 s.
  await fillNumber("Fade out value", "6");
  expect(applied.at(-1)).toMatchObject({ type: "set_clip_fade", fadeOut: 4.5 });
  expect(rejected).toEqual([]);
  await fillNumber("Fade out value", "2");

  await fillNumber("Left / right value", "-0.5");
  expect(applied.at(-1)).toMatchObject({ type: "set_clip_audio", clipId: "c1", pan: -0.5 });

  // Click an EQ band slider near its top: a positive gain.
  const band = byLabel("100")!;
  expect(band, "EQ 100 Hz band").not.toBeNull();
  await act(async () => {
    await page.elementLocator(band).click({ position: { x: 13, y: 10 } } as never);
  });
  await settle();
  const eqOp = applied.at(-1) as { type: string; eq?: { low?: number } };
  expect(eqOp.type).toBe("set_clip_audio");
  expect(eqOp.eq?.low ?? 0).toBeGreaterThan(5);

  await act(async () => {
    await page.getByRole("switch", { name: "Compressor", exact: true }).first().click();
  });
  await settle();
  expect(applied.at(-1)).toMatchObject({ type: "set_clip_audio", compressor: { enabled: true } });
  await fillNumber("Mix value", "0.3");
  expect(applied.at(-1)).toMatchObject({ type: "set_clip_audio", reverb: { mix: 0.3 } });

  await act(async () => {
    await page.getByRole("switch", { name: "Ducking", exact: true }).first().click();
  });
  await settle();
  expect(applied.at(-1)).toMatchObject({ type: "set_clip_audio", duck: { enabled: true } });
  await act(async () => {
    await page.getByRole("button", { name: "Duck under Voice", exact: true }).first().click();
  });
  await settle();
  expect(applied.at(-1)).toMatchObject({ type: "set_clip_audio", duck: { sourceTrackId: "A2" } });
  expect(errors).toEqual([]);

  const stored = current.clips[0] as { volume: number; audio?: Record<string, unknown> };
  expect(stored.volume).toBe(1.5);
  expect(stored.audio).toMatchObject({ pan: -0.5, duck: { enabled: true, sourceTrackId: "A2" } });
  await shot("audio-tab-edited-dark");

  // Reset all audio puts the clip back to neutral in one undo step.
  await act(async () => {
    await page.getByRole("button", { name: "Reset all audio", exact: true }).first().click();
  });
  await settle();
  expect(applied.at(-1)).toMatchObject({ type: "batch" });
  const reset = current.clips[0] as {
    volume: number;
    audio?: unknown;
    fadeIn?: number;
    fadeOut?: number;
  };
  expect(reset.volume).toBe(1);
  expect(reset.audio).toBeUndefined();
  expect(reset.fadeIn).toBeUndefined();
});

test("the Audio tab in the light theme", async () => {
  installHost(populated());
  await mount({ dark: false });
  await openAudioTab();
  await shot("audio-tab-light");
  const scroller = [...container!.querySelectorAll("*")].find(
    (element) =>
      element.scrollHeight > element.clientHeight + 40 &&
      getComputedStyle(element).overflowY !== "visible" &&
      element.textContent?.includes("Equalizer"),
  ) as HTMLElement | undefined;
  if (scroller) {
    scroller.scrollTop = scroller.scrollHeight;
    await settle(200);
    await shot("audio-tab-light-bottom");
  }
});
