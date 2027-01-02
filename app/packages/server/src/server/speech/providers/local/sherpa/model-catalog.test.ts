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
import { isPiperModelId } from "../piper/voices.js";
import { PARAKEET_V2_MEMBERS } from "./parakeet-model-admission.js";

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

  test("every model names one download source with a full SHA-256 for what it fetches", () => {
    for (const spec of listSherpaOnnxModels()) {
      expect([spec.archiveUrl, spec.pinnedFiles].filter(Boolean)).toHaveLength(1);
      const hashes = spec.pinnedFiles?.files.map((file) => file.sha256) ?? [spec.sha256];
      for (const hash of hashes) expect(hash).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  // The GitHub release archives of these models are overwritten under the same name.
  test.each([
    "parakeet-tdt-0.6b-v2-int8",
    "parakeet-tdt-0.6b-v3-int8",
    "parakeet-tdt-ctc-0.6b-ja-int8",
  ] as const)("%s is pinned to one publisher revision, file by file", (id) => {
    const spec = getSherpaOnnxModelSpec(id);
    expect(spec.pinnedFiles?.baseUrl).toMatch(
      /^https:\/\/huggingface\.co\/csukuangfj\/[^/]+\/resolve\/[0-9a-f]{40}$/,
    );
    const files = spec.pinnedFiles!.files;
    expect(files.map((file) => file.name).sort()).toEqual([...spec.requiredFiles].sort());
    expect(spec.downloadSizeBytes).toBe(files.reduce((total, file) => total + file.sizeBytes, 0));
  });

  test("the v2 files downloaded are exactly the ones admission accepts", () => {
    const files = getSherpaOnnxModelSpec("parakeet-tdt-0.6b-v2-int8").pinnedFiles!.files;
    expect(files.map(({ sizeBytes, sha256 }) => ({ size: sizeBytes, sha256 }))).toEqual([
      PARAKEET_V2_MEMBERS.encoder,
      PARAKEET_V2_MEMBERS.decoder,
      PARAKEET_V2_MEMBERS.joiner,
      PARAKEET_V2_MEMBERS.tokens,
    ]);
  });

  test("every voice model matches its pinned release record", async () => {
    // Piper voices pin their files in the catalog itself (`../piper/piper.test.ts`).
    for (const id of LOCAL_TTS_MODEL_IDS.filter((model) => !isPiperModelId(model))) {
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
