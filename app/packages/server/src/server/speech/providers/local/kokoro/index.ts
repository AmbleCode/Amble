import { readFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { KokoroTTS, type KokoroConfig, type KokoroResources } from "./adapter.js";
import { createChineseFrontend, readChineseLexicon } from "./chinese-frontend.js";
import { createEnglishFrontend } from "./english-frontend.js";
import { kokoroModelProfile, readTokenVocabulary, readVoiceStyles } from "./model-inputs.js";
import { assertCleanKokoroModel } from "./model-assets.js";
import { createEspeakFrontend, type EspeakAddonFiles } from "./espeak-frontend.js";
import { resolvePronunciationAddon } from "./pronunciation-addon.js";
import { espeakVoiceForSpeaker } from "./speaker-languages.js";

export { KokoroTTS, type KokoroConfig, type KokoroResourceFactory } from "./adapter.js";
export {
  assertCleanKokoroModel,
  ensureCleanKokoroModel,
  isCleanKokoroModelReady,
} from "./model-assets.js";
export { isKokoroModelId, kokoroModelProfile, type KokoroModelId } from "./model-inputs.js";

export async function createKokoroResources(config: KokoroConfig): Promise<KokoroResources> {
  const profile = kokoroModelProfile(config.preset);
  await assertCleanKokoroModel(config.modelDir, undefined, profile.id);
  const require = createRequire(import.meta.url);
  const runtime = require("../sherpa/native-runtime/index.cjs") as {
    assertQualifiedOnnxBinding(): string;
  };
  runtime.assertQualifiedOnnxBinding();
  const [voices, tokens, phonemize, ort] = await Promise.all([
    readFile(path.join(config.modelDir, "voices.bin")),
    readFile(path.join(config.modelDir, "tokens.txt"), "utf8"),
    createEnglishFrontend(),
    import("onnxruntime-node"),
  ]);
  const vocabulary = readTokenVocabulary(tokens);
  const styles = readVoiceStyles(voices, profile);
  const session = await ort.InferenceSession.create(path.join(config.modelDir, profile.modelFile), {
    executionProviders: ["cpu"],
    intraOpNumThreads: config.numThreads ?? 2,
  });
  if (
    [...session.inputNames].sort().join(",") !== "speed,style,tokens" ||
    !session.outputNames.includes("audio")
  ) {
    await session.release();
    throw new Error("KOKORO_MODEL_INTERFACE_INVALID");
  }
  const chinese =
    profile.id === "kokoro-int8-multi-lang-v1_1"
      ? createChineseFrontend(
          readChineseLexicon(await readFile(path.join(config.modelDir, "lexicon-zh.txt"), "utf8")),
          phonemize,
        )
      : undefined;
  return {
    vocabulary,
    voices: styles,
    phonemize:
      chinese ??
      choosePhonemizer({
        modelsDir: config.modelsDir,
        modelId: profile.id,
        speakerId: config.speakerId ?? profile.defaultSpeakerId,
        english: phonemize,
      }),
    inference: {
      async run(inputs) {
        const feeds = {
          tokens: new ort.Tensor("int64", inputs.tokens, [1, inputs.tokens.length]),
          style: new ort.Tensor("float32", inputs.style, [1, 256]),
          speed: new ort.Tensor("float32", inputs.speed, [1]),
        };
        let result: Awaited<ReturnType<typeof session.run>> | undefined;
        try {
          result = await session.run(feeds);
          const audio = result.audio;
          if (!audio || !(audio.data instanceof Float32Array))
            throw new Error("KOKORO_AUDIO_INVALID");
          return Float32Array.from(audio.data);
        } finally {
          for (const tensor of Object.values(feeds)) tensor.dispose();
          if (result) for (const tensor of Object.values(result)) tensor.dispose();
        }
      },
      release: () => session.release(),
    },
  };
}

// A Spanish, French, Hindi, Italian or Portuguese voice is spoken through the optional pronunciation
// add-on (ADR-0177) when it is installed and verified. Without it the English frontend is kept,
// so the voice still speaks Latin-script text, with English pronunciation. The choice follows the
// speaker of each utterance, which can differ from the configured one.
export function choosePhonemizer(options: {
  modelsDir: string | undefined;
  modelId: string;
  /** The configured speaker, used when an utterance names none. */
  speakerId: number;
  english: KokoroResources["phonemize"];
  resolveAddon?: typeof resolvePronunciationAddon;
}): KokoroResources["phonemize"] {
  const { modelsDir, modelId, english, resolveAddon = resolvePronunciationAddon } = options;
  // Only a verified add-on is remembered, so one installed later is picked up.
  let verified: Promise<EspeakAddonFiles | null> | null = null;
  const addonFiles = (dir: string) => {
    verified ??= resolveAddon(dir).then((addon) => {
      if (addon.status === "ready") return addon.files;
      verified = null;
      return null;
    });
    return verified;
  };
  return (text, speakerId = options.speakerId) => {
    const voice = espeakVoiceForSpeaker(modelId, speakerId);
    if (!voice || !modelsDir) return english(text);
    return addonFiles(modelsDir).then((files) =>
      files ? createEspeakFrontend({ files, voice })(text) : english(text),
    );
  };
}

export function createLocalKokoroTTS(config: KokoroConfig): KokoroTTS {
  return new KokoroTTS(config, createKokoroResources);
}
