import { describe, expect, it } from "vitest";
import {
  KOKORO_SPEEDS,
  defaultSpeakerFor,
  isEnglishVoice,
  isSpeakerValidForModel,
  selectedSpeakerFor,
  isSpokenByHost,
  kokoroVoicesFor,
  nearestSpeed,
} from "./kokoro-voices";

describe("kokoro voices", () => {
  it("lists distinct, in-range speakers for each model", () => {
    for (const [modelId, count] of [
      ["kokoro-en-v0_19", 11],
      ["kokoro-multi-lang-v1_0", 54],
    ] as const) {
      const voices = kokoroVoicesFor(modelId);
      expect(voices.length).toBeGreaterThan(0);
      expect(new Set(voices.map((voice) => voice.speakerId)).size).toBe(voices.length);
      for (const voice of voices) expect(voice.speakerId).toBeLessThan(count);
    }
  });

  it("offers the default speaker for its model", () => {
    for (const modelId of ["kokoro-en-v0_19", "kokoro-multi-lang-v1_0"]) {
      expect(kokoroVoicesFor(modelId).some((v) => v.speakerId === defaultSpeakerFor(modelId))).toBe(
        true,
      );
    }
    expect(kokoroVoicesFor("kokoro-multi-lang-v1_0")[3]?.name).toBe("Heart");
  });

  it("checks a speaker against the model's table", () => {
    expect(isSpeakerValidForModel("kokoro-en-v0_19", 10)).toBe(true);
    expect(isSpeakerValidForModel("kokoro-en-v0_19", 11)).toBe(false);
    expect(isSpeakerValidForModel("kokoro-multi-lang-v1_0", 53)).toBe(true);
    expect(isSpeakerValidForModel("some-future-model", 99)).toBe(true);
    expect(isSpeakerValidForModel("kokoro-en-v0_19", -1)).toBe(false);
  });

  it("offers each int8 download the voices of its full-size model", () => {
    for (const [compact, full] of [
      ["kokoro-int8-en-v0_19", "kokoro-en-v0_19"],
      ["kokoro-int8-multi-lang-v1_0", "kokoro-multi-lang-v1_0"],
    ]) {
      expect(kokoroVoicesFor(compact)).toEqual(kokoroVoicesFor(full));
      expect(defaultSpeakerFor(compact)).toBe(defaultSpeakerFor(full));
    }
  });

  it("offers all 54 Kokoro 1.0 voices and flags the non-English ones", () => {
    const voices = kokoroVoicesFor("kokoro-multi-lang-v1_0");
    expect(voices.map((voice) => voice.speakerId)).toEqual(Array.from({ length: 54 }, (_, i) => i));
    expect(voices.filter(isEnglishVoice)).toHaveLength(28);
    expect(voices[45]).toMatchObject({ name: "Xiaobei", language: "chinese" });
    expect(voices[28]).toMatchObject({ name: "Dora", language: "spanish" });
    expect(voices[53]).toMatchObject({ name: "Santa", language: "spanish", gender: "male" });
  });

  it("offers the 100 Chinese voices of Kokoro 1.1 and none of its English ones", () => {
    const voices = kokoroVoicesFor("kokoro-int8-multi-lang-v1_1");
    expect(voices.map((voice) => voice.speakerId)).toEqual(
      Array.from({ length: 100 }, (_, i) => i + 3),
    );
    expect(voices[0]).toMatchObject({ name: "Mandarin 001", gender: "female" });
    expect(voices[55]).toMatchObject({ name: "Mandarin 009", gender: "male" });
    expect(voices[99]).toMatchObject({ speakerId: 102, name: "Mandarin 100" });
    expect(voices.every(isSpokenByHost)).toBe(true);
    expect(isSpeakerValidForModel("kokoro-int8-multi-lang-v1_1", 0)).toBe(false);
    expect(selectedSpeakerFor("kokoro-int8-multi-lang-v1_1", null, 1)).toBe(3);
    expect(kokoroVoicesFor("kokoro-multi-lang-v1_0").filter(isSpokenByHost)).toHaveLength(41);
  });

  it("offers each Piper voice as the one voice of its model, with a sample in its language", () => {
    for (const [modelId, name, language] of [
      ["piper-en_GB-alba-medium", "Alba", "british"],
      ["piper-de_DE-thorsten-medium", "Thorsten", "german"],
      ["piper-fr_FR-siwis-medium", "Siwis", "french"],
      ["piper-es_ES-davefx-medium", "davefx", "spanish"],
    ] as const) {
      const voices = kokoroVoicesFor(modelId);
      expect(voices).toHaveLength(1);
      expect(voices[0]).toMatchObject({ speakerId: 0, name, language });
      expect(voices[0].piper?.sample).toBeTruthy();
      expect(isSpokenByHost(voices[0])).toBe(true);
      expect(selectedSpeakerFor(modelId, null, 7)).toBe(0);
    }
  });

  it("snaps a saved speed to an offered one", () => {
    expect(nearestSpeed(undefined)).toBe(1);
    expect(nearestSpeed(1.2)).toBe(1.25);
    expect(KOKORO_SPEEDS).toContain(nearestSpeed(0.1));
  });

  it("offers nothing for a model it does not know", () => {
    expect(kokoroVoicesFor("unknown")).toEqual([]);
  });
});
