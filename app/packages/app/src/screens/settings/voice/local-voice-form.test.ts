import { describe, expect, it } from "vitest";
import type { SpeechSettingsPatch } from "@getpaseo/protocol/speech/rpc-schemas";
import { openSpeechProviderForm, type SpeechProviderFormSnapshot } from "./speech-provider-form";

function open(overrides: Partial<SpeechProviderFormSnapshot> = {}) {
  return openSpeechProviderForm({
    siteId: "voiceMode.tts",
    site: { provider: "local" },
    envOverrides: {},
    ...overrides,
  });
}

async function savedPatch(
  model: ReturnType<typeof open>,
): Promise<SpeechSettingsPatch | undefined> {
  let sent: SpeechSettingsPatch | undefined;
  expect(
    await model.save(async (patch) => {
      sent = patch;
    }),
  ).toEqual({ status: "saved" });
  return sent;
}

describe("local read-aloud voice and speed", () => {
  it("saves only the picked voice and speed", async () => {
    const form = open({ site: { provider: "local", model: "kokoro-multi-lang-v1_0" } });
    expect(form.getState().canSave).toBe(false);
    form.setSpeakerId(12);
    form.setSpeed(1.25);
    expect(await savedPatch(form)).toEqual({
      voiceMode: { tts: { provider: "local", speakerId: 12, speed: 1.25 } },
    });
  });

  it("does not offer a save for a pick equal to what is saved", () => {
    const form = open({ site: { provider: "local", speakerId: 3, speed: 1 } });
    form.setSpeakerId(3);
    form.setSpeed(1);
    expect(form.getState().canSave).toBe(false);
  });

  it("drops a picked voice the newly chosen model cannot use", async () => {
    const form = open({ site: { provider: "local", model: "kokoro-multi-lang-v1_0" } });
    form.setSpeakerId(20);
    form.setLocalModel("kokoro-en-v0_19");
    expect(form.getState().speakerId).toBeNull();
    expect(await savedPatch(form)).toEqual({
      voiceMode: { tts: { provider: "local", model: "kokoro-en-v0_19" } },
    });
  });

  it("keeps a picked voice the newly chosen model can use", async () => {
    const form = open({ site: { provider: "local", model: "kokoro-en-v0_19" } });
    form.setSpeakerId(5);
    form.setLocalModel("kokoro-multi-lang-v1_0");
    expect(await savedPatch(form)).toEqual({
      voiceMode: { tts: { provider: "local", model: "kokoro-multi-lang-v1_0", speakerId: 5 } },
    });
  });

  it("clears a saved voice that the newly chosen model has no row for", async () => {
    const form = open({
      site: { provider: "local", model: "kokoro-multi-lang-v1_0", speakerId: 20 },
    });
    form.setLocalModel("kokoro-en-v0_19");
    expect(await savedPatch(form)).toEqual({
      voiceMode: { tts: { provider: "local", model: "kokoro-en-v0_19", speakerId: null } },
    });
  });

  it("leaves a voice an environment variable decides alone", async () => {
    const form = open({
      site: { provider: "local", model: "kokoro-multi-lang-v1_0" },
      envOverrides: { "features.voiceMode.tts.speakerId": "PASEO_VOICE_LOCAL_TTS_SPEAKER_ID" },
    });
    form.setSpeakerId(12);
    expect(form.getState()).toMatchObject({ speakerId: null, canSave: false });
  });

  it("never sends a voice or speed for speech-to-text", async () => {
    const form = open({ siteId: "voiceMode.stt", site: { provider: "local" } });
    form.setSpeakerId(1);
    form.setSpeed(1.5);
    expect(form.getState().canSave).toBe(false);
  });
});
