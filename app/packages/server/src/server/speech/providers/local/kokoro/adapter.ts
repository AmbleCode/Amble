import { Readable } from "node:stream";
import type { SpeechStreamResult, TextToSpeechProvider } from "../../../speech-provider.js";
import { chunkBuffer, float32ToPcm16le } from "../../../audio.js";
import {
  createModelInputs,
  kokoroModelProfile,
  KOKORO_SAMPLE_RATE,
  phonemesToChunks,
  validateKokoroSettings,
  type KokoroModelId,
  type KokoroModelInputs,
  type KokoroModelProfile,
} from "./model-inputs.js";

export interface KokoroInference {
  run(inputs: KokoroModelInputs): Promise<Float32Array>;
  release(): Promise<void> | void;
}

export interface KokoroResources {
  vocabulary: ReadonlyMap<string, number>;
  voices: Float32Array;
  /** `speakerId` is the speaker of this utterance; absent means the configured one. */
  phonemize(text: string, speakerId?: number): readonly string[] | Promise<readonly string[]>;
  inference: KokoroInference;
}

export interface KokoroConfig {
  preset: KokoroModelId;
  modelDir: string;
  speakerId?: number;
  speed?: number;
  numThreads?: number;
  /** The speech models directory; the optional pronunciation add-on is found beside it. */
  modelsDir?: string;
}

export type KokoroResourceFactory = (config: KokoroConfig) => Promise<KokoroResources>;

/** Per-utterance overrides of the configured voice (bot read-aloud). */
export interface KokoroVoiceOptions {
  speakerId?: number;
  speed?: number;
}

export class KokoroTTS implements TextToSpeechProvider {
  private queue: Promise<void> = Promise.resolve();
  private resources: KokoroResources | undefined;
  private closed = false;
  private readonly speakerId: number;
  private readonly speed: number;
  private readonly profile: KokoroModelProfile;
  private readonly config: KokoroConfig;
  private readonly createResources: KokoroResourceFactory;

  // Explicit fields, not parameter properties: the speech worker runs under Node's strip-only mode.
  constructor(config: KokoroConfig, createResources: KokoroResourceFactory) {
    this.config = config;
    this.createResources = createResources;
    this.profile = kokoroModelProfile(config.preset);
    this.speakerId = this.offeredSpeaker(config.speakerId ?? this.profile.defaultSpeakerId);
    this.speed = config.speed ?? 1;
    validateKokoroSettings(this.speakerId, this.speed, this.profile);
  }

  async synthesizeSpeech(text: string, voice?: KokoroVoiceOptions): Promise<SpeechStreamResult> {
    if (!text.trim()) throw new Error("Cannot synthesize empty text");
    const speakerId = this.offeredSpeaker(voice?.speakerId ?? this.speakerId);
    const speed = voice?.speed ?? this.speed;
    if (voice) validateKokoroSettings(speakerId, speed, this.profile);
    const request = this.queue.then(() => this.generate(text.trim(), speakerId, speed));
    this.queue = request.then(
      () => undefined,
      () => undefined,
    );
    return request;
  }

  // A speaker number saved for another model can name a voice this one does not offer.
  private offeredSpeaker(speakerId: number): number {
    const first = this.profile.firstSpeakerId ?? 0;
    return speakerId >= 0 && speakerId < first ? this.profile.defaultSpeakerId : speakerId;
  }

  private async getResources(): Promise<KokoroResources> {
    if (this.resources) return this.resources;
    const resources = await this.createResources(this.config);
    if (this.closed) {
      await resources.inference.release();
      throw new Error("TTS provider closed");
    }
    this.resources = resources;
    return resources;
  }

  private async generate(
    text: string,
    speakerId: number,
    speed: number,
  ): Promise<SpeechStreamResult> {
    if (this.closed) throw new Error("TTS provider closed");
    const resources = await this.getResources();
    const phonemes = await resources.phonemize(text, speakerId);
    const chunks = phonemesToChunks(phonemes, resources.vocabulary, this.profile);
    if (chunks.length === 0) throw new Error("KOKORO_NO_SPEAKABLE_TEXT");
    const pcm: Buffer[] = [];
    for (const ids of chunks) {
      // An already-started utterance finishes before free(); queued utterances deny admission.
      const raw = await resources.inference.run(
        createModelInputs(ids, resources.voices, speakerId, speed, this.profile),
      );
      if (!(raw instanceof Float32Array) || raw.length === 0 || !raw.every(Number.isFinite))
        throw new Error("KOKORO_AUDIO_INVALID");
      // Own the samples before releasing native buffers or crossing Electron IPC.
      pcm.push(float32ToPcm16le(Float32Array.from(raw)));
    }
    return {
      stream: Readable.from(chunkBuffer(Buffer.concat(pcm), KOKORO_SAMPLE_RATE * 0.05 * 2)),
      format: `pcm;rate=${KOKORO_SAMPLE_RATE}`,
    };
  }

  free(): void {
    if (this.closed) return;
    this.closed = true;
    void this.queue
      .then(async () => {
        const resources = this.resources;
        this.resources = undefined;
        await resources?.inference.release();
        return undefined;
      })
      .catch(() => undefined);
  }
}
