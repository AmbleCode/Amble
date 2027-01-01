import { runEspeak, type EspeakAddonFiles, type EspeakRunner } from "../kokoro/espeak-frontend.js";

// Turns text into the id sequence a Piper graph takes: eSpeak NG phonemes, one code point each
// (NFD), looked up in the voice's own `phoneme_id_map`, as Piper's phonemizer does.

export interface PiperVoiceConfig {
  sampleRate: number;
  scales: { noise: number; length: number; noiseW: number };
  ids: ReadonlyMap<string, readonly number[]>;
  /** Vowel pairs the voice was trained to read as one symbol. */
  clusters: ReadonlySet<string>;
}

const PAD = "_";
const BOS = "^";
const EOS = "$";
const MAX_TEXT_CHARS = 8_000;
const MAX_CLAUSES = 256;

interface RawPiperConfig {
  audio?: { sample_rate?: number };
  inference?: { noise_scale?: number; length_scale?: number; noise_w?: number };
  phoneme_id_map?: Record<string, number[]>;
  vowel_clusters?: string[][];
}

export function readPiperConfig(text: string): PiperVoiceConfig {
  const raw = JSON.parse(text) as RawPiperConfig;
  const ids = new Map(Object.entries(raw.phoneme_id_map ?? {}));
  const sampleRate = raw.audio?.sample_rate;
  const { noise_scale: noise, length_scale: length, noise_w: noiseW } = raw.inference ?? {};
  if (
    !sampleRate ||
    noise === undefined ||
    length === undefined ||
    noiseW === undefined ||
    ![PAD, BOS, EOS].every((symbol) => ids.has(symbol))
  )
    throw new Error("PIPER_CONFIG_INVALID");
  return {
    sampleRate,
    scales: { noise, length, noiseW },
    ids,
    clusters: new Set((raw.vowel_clusters ?? []).map((cluster) => cluster.join(""))),
  };
}

// eSpeak drops punctuation, so text is split at it and the marks are put back after each clause.
const PUNCTUATION = /([.!?…]+|[;:,])/u;
const SENTENCE_END = /[.!?…]/u;
// eSpeak marks a switch of language inside a clause as "(en)".
const LANGUAGE_FLAG = /\([a-z-]+\)/gu;

/** One id sequence per sentence, so a long reply is synthesized in bounded pieces. */
export async function piperSentences(options: {
  text: string;
  files: EspeakAddonFiles;
  voice: string;
  config: PiperVoiceConfig;
  run?: EspeakRunner;
}): Promise<number[][]> {
  const { text, files, voice, config, run = runEspeak } = options;
  if (text.length > MAX_TEXT_CHARS) throw new Error("ESPEAK_TEXT_TOO_LONG");
  const parts = text.split(PUNCTUATION).filter((part) => part.trim().length > 0);
  if (parts.length > MAX_CLAUSES) throw new Error("ESPEAK_TEXT_TOO_LONG");
  const sentences: number[][] = [];
  let phonemes = "";
  const flush = () => {
    const ids = phonemeIds(phonemes, config);
    if (ids) sentences.push(ids);
    phonemes = "";
  };
  for (const part of parts) {
    if (PUNCTUATION.test(part)) {
      const mark = part === "…" ? "." : part[0];
      if (phonemes) phonemes += mark;
      if (SENTENCE_END.test(mark)) flush();
      continue;
    }
    const ipa = await run({ files, voice, text: part.trim(), ipa: "--ipa" });
    const clause = ipa.replace(LANGUAGE_FLAG, "").replace(/\s+/gu, " ").trim();
    if (clause) phonemes += (phonemes ? " " : "") + clause;
  }
  flush();
  return sentences;
}

/** Null when the voice has a symbol for none of the phonemes. */
function phonemeIds(phonemes: string, config: PiperVoiceConfig): number[] | null {
  const points = [...phonemes.normalize("NFD")];
  const pad = config.ids.get(PAD)!;
  const ids = [...config.ids.get(BOS)!, ...pad];
  let spoken = false;
  for (let index = 0; index < points.length; index++) {
    let symbol = points[index];
    const pair = symbol + (points[index + 1] ?? "");
    if (config.clusters.has(pair) && config.ids.has(pair)) {
      symbol = pair;
      index++;
    }
    const found = config.ids.get(symbol);
    if (!found) continue;
    ids.push(...found, ...pad);
    spoken ||= /\p{L}/u.test(symbol);
  }
  ids.push(...config.ids.get(EOS)!);
  return spoken ? ids : null;
}
