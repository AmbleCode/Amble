import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { Readable } from "node:stream";
import type { SpeechStreamResult, TextToSpeechProvider } from "../../../speech-provider.js";
import { chunkBuffer, float32ToPcm16le } from "../../../audio.js";
import type { EspeakAddonFiles } from "../kokoro/espeak-frontend.js";
import { resolvePronunciationAddon } from "../kokoro/pronunciation-addon.js";
import { piperSentences, readPiperConfig, type PiperVoiceConfig } from "./frontend.js";
import { PIPER_VOICES, piperModelFile, type PiperModelId } from "./voices.js";

export interface PiperConfig {
  modelId: PiperModelId;
  modelDir: string;
  /** The speech models directory; the pronunciation add-on is found beside it. */
  modelsDir: string;
  speed?: number;
  numThreads?: number;
}

export interface PiperResources {
  config: PiperVoiceConfig;
  espeak: EspeakAddonFiles;
  run(ids: readonly number[], lengthScale: number): Promise<Float32Array>;
  release(): Promise<void> | void;
}

export type PiperResourceFactory = (config: PiperConfig) => Promise<PiperResources>;

async function createPiperResources(config: PiperConfig): Promise<PiperResources> {
  const addon = await resolvePronunciationAddon(config.modelsDir);
  if (addon.status !== "ready") throw new Error("PIPER_NEEDS_PRONUNCIATION_ADDON");
  const require = createRequire(import.meta.url);
  const runtime = require("../sherpa/native-runtime/index.cjs") as {
    assertQualifiedOnnxBinding(): string;
  };
  runtime.assertQualifiedOnnxBinding();
  const model = path.join(config.modelDir, piperModelFile(config.modelId));
  const [settings, ort] = await Promise.all([
    readFile(`${model}.json`, "utf8"),
    import("onnxruntime-node"),
  ]);
  const voice = readPiperConfig(settings);
  const session = await ort.InferenceSession.create(model, {
    executionProviders: ["cpu"],
    intraOpNumThreads: config.numThreads ?? 2,
  });
  return {
    config: voice,
    espeak: addon.files,
    async run(ids, lengthScale) {
      const { noise, noiseW } = voice.scales;
      const feeds = {
        input: new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]),
        input_lengths: new ort.Tensor("int64", BigInt64Array.of(BigInt(ids.length)), [1]),
        scales: new ort.Tensor("float32", Float32Array.of(noise, lengthScale, noiseW), [3]),
      };
      let result: Awaited<ReturnType<typeof session.run>> | undefined;
      try {
        result = await session.run(feeds);
        const audio = result.output;
        if (!audio || !(audio.data instanceof Float32Array)) throw new Error("PIPER_AUDIO_INVALID");
        return Float32Array.from(audio.data);
      } finally {
        for (const tensor of Object.values(feeds)) tensor.dispose();
        if (result) for (const tensor of Object.values(result)) tensor.dispose();
      }
    },
    release: () => session.release(),
  };
}

export class PiperTTS implements TextToSpeechProvider {
  private queue: Promise<void> = Promise.resolve();
  private resources: PiperResources | undefined;
  private closed = false;
  private readonly config: PiperConfig;
  private readonly createResources: PiperResourceFactory;

  // Explicit fields, not parameter properties: the speech worker runs under Node's strip-only mode.
  constructor(config: PiperConfig, createResources: PiperResourceFactory = createPiperResources) {
    this.config = config;
    this.createResources = createResources;
  }

  /** A Piper voice has one speaker, so only the speed of an override applies. */
  async synthesizeSpeech(text: string, voice?: { speed?: number }): Promise<SpeechStreamResult> {
    if (!text.trim()) throw new Error("Cannot synthesize empty text");
    const speed = voice?.speed ?? this.config.speed ?? 1;
    if (!Number.isFinite(speed) || speed <= 0) throw new Error("PIPER_SPEED_INVALID");
    const request = this.queue.then(() => this.generate(text.trim(), speed));
    this.queue = request.then(
      () => undefined,
      () => undefined,
    );
    return request;
  }

  private async generate(text: string, speed: number): Promise<SpeechStreamResult> {
    if (this.closed) throw new Error("TTS provider closed");
    this.resources ??= await this.createResources(this.config);
    const { config, espeak, run } = this.resources;
    const sentences = await piperSentences({
      text,
      files: espeak,
      voice: PIPER_VOICES[this.config.modelId],
      config,
    });
    if (sentences.length === 0) throw new Error("PIPER_NO_SPEAKABLE_TEXT");
    const pcm: Buffer[] = [];
    for (const ids of sentences) {
      const raw = await run(ids, config.scales.length / speed);
      if (raw.length === 0 || !raw.every(Number.isFinite)) throw new Error("PIPER_AUDIO_INVALID");
      pcm.push(float32ToPcm16le(raw));
    }
    return {
      stream: Readable.from(
        chunkBuffer(Buffer.concat(pcm), Math.round(config.sampleRate / 20) * 2),
      ),
      format: `pcm;rate=${config.sampleRate}`,
    };
  }

  free(): void {
    if (this.closed) return;
    this.closed = true;
    void this.queue
      .then(async () => {
        const resources = this.resources;
        this.resources = undefined;
        await resources?.release();
        return undefined;
      })
      .catch(() => undefined);
  }
}
