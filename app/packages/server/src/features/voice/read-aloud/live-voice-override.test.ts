import { describe, expect, it, vi } from "vitest";
import pino from "pino";
import { OpenAITTS } from "../../../server/speech/providers/openai/tts.js";
import type { TextToSpeechProvider } from "../../../server/speech/speech-provider.js";
import { createBotLiveVoiceOverride, providerForBotVoice } from "./live-voice-override.js";

const logger = pino({ level: "silent" });
const stream = { stream: {} as never, format: "pcm;rate=24000" };

function localProvider() {
  const calls: Array<{ text: string; voice?: { speakerId?: number } }> = [];
  const provider = {
    synthesizeSpeech(text: string, voice?: { speakerId?: number }) {
      calls.push({ text, voice });
      return Promise.resolve(stream);
    },
  };
  return { provider: provider as TextToSpeechProvider, calls };
}

describe("bot live voice override", () => {
  it("speaks a Kokoro speaker through the local engine only", async () => {
    const { provider, calls } = localProvider();
    const speaker = providerForBotVoice(provider, { engine: "local", speakerId: 7 }, logger);
    await speaker?.synthesizeSpeech("hello");
    expect(calls).toEqual([{ text: "hello", voice: { speakerId: 7 } }]);
    const single: TextToSpeechProvider = { synthesizeSpeech: () => Promise.resolve(stream) };
    expect(providerForBotVoice(single, { engine: "local", speakerId: 7 }, logger)).toBeNull();
    expect(providerForBotVoice(provider, { engine: "openai", voice: "nova" }, logger)).toBeNull();
  });

  it("reuses the configured OpenAI key with the chosen voice", () => {
    const base = new OpenAITTS({ apiKey: "k", voice: "alloy", model: "tts-1" } as never, logger);
    const next = providerForBotVoice(base, { engine: "openai", voice: "nova" }, logger);
    expect(next).toBeInstanceOf(OpenAITTS);
    expect((next as OpenAITTS).getConfig()).toMatchObject({ apiKey: "k", voice: "nova" });
  });

  it("reports whether the voice applies and returns to the configured voice", async () => {
    const { provider, calls } = localProvider();
    const override = createBotLiveVoiceOverride(() => provider, logger);
    expect(override.select({ engine: "local", speakerId: 3 })).toBe(true);
    await override.tts()?.synthesizeSpeech("a");
    expect(calls.at(-1)?.voice).toEqual({ speakerId: 3 });
    expect(override.select({ engine: "openai", voice: "nova" })).toBe(false);
    // An unusable voice falls back to the configured provider rather than failing the call.
    expect(override.tts()).toBe(provider);
    override.select(null);
    expect(override.tts()).toBe(provider);
    const absent = createBotLiveVoiceOverride(null, logger);
    expect(absent.select({ engine: "local", speakerId: 1 })).toBe(false);
    expect(absent.tts()).toBeNull();
    vi.restoreAllMocks();
  });
});
