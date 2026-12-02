import { describe, expect, it } from "vitest";
import {
  createModelInputs,
  isKokoroModelId,
  kokoroModelProfile,
  phonemesToChunks,
  readTokenVocabulary,
  readVoiceStyles,
  validateKokoroSettings,
} from "./model-inputs.js";

const v019 = kokoroModelProfile("kokoro-en-v0_19");
const v10 = kokoroModelProfile("kokoro-multi-lang-v1_0");

describe("Kokoro model inputs", () => {
  it("retains the literal-space vocabulary entry", () => {
    const vocabulary = readTokenVocabulary("_ 0\n  1\na 2\n. 3\n");
    expect(vocabulary.get(" ")).toBe(1);
    expect(phonemesToChunks(["a", "."], vocabulary, v019)).toEqual([[2, 3, 1]]);
  });
  it("rejects missing/duplicate vocabulary entries", () => {
    expect(() => readTokenVocabulary("a 2\n")).toThrow("KOKORO_SPACE_TOKEN_MISSING");
    expect(() => readTokenVocabulary("  1\na 2\na 3\n")).toThrow("KOKORO_TOKEN_VOCABULARY_INVALID");
  });
  it("skips a symbol the model has no token for instead of failing the whole reply", () => {
    const vocabulary = new Map([
      [" ", 1],
      ["a", 2],
    ]);
    expect(phonemesToChunks(["a", "😀", " ", "日", "a"], vocabulary, v019)).toEqual([[2, 1, 2]]);
    expect(phonemesToChunks(["😀"], vocabulary, v019)).toEqual([]);
  });
  it("speaks a hyphen or bracket the model lacks as the nearest pause", () => {
    const vocabulary = new Map([
      [" ", 1],
      ["a", 2],
      [",", 3],
    ]);
    // "a-a (a)" from the English frontend, against a vocabulary with no "-", "(" or ")".
    expect(phonemesToChunks(["a", "-", "a", " ", "(", "a", ")"], vocabulary, v019)).toEqual([
      [2, 1, 2, 1, 3, 2, 3],
    ]);
    // A vocabulary that has the mark keeps it.
    expect(phonemesToChunks(["a", "-", "a"], new Map([...vocabulary, ["-", 4]]), v019)).toEqual([
      [2, 4, 2],
    ]);
  });
  it("chunks on boundaries without losing a token and rejects an oversized word", () => {
    const vocabulary = new Map([
      [" ", 1],
      ["a", 2],
    ]);
    const phonemes = Array.from({ length: 300 }, () => ["a", " "]).flat();
    const chunks = phonemesToChunks(phonemes, vocabulary, v019);
    expect(chunks.flat()).toEqual(phonemes.map((symbol) => vocabulary.get(symbol)));
    expect(chunks.every((chunk) => chunk.length < v019.styleRows)).toBe(true);
    expect(() =>
      phonemesToChunks(Array<string>(v019.styleRows).fill("a"), vocabulary, v019),
    ).toThrow("KOKORO_WORD_TOO_LONG");
  });
  it("addresses each of eleven v0.19 speakers at the exact phoneme-length style row", () => {
    const voices = new Float32Array(v019.speakers * v019.styleRows * 256);
    for (let speaker = 0; speaker < v019.speakers; speaker++) {
      voices[(speaker * v019.styleRows + 2) * 256] = speaker + 0.5;
      const input = createModelInputs([2, 3], voices, speaker, 1.25, v019);
      expect([...input.tokens]).toEqual([0n, 2n, 3n, 0n]);
      expect(input.style.length).toBe(256);
      expect(input.style[0]).toBe(speaker + 0.5);
      expect(input.speed[0]).toBe(1.25);
      input.style[0] = -10;
      expect(voices[(speaker * v019.styleRows + 2) * 256]).toBe(speaker + 0.5);
    }
  });
  it("uses v1.0's 54 speakers and 510-row style table", () => {
    expect(v10.speakers).toBe(54);
    expect(v10.styleRows).toBe(510);
    const voices = new Float32Array(v10.speakers * v10.styleRows * 256);
    for (const speaker of [0, v10.defaultSpeakerId, 53]) {
      voices[(speaker * v10.styleRows + 2) * 256] = speaker + 0.5;
      const input = createModelInputs([2, 3], voices, speaker, 1, v10);
      expect(input.style[0]).toBe(speaker + 0.5);
    }
    expect(() => validateKokoroSettings(54, 1, v10)).toThrow("KOKORO_SPEAKER_INVALID");
    expect(() => validateKokoroSettings(11, 1, v10)).not.toThrow();
    expect(() => createModelInputs([2, 3], voices, 0, 1, v019)).toThrow("KOKORO_VOICES_INVALID");
  });
  it("rejects invalid IDs/speeds and incomplete or nonfinite voice tensors", () => {
    for (const speaker of [-1, v019.speakers, 0.5, NaN])
      expect(() => validateKokoroSettings(speaker, 1, v019)).toThrow("KOKORO_SPEAKER_INVALID");
    for (const speed of [0, -1, Infinity, NaN, Number.MIN_VALUE, 1e-50, 1e40])
      expect(() => validateKokoroSettings(0, speed, v019)).toThrow("KOKORO_SPEED_INVALID");
    expect(() => readVoiceStyles(new Uint8Array(4), v019)).toThrow("KOKORO_VOICES_INVALID");
    expect(() =>
      readVoiceStyles(new Uint8Array(v10.speakers * v10.styleRows * 256 * 4), v019),
    ).toThrow("KOKORO_VOICES_INVALID");
    const bytes = new Uint8Array(v019.speakers * v019.styleRows * 256 * 4);
    new DataView(bytes.buffer).setFloat32(0, Infinity, true);
    expect(() => readVoiceStyles(bytes, v019)).toThrow("KOKORO_VOICES_INVALID");
  });
  it("recognizes only the shipped Kokoro model ids", () => {
    expect(isKokoroModelId("kokoro-en-v0_19")).toBe(true);
    expect(isKokoroModelId("kokoro-multi-lang-v1_0")).toBe(true);
    expect(isKokoroModelId("whisper-base")).toBe(false);
    expect(() => kokoroModelProfile("whisper-base")).toThrow("KOKORO_MODEL_PROFILE_UNKNOWN");
  });
});
