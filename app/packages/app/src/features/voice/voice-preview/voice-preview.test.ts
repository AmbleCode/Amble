import { describe, expect, it } from "vitest";
import { createVoicePreviewController, type VoicePreviewDeps } from "./preview-controller";
import {
  VOICE_PREVIEW_SAMPLE,
  VOICE_PREVIEW_SAMPLE_MANDARIN,
  planVoicePreview,
  type VoicePreviewSelection,
} from "./preview-plan";

type LocalSelection = Extract<VoicePreviewSelection, { engine: "local" }>;

function local(overrides: Partial<LocalSelection> = {}): LocalSelection {
  return {
    engine: "local",
    modelId: "kokoro-en-v0_19",
    hostModelId: "kokoro-en-v0_19",
    model: { status: "installed" },
    modelsLoading: false,
    speakerId: 1,
    speed: 1.25,
    ...overrides,
  };
}

describe("planVoicePreview", () => {
  it("speaks the fixed sample with the selected voice and speed", () => {
    expect(planVoicePreview(local(), true)).toEqual({
      kind: "ready",
      request: { text: VOICE_PREVIEW_SAMPLE, speakerId: 1, speed: 1.25 },
    });
  });

  it("gives a Chinese voice a Chinese sample but keeps a written message", () => {
    const chinese = local({
      modelId: "kokoro-int8-multi-lang-v1_1",
      hostModelId: "kokoro-int8-multi-lang-v1_1",
      speakerId: 3,
    });
    expect(planVoicePreview(chinese, true)).toMatchObject({
      request: { text: VOICE_PREVIEW_SAMPLE_MANDARIN },
    });
    expect(planVoicePreview(chinese, true, "Own words")).toMatchObject({
      request: { text: "Own words" },
    });
  });

  it("previews a Piper voice with a sentence in its own language", () => {
    const german = local({
      modelId: "piper-de_DE-thorsten-medium",
      hostModelId: "piper-de_DE-thorsten-medium",
      speakerId: 0,
    });
    expect(planVoicePreview(german, true)).toMatchObject({
      request: { text: expect.stringContaining("Hallo") },
    });
  });

  it("sends the unsaved OpenAI voice", () => {
    expect(planVoicePreview({ engine: "openai", voice: "nova", needsSave: false }, true)).toEqual({
      kind: "ready",
      request: { text: VOICE_PREVIEW_SAMPLE, engine: "openai", voice: "nova" },
    });
  });

  it.each([
    ["offline", local(), false],
    ["saveOpenAi", { engine: "openai", voice: "nova", needsSave: true }, true],
    ["modelChecking", local({ model: undefined, modelsLoading: true }), true],
    ["modelMissing", local({ model: { status: "not_installed" } }), true],
    ["modelMissing", local({ model: { status: "failed" } }), true],
    ["modelDownloading", local({ model: { status: "downloading" } }), true],
    ["modelDownloading", local({ model: { status: "extracting" } }), true],
    ["saveModel", local({ modelId: "kokoro-multi-lang-v1_0" }), true],
  ] as const)("blocks with %s", (blocker, selection, connected) => {
    expect(planVoicePreview(selection, connected)).toEqual({ kind: "blocked", blocker });
  });
});

interface Reply {
  audioBase64: string | null;
  mimeType: string | null;
  error: string | null;
}

const AUDIO: Reply = { audioBase64: "UklGRg==", mimeType: "audio/wav", error: null };

function harness(
  options: {
    synthesize?: () => Promise<Reply>;
    connected?: () => boolean;
    play?: VoicePreviewDeps["play"];
    client?: null;
  } = {},
) {
  const requests: unknown[] = [];
  const played: AbortSignal[] = [];
  const seen: string[] = [];
  const controller = createVoicePreviewController({
    getClient: () =>
      options.client === null
        ? null
        : {
            synthesizeSpeech: (input) => {
              requests.push(input);
              return options.synthesize?.() ?? Promise.resolve(AUDIO);
            },
          },
    isConnected: options.connected ?? (() => true),
    play: (base64, mimeType, signal) => {
      played.push(signal);
      return options.play?.(base64, mimeType, signal) ?? Promise.resolve();
    },
  });
  controller.subscribe(() => seen.push(controller.getState().status));
  return { controller, requests, played, seen };
}

function untilAborted(_base64: string, _mimeType: string | null, signal: AbortSignal) {
  return new Promise<void>((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(new Error("Playback stopped")));
  });
}

const REQUEST = { text: VOICE_PREVIEW_SAMPLE, speakerId: 1, speed: 1.25 };

describe("createVoicePreviewController", () => {
  it("goes from loading to playing to idle", async () => {
    const { controller, requests, seen } = harness();
    await controller.start(REQUEST);
    expect(requests).toEqual([REQUEST]);
    expect(seen).toEqual(["loading", "playing", "idle"]);
  });

  it("stops playback and stays idle", async () => {
    const { controller, played } = harness({ play: untilAborted });
    const run = controller.start(REQUEST);
    await Promise.resolve();
    await Promise.resolve();
    expect(controller.getState()).toEqual({ status: "playing" });
    controller.stop();
    await run;
    expect(played[0]?.aborted).toBe(true);
    expect(controller.getState()).toEqual({ status: "idle" });
  });

  it("never plays audio that arrives after Stop", async () => {
    let deliver: (reply: Reply) => void = () => undefined;
    const { controller, played } = harness({
      synthesize: () =>
        new Promise<Reply>((resolve) => {
          deliver = resolve;
        }),
    });
    const run = controller.start(REQUEST);
    controller.stop();
    deliver(AUDIO);
    await run;
    expect(played).toEqual([]);
    expect(controller.getState()).toEqual({ status: "idle" });
  });

  it.each([
    ["Local voice is not set up on this computer.", "localNotSetUp"],
    ["OpenAI voice is not set up on this computer.", "openAiNotSetUp"],
    ["TTS synthesis failed: 401", "openAiFailed"],
    ["ESPEAK_FAILED", "addon"],
    ["KOKORO_AUDIO_INVALID", "host"],
  ])("explains the computer's error %s", async (error, failure) => {
    const reply: Reply = { audioBase64: null, mimeType: null, error };
    const { controller } = harness({ synthesize: async () => reply });
    await controller.start(REQUEST);
    expect(controller.getState()).toEqual({ status: "failed", failure });
  });

  it.each([
    ["speech_synthesize_unavailable", true, "outdated"],
    ["Request timed out", true, "host"],
    ["Connection closed", false, "offline"],
  ])("explains a request that fails with %s", async (message, connected, failure) => {
    const { controller } = harness({
      synthesize: () => Promise.reject(new Error(message)),
      connected: () => connected,
    });
    await controller.start(REQUEST);
    expect(controller.getState()).toEqual({ status: "failed", failure });
  });

  it("reports an offline computer and a device that cannot play", async () => {
    const offline = harness({ client: null });
    await offline.controller.start(REQUEST);
    expect(offline.controller.getState()).toEqual({ status: "failed", failure: "offline" });

    const mute = harness({ play: () => Promise.reject(new Error("NotAllowedError")) });
    await mute.controller.start(REQUEST);
    expect(mute.controller.getState()).toEqual({ status: "failed", failure: "playback" });
    mute.controller.stop();
    expect(mute.controller.getState()).toEqual({ status: "idle" });
  });
});
