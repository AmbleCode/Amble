import { describe, expect, test } from "vitest";

import {
  DEFAULT_LOCAL_STT_MODEL,
  DEFAULT_LOCAL_TTS_MODEL,
  LOCAL_STT_MODEL_IDS,
  LOCAL_TTS_MODEL_IDS,
  engineFiles,
  getLocalSttEngine,
  getSherpaOnnxModelSpec,
  listSherpaOnnxModels,
} from "./model-catalog.js";
import { readKokoroSource, assertKokoroSource } from "../kokoro/model-assets.js";
import { isKokoroModelId, kokoroModelProfile, KOKORO_STYLE_DIM } from "../kokoro/model-inputs.js";

describe("local speech model catalog", () => {
  test("every admitted model carries the presentation the Voice page shows", () => {
    for (const spec of listSherpaOnnxModels()) {
      expect(spec.label.length).toBeGreaterThan(0);
      expect(spec.description.length).toBeGreaterThan(0);
      expect(spec.languages.length).toBeGreaterThan(0);
      expect(spec.downloadSizeBytes).toBeGreaterThan(0);
      expect(spec.requiredFiles.length).toBeGreaterThan(0);
    }
  });

  test("every recognition model declares an engine and derives its required files", () => {
    for (const id of LOCAL_STT_MODEL_IDS) {
      const spec = getSherpaOnnxModelSpec(id);
      expect(spec.kind).toBe("stt-offline");
      if (spec.kind !== "stt-offline") continue;
      expect(spec.engine.family).toBeTruthy();
      expect(spec.requiredFiles).toEqual(engineFiles(spec.engine));
      expect(engineFiles(getLocalSttEngine(id)).length).toBeGreaterThan(0);
    }
  });

  test("admits the license-clear multilingual recognizers", () => {
    expect(LOCAL_STT_MODEL_IDS).toEqual(
      expect.arrayContaining([
        "whisper-tiny-en",
        "whisper-base",
        "whisper-turbo",
        "dolphin-base-int8",
        "giga-am-v3-ru",
      ]),
    );
    // Held pending legal review: SenseVoice uses a custom FunASR model license.
    expect(LOCAL_STT_MODEL_IDS).not.toContain("sense-voice-int8");
  });

  test("every voice model matches its pinned release record", async () => {
    for (const id of LOCAL_TTS_MODEL_IDS) {
      const spec = getSherpaOnnxModelSpec(id);
      if (!isKokoroModelId(id)) throw new Error(`no Kokoro profile for ${id}`);
      const source = await readKokoroSource(id);
      assertKokoroSource(source);
      expect(source.modelId).toBe(id);
      expect(source.archiveUrl).toBe(spec.archiveUrl);
      expect(source.archiveSha256).toBe(spec.sha256);
      const profile = kokoroModelProfile(id);
      expect(source.files.find((file) => file.name === "voices.bin")?.bytes).toBe(
        profile.speakers * profile.styleRows * KOKORO_STYLE_DIM * Float32Array.BYTES_PER_ELEMENT,
      );
      expect([...spec.requiredFiles].sort()).toEqual(
        [...source.files.map((file) => file.name), "component-manifest.json"].sort(),
      );
    }
  });

  test("keeps one default per role and lists models by kind", () => {
    expect(DEFAULT_LOCAL_STT_MODEL).toBe("parakeet-tdt-0.6b-v2-int8");
    expect(DEFAULT_LOCAL_TTS_MODEL).toBe("kokoro-en-v0_19");
    expect(LOCAL_STT_MODEL_IDS).not.toContain(DEFAULT_LOCAL_TTS_MODEL);
    expect(LOCAL_TTS_MODEL_IDS).not.toContain(DEFAULT_LOCAL_STT_MODEL);
  });
});
