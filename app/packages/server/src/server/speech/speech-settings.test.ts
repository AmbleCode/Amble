import { describe, expect, test } from "vitest";

import { applyProductEnvAliases } from "../../utils/amble-env.js";
import { PersistedConfigSchema } from "../persisted-config.js";
import { resolveSpeechConfig } from "./speech-config-resolver.js";
import { readSpeechSettings } from "./speech-settings.js";

const persisted = PersistedConfigSchema.parse({ features: { voiceMode: { enabled: true } } });

/** Resolves speech the way the daemon process does: product aliases first, then configuration. */
function resolve(set: Record<string, string>) {
  const env: NodeJS.ProcessEnv = { ...set };
  applyProductEnvAliases(env);
  return resolveSpeechConfig({ paseoHome: "/tmp/amble-home", env, persisted }).speech;
}

describe("environment names shown in voice settings", () => {
  test.each([
    ["features.dictation.enabled", "PASEO_DICTATION_ENABLED", "AMBLE_DICTATION_ENABLED", "false"],
    [
      "features.dictation.stt.language",
      "PASEO_DICTATION_LANGUAGE",
      "AMBLE_DICTATION_LANGUAGE",
      "fr",
    ],
    ["features.voiceMode.stt.language", "PASEO_VOICE_LANGUAGE", "AMBLE_VOICE_LANGUAGE", "de"],
    [
      "features.dictation.stt.model",
      "PASEO_DICTATION_LOCAL_STT_MODEL",
      "AMBLE_DICTATION_LOCAL_STT_MODEL",
      "whisper-tiny-en",
    ],
    [
      "features.voiceMode.stt.model",
      "PASEO_VOICE_LOCAL_STT_MODEL",
      "AMBLE_VOICE_LOCAL_STT_MODEL",
      "whisper-tiny-en",
    ],
    [
      "features.voiceMode.tts.model",
      "PASEO_VOICE_LOCAL_TTS_MODEL",
      "AMBLE_VOICE_LOCAL_TTS_MODEL",
      "kokoro-multi-lang-v1_0",
    ],
    [
      "features.voiceMode.tts.speakerId",
      "PASEO_VOICE_LOCAL_TTS_SPEAKER_ID",
      "AMBLE_VOICE_LOCAL_TTS_SPEAKER_ID",
      "3",
    ],
    [
      "features.voiceMode.tts.speed",
      "PASEO_VOICE_LOCAL_TTS_SPEED",
      "AMBLE_VOICE_LOCAL_TTS_SPEED",
      "1.5",
    ],
  ])("%s names the Amble form, which the daemon reads", (path, set, shown, value) => {
    expect(readSpeechSettings(persisted, { [set]: value }).envOverrides[path]).toBe(shown);
    expect(resolve({ [shown]: value })).toEqual(resolve({ [set]: value }));
    expect(resolve({ [shown]: value })).not.toEqual(resolve({}));
  });

  test.each([
    ["features.voiceMode.enabled", "PASEO_VOICE_MODE_ENABLED", "false"],
    ["features.dictation.stt.provider", "PASEO_DICTATION_STT_PROVIDER", "openai"],
    ["features.voiceMode.stt.provider", "PASEO_VOICE_STT_PROVIDER", "openai"],
    ["features.voiceMode.tts.provider", "PASEO_VOICE_TTS_PROVIDER", "openai"],
  ])("%s keeps the only name the daemon reads", (path, name, value) => {
    expect(readSpeechSettings(persisted, { [name]: value }).envOverrides[path]).toBe(name);
    expect(resolve({ [name]: value })).not.toEqual(resolve({}));
    expect(resolve({ [name.replace("PASEO_", "AMBLE_")]: value })).toEqual(resolve({}));
  });

  test("reports names, never values", () => {
    const { envOverrides } = readSpeechSettings(persisted, {
      PASEO_VOICE_LANGUAGE: "private-value",
    });
    expect(JSON.stringify(envOverrides)).not.toContain("private-value");
  });
});
