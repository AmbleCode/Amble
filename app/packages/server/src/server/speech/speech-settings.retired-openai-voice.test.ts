import { describe, expect, test } from "vitest";
import { PersistedConfigSchema } from "../persisted-config.js";
import { resolveSpeechConfig } from "./speech-config-resolver.js";
import {
  mergeSpeechSettingsPatch,
  readSpeechSettings,
} from "./speech-settings.js";

const saved = (tts: Record<string, unknown>) =>
  PersistedConfigSchema.parse({
    features: { voiceMode: { enabled: true, tts } },
  });
const official = saved({
  provider: "openai",
  apiKey: "sk-saved",
  model: "tts-1",
  voice: "nova",
});
const resolve = (persisted: typeof official, env: NodeJS.ProcessEnv = {}) =>
  resolveSpeechConfig({ paseoHome: "/tmp/amble-test", env, persisted });

describe("retired OpenAI speech output", () => {
  test("a saved OpenAI choice speaks locally and says so, without rewriting the config", () => {
    const resolved = resolve(official);
    expect(resolved.speech.providers.voiceTts.provider).toBe("local");
    expect(resolved.openai?.tts).toBeUndefined();
    // The saved OpenAI model id is not mistaken for a local model.
    expect(resolved.speech.local?.models.voiceTts).toMatch(/^kokoro/);
    const read = readSpeechSettings(official, {});
    expect(read.features.voiceMode.tts).toEqual({
      provider: "local",
      retiredOpenAiVoice: true,
    });
  });

  test("an environment choice of OpenAI is moved too", () => {
    const resolved = resolve(saved({ provider: "local" }), {
      PASEO_VOICE_TTS_PROVIDER: "openai",
      OPENAI_API_KEY: "sk-env",
    });
    expect(resolved.speech.providers.voiceTts.provider).toBe("local");
  });

  test.each([
    {
      tts: {
        provider: "openai",
        apiKey: "k",
        baseUrl: "http://127.0.0.1:9/v1",
      },
      env: {},
    },
    {
      tts: { provider: "openai", apiKey: "k" },
      env: { OPENAI_BASE_URL: "http://speech/v1" },
    },
  ])("keeps an OpenAI-compatible server", ({ tts, env }) => {
    const resolved = resolve(saved(tts), env);
    expect(resolved.speech.providers.voiceTts.provider).toBe("openai");
    expect(resolved.openai?.tts).toMatchObject({ apiKey: "k" });
    expect(
      readSpeechSettings(saved(tts), env).features.voiceMode.tts
    ).not.toHaveProperty("retiredOpenAiVoice");
  });

  test("saving the local voice clears the old choice and its key", () => {
    const next = mergeSpeechSettingsPatch(official, {
      voiceMode: { tts: { provider: "local" } },
    });
    expect(next.features?.voiceMode?.tts).toEqual({ provider: "local" });
  });

  test("speech-to-text through OpenAI is unchanged", () => {
    const persisted = PersistedConfigSchema.parse({
      features: { dictation: { stt: { provider: "openai", apiKey: "k" } } },
    });
    const resolved = resolve(persisted);
    expect(resolved.speech.providers.dictationStt.provider).toBe("openai");
    expect(resolved.openai?.dictationStt).toEqual({
      apiKey: "k",
      model: "gpt-transcribe",
    });
  });
});
