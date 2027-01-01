/**
 * Kokoro's ONNX export takes the same three inputs for every release, but the voice-style table
 * changed shape in v1.0: v0.19 stores 11 speakers in one `voices.bin`, while the multi-lang v1.0
 * table holds 54 speakers and 510 style rows per voice. Row count is also the style-table index,
 * so it must match the model that will consume it.
 *
 * The int8 releases are quantized graphs of the same two models, with identical voice and token
 * tables; only the graph's file name differs.
 */
export type KokoroModelId =
  | "kokoro-en-v0_19"
  | "kokoro-multi-lang-v1_0"
  | "kokoro-int8-en-v0_19"
  | "kokoro-int8-multi-lang-v1_0"
  | "kokoro-int8-multi-lang-v1_1";

export interface KokoroModelProfile {
  id: KokoroModelId;
  speakers: number;
  styleRows: number;
  /** Name of the ONNX graph inside the release archive and the installed model. */
  modelFile: string;
  /** Voice used when the saved speaker id is absent; v1.0's af_heart is its flagship female voice. */
  defaultSpeakerId: number;
  /** Speakers below this id are in the voice table but are not offered. */
  firstSpeakerId?: number;
}

export const KOKORO_STYLE_DIM = 256;
export const KOKORO_SAMPLE_RATE = 24000;

const V0_19 = { speakers: 11, styleRows: 511, defaultSpeakerId: 0 };
const V1_0 = { speakers: 54, styleRows: 510, defaultSpeakerId: 3 };

const KOKORO_MODEL_PROFILES: Record<KokoroModelId, KokoroModelProfile> = {
  "kokoro-en-v0_19": { id: "kokoro-en-v0_19", modelFile: "model.onnx", ...V0_19 },
  "kokoro-multi-lang-v1_0": { id: "kokoro-multi-lang-v1_0", modelFile: "model.onnx", ...V1_0 },
  "kokoro-int8-en-v0_19": { id: "kokoro-int8-en-v0_19", modelFile: "model.int8.onnx", ...V0_19 },
  "kokoro-int8-multi-lang-v1_0": {
    id: "kokoro-int8-multi-lang-v1_0",
    modelFile: "model.int8.onnx",
    ...V1_0,
  },
  // v1.1-zh: speakers 0-2 are English voices trained on synthetic recordings of unclear origin, so
  // only the Chinese speakers (3-102) are used.
  "kokoro-int8-multi-lang-v1_1": {
    id: "kokoro-int8-multi-lang-v1_1",
    modelFile: "model.int8.onnx",
    speakers: 103,
    styleRows: 510,
    defaultSpeakerId: 3,
    firstSpeakerId: 3,
  },
};

export function isKokoroModelId(modelId: string): modelId is KokoroModelId {
  return Object.prototype.hasOwnProperty.call(KOKORO_MODEL_PROFILES, modelId);
}

export function kokoroModelProfile(modelId: string): KokoroModelProfile {
  const profile = (KOKORO_MODEL_PROFILES as Record<string, KokoroModelProfile | undefined>)[
    modelId
  ];
  if (!profile) throw new Error("KOKORO_MODEL_PROFILE_UNKNOWN");
  return profile;
}

export interface KokoroModelInputs {
  tokens: BigInt64Array;
  style: Float32Array;
  speed: Float32Array;
}

export function readTokenVocabulary(text: string): Map<string, number> {
  const vocabulary = new Map<string, number>();
  for (const line of text.split(/\r?\n/u)) {
    if (!line) continue;
    const match = /^(.*)[ \t](\d+)$/u.exec(line);
    if (!match || !match[1]) throw new Error("KOKORO_TOKEN_VOCABULARY_INVALID");
    const symbol = match[1];
    const id = Number(match[2]);
    if (!Number.isSafeInteger(id) || vocabulary.has(symbol))
      throw new Error("KOKORO_TOKEN_VOCABULARY_INVALID");
    vocabulary.set(symbol, id);
  }
  if (!vocabulary.has(" ")) throw new Error("KOKORO_SPACE_TOKEN_MISSING");
  return vocabulary;
}

export function readVoiceStyles(bytes: Uint8Array, profile: KokoroModelProfile): Float32Array {
  const count = profile.speakers * profile.styleRows * KOKORO_STYLE_DIM;
  if (bytes.byteLength !== count * 4) throw new Error("KOKORO_VOICES_INVALID");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const voices = new Float32Array(count);
  for (let index = 0; index < count; index++) {
    const value = view.getFloat32(index * 4, true);
    if (!Number.isFinite(value)) throw new Error("KOKORO_VOICES_INVALID");
    voices[index] = value;
  }
  return voices;
}

export function validateKokoroSettings(
  speakerId: number,
  speed: number,
  profile: KokoroModelProfile,
): void {
  if (!Number.isInteger(speakerId) || speakerId < 0 || speakerId >= profile.speakers)
    throw new Error("KOKORO_SPEAKER_INVALID");
  const tensorSpeed = Math.fround(speed);
  if (!Number.isFinite(speed) || speed <= 0 || !Number.isFinite(tensorSpeed) || tensorSpeed <= 0)
    throw new Error("KOKORO_SPEED_INVALID");
}

const PAUSE_FOR_MISSING_MARK: Readonly<Record<string, string>> = {
  "-": " ",
  "(": ",",
  ")": ",",
  "[": ",",
  "]": ",",
};

export function phonemesToChunks(
  phonemes: readonly string[],
  vocabulary: ReadonlyMap<string, number>,
  profile: KokoroModelProfile,
): number[][] {
  const ids: number[] = [];
  for (const source of phonemes) {
    // The English frontend passes hyphens and brackets through as symbols, and some vocabularies
    // have no token for them (`model-inputs.ts`, "built-in", `->`). They become the nearest pause.
    const symbol = vocabulary.has(source) ? source : (PAUSE_FOR_MISSING_MARK[source] ?? source);
    // Any other symbol the model has no token for (an emoji, a CJK character) is skipped, as
    // hexgrad's Kokoro tokenizer does, so one symbol never silences a whole reply. Text with
    // nothing speakable left fails later with KOKORO_NO_SPEAKABLE_TEXT.
    const id = vocabulary.get(symbol);
    if (id === undefined) continue;
    ids.push(id);
    if (symbol === "." && phonemes.length > 0) ids.push(vocabulary.get(" ")!);
  }
  const chunks: number[][] = [];
  const space = vocabulary.get(" ");
  const boundaries = new Set(
    [" ", ".", ",", "!", "?", ";", ":"].map((symbol) => vocabulary.get(symbol)),
  );
  while (ids.length > 0) {
    let end = Math.min(ids.length, profile.styleRows - 1);
    if (end < ids.length) {
      while (end > 0 && !boundaries.has(ids[end - 1])) end--;
      if (end === 0) throw new Error("KOKORO_WORD_TOO_LONG");
    }
    const chunk = ids.splice(0, end);
    if (chunk.some((id) => id !== space)) chunks.push(chunk);
  }
  return chunks;
}

export function createModelInputs(
  ids: readonly number[],
  voices: Float32Array,
  speakerId: number,
  speed: number,
  profile: KokoroModelProfile,
): KokoroModelInputs {
  validateKokoroSettings(speakerId, speed, profile);
  if (ids.length === 0 || ids.length >= profile.styleRows)
    throw new Error("KOKORO_SEQUENCE_LENGTH_INVALID");
  if (ids.some((id) => !Number.isSafeInteger(id) || id < 0))
    throw new Error("KOKORO_TOKEN_ID_INVALID");
  if (voices.length !== profile.speakers * profile.styleRows * KOKORO_STYLE_DIM)
    throw new Error("KOKORO_VOICES_INVALID");
  const offset = (speakerId * profile.styleRows + ids.length) * KOKORO_STYLE_DIM;
  return {
    tokens: BigInt64Array.from([0, ...ids, 0], (id) => BigInt(id)),
    style: voices.slice(offset, offset + KOKORO_STYLE_DIM),
    speed: Float32Array.of(speed),
  };
}
