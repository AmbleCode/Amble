import pino from "pino";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTempDir, removeTempDir } from "../../../../../test-utils/temp-dir.js";
import { listLocalSpeechModels } from "../models.js";
import { SHERPA_ONNX_MODEL_CATALOG } from "../sherpa/model-catalog.js";
import { ensureSherpaOnnxModel } from "../sherpa/model-downloader.js";
import { piperSentences, readPiperConfig } from "./frontend.js";
import { PiperTTS, type PiperResources } from "./tts.js";
import { isPiperModelId, PIPER_VOICES, piperModelFile } from "./voices.js";

const CONFIG = JSON.stringify({
  audio: { sample_rate: 22050 },
  inference: { noise_scale: 0.5, length_scale: 1, noise_w: 0.333 },
  phoneme_id_map: {
    _: [0],
    "^": [1],
    $: [2],
    " ": [3],
    ".": [10],
    ",": [8],
    b: [15],
    aɪ: [161],
    a: [14],
    ɪ: [74],
  },
  vowel_clusters: [["a", "ɪ"]],
});
const files = { executable: "espeak-ng", dataDir: "data" };
const PIPER_IDS = Object.keys(PIPER_VOICES).filter(isPiperModelId);

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map(removeTempDir));
});

describe("Piper text to ids", () => {
  it("splits sentences, keeps punctuation and reads a trained vowel pair as one symbol", async () => {
    const clauses: string[] = [];
    const sentences = await piperSentences({
      text: "one, two. three",
      files,
      voice: "de",
      config: readPiperConfig(CONFIG),
      run: async ({ text, ipa }) => {
        expect(ipa).toBe("--ipa");
        clauses.push(text);
        return text === "two" ? "(en)b(de)\n" : " aɪ\n";
      },
    });
    expect(clauses).toEqual(["one", "two", "three"]);
    expect(sentences).toEqual([
      [1, 0, 161, 0, 8, 0, 3, 0, 15, 0, 10, 0, 2],
      [1, 0, 161, 0, 2],
    ]);
  });

  it("rejects settings without the framing symbols", () => {
    expect(() => readPiperConfig("{}")).toThrow("PIPER_CONFIG_INVALID");
  });
});

describe("Piper speech", () => {
  it("fails, and loads the voice once, when there is nothing to say", async () => {
    const run = vi.fn();
    const create = vi.fn(
      async (): Promise<PiperResources> => ({
        config: readPiperConfig(CONFIG),
        espeak: files,
        run,
        release: vi.fn(),
      }),
    );
    const tts = new PiperTTS(
      { modelId: "piper-de_DE-thorsten-medium", modelDir: "m", modelsDir: "d" },
      create,
    );
    await expect(tts.synthesizeSpeech("...")).rejects.toThrow("PIPER_NO_SPEAKABLE_TEXT");
    await expect(tts.synthesizeSpeech("!")).rejects.toThrow("PIPER_NO_SPEAKABLE_TEXT");
    expect(create).toHaveBeenCalledTimes(1);
    expect(run).not.toHaveBeenCalled();
  });
});

describe("Piper models", () => {
  it("pins every voice file to one revision with a checksum", () => {
    for (const id of PIPER_IDS) {
      const entry = SHERPA_ONNX_MODEL_CATALOG[id];
      expect(entry.pinnedFiles.baseUrl).toMatch(/\/resolve\/[a-f0-9]{40}\//u);
      expect(entry.requiredFiles).toEqual(entry.pinnedFiles.files.map((file) => file.name));
      expect(entry.requiredFiles).toContain(piperModelFile(id));
      let total = 0;
      for (const file of entry.pinnedFiles.files) {
        expect(file.sha256).toMatch(/^[a-f0-9]{64}$/u);
        total += file.sizeBytes;
      }
      expect(entry.downloadSizeBytes).toBe(total);
    }
  });

  it("offers the voices only where the add-on can be installed", () => {
    const ids = (installable: boolean) =>
      listLocalSpeechModels(installable)
        .map((model) => model.id)
        .filter(isPiperModelId);
    expect(ids(true)).toEqual(PIPER_IDS);
    expect(ids(false)).toEqual([]);
  });

  it("installs the add-on as part of downloading a voice, before the voice", async () => {
    const modelsDir = await createTempDir("piper-");
    directories.push(modelsDir);
    const installAddon = vi.fn(async () => {
      throw new Error("stop after the add-on");
    });
    await expect(
      ensureSherpaOnnxModel({
        modelsDir,
        modelId: "piper-fr_FR-siwis-medium",
        logger: pino({ level: "silent" }),
        installAddon,
      }),
    ).rejects.toThrow("stop after the add-on");
    expect(installAddon).toHaveBeenCalledWith(expect.objectContaining({ modelsDir }));
  });

  it("says the add-on is unavailable while no release of it is registered", async () => {
    const modelsDir = await createTempDir("piper-");
    directories.push(modelsDir);
    await expect(
      ensureSherpaOnnxModel({
        modelsDir,
        modelId: "piper-fr_FR-siwis-medium",
        logger: pino({ level: "silent" }),
      }),
    ).rejects.toMatchObject({ code: "PRONUNCIATION_ADDON_UNAVAILABLE" });
  });
});
