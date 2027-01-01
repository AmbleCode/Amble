// Voices and speeds for the local Kokoro read-aloud models.
//
// The host already accepts `speakerId` and `speed` for the local voice-mode TTS (protocol
// `LocalTtsFields`, `features.voiceMode.tts`); nothing in Settings let a person choose them. The
// speaker ids below are the order of each model's `voices.bin`, from the sherpa-onnx Kokoro
// pages. Every voice is offered, including the v1.0 Spanish, French, Hindi, Italian, Japanese,
// Portuguese and Chinese ones. The host only has an English frontend, so those voices read
// Latin-script text with English pronunciation rules and produce nothing for Hindi, Japanese or
// Chinese script; `isEnglishVoice` lets the sheet say so.

export type KokoroVoiceLanguage =
  | "american"
  | "british"
  | "spanish"
  | "french"
  | "hindi"
  | "italian"
  | "japanese"
  | "portuguese"
  | "chinese"
  | "german";

export interface KokoroVoice {
  speakerId: number;
  /** Display name, for example "Heart". */
  name: string;
  language: KokoroVoiceLanguage;
  gender: "female" | "male";
  /** A Chinese voice of the model that has a Mandarin frontend on the host. */
  mandarin?: true;
  /** A Piper voice: a model of its own, which only installs together with the add-on. */
  piper?: { sample: string };
}

function voice(
  speakerId: number,
  name: string,
  language: KokoroVoice["language"],
  gender: KokoroVoice["gender"],
): KokoroVoice {
  return { speakerId, name, language, gender };
}

const BASE_VOICES: Record<string, readonly KokoroVoice[]> = {
  // 11 speakers.
  "kokoro-en-v0_19": [
    voice(0, "Default", "american", "female"),
    voice(1, "Bella", "american", "female"),
    voice(2, "Nicole", "american", "female"),
    voice(3, "Sarah", "american", "female"),
    voice(4, "Sky", "american", "female"),
    voice(5, "Adam", "american", "male"),
    voice(6, "Michael", "american", "male"),
    voice(7, "Emma", "british", "female"),
    voice(8, "Isabella", "british", "female"),
    voice(9, "George", "british", "male"),
    voice(10, "Lewis", "british", "male"),
  ],
  // 54 speakers; ids 0-27 are English.
  "kokoro-multi-lang-v1_0": [
    voice(0, "Alloy", "american", "female"),
    voice(1, "Aoede", "american", "female"),
    voice(2, "Bella", "american", "female"),
    voice(3, "Heart", "american", "female"),
    voice(4, "Jessica", "american", "female"),
    voice(5, "Kore", "american", "female"),
    voice(6, "Nicole", "american", "female"),
    voice(7, "Nova", "american", "female"),
    voice(8, "River", "american", "female"),
    voice(9, "Sarah", "american", "female"),
    voice(10, "Sky", "american", "female"),
    voice(11, "Adam", "american", "male"),
    voice(12, "Echo", "american", "male"),
    voice(13, "Eric", "american", "male"),
    voice(14, "Fenrir", "american", "male"),
    voice(15, "Liam", "american", "male"),
    voice(16, "Michael", "american", "male"),
    voice(17, "Onyx", "american", "male"),
    voice(18, "Puck", "american", "male"),
    voice(19, "Santa", "american", "male"),
    voice(20, "Alice", "british", "female"),
    voice(21, "Emma", "british", "female"),
    voice(22, "Isabella", "british", "female"),
    voice(23, "Lily", "british", "female"),
    voice(24, "Daniel", "british", "male"),
    voice(25, "Fable", "british", "male"),
    voice(26, "George", "british", "male"),
    voice(27, "Lewis", "british", "male"),
    voice(28, "Dora", "spanish", "female"),
    voice(29, "Alex", "spanish", "male"),
    voice(30, "Siwis", "french", "female"),
    voice(31, "Alpha", "hindi", "female"),
    voice(32, "Beta", "hindi", "female"),
    voice(33, "Omega", "hindi", "male"),
    voice(34, "Psi", "hindi", "male"),
    voice(35, "Sara", "italian", "female"),
    voice(36, "Nicola", "italian", "male"),
    voice(37, "Alpha", "japanese", "female"),
    voice(38, "Gongitsune", "japanese", "female"),
    voice(39, "Nezumi", "japanese", "female"),
    voice(40, "Tebukuro", "japanese", "female"),
    voice(41, "Kumo", "japanese", "male"),
    voice(42, "Dora", "portuguese", "female"),
    voice(43, "Alex", "portuguese", "male"),
    voice(44, "Santa", "portuguese", "male"),
    voice(45, "Xiaobei", "chinese", "female"),
    voice(46, "Xiaoni", "chinese", "female"),
    voice(47, "Xiaoxiao", "chinese", "female"),
    voice(48, "Xiaoyi", "chinese", "female"),
    voice(49, "Yunjian", "chinese", "male"),
    voice(50, "Yunxi", "chinese", "male"),
    voice(51, "Yunxia", "chinese", "male"),
    voice(52, "Yunyang", "chinese", "male"),
    voice(53, "Santa", "spanish", "male"),
  ],
};

// v1.1-zh names its Chinese speakers by number only: ids 3-57 are female, 58-102 male. Ids 0-2 are
// English voices the host does not offer. The numbers are the upstream ones, which have gaps.
const V1_1_FEMALE = (
  "001 002 003 004 005 006 007 008 017 018 019 021 022 023 024 026 027 028 032 036 038 039 040 " +
  "042 043 044 046 047 048 049 051 059 060 067 070 071 072 073 074 075 076 077 078 079 083 084 " +
  "085 086 087 088 090 092 093 094 099"
).split(" ");
const V1_1_MALE = (
  "009 010 011 012 013 014 015 016 020 025 029 030 031 033 034 035 037 041 045 050 052 053 054 " +
  "055 056 057 058 061 062 063 064 065 066 068 069 080 081 082 089 091 095 096 097 098 100"
).split(" ");
const V1_1_FIRST_SPEAKER = 3;
const V1_1_MODEL_ID = "kokoro-int8-multi-lang-v1_1";

const V1_1_VOICES: readonly KokoroVoice[] = [
  ...V1_1_FEMALE.map((number) => ({ number, gender: "female" as const })),
  ...V1_1_MALE.map((number) => ({ number, gender: "male" as const })),
].map(
  ({ number, gender }, index): KokoroVoice =>
    Object.assign(voice(V1_1_FIRST_SPEAKER + index, `Mandarin ${number}`, "chinese", gender), {
      mandarin: true as const,
    }),
);

function piperVoice(
  name: string,
  language: KokoroVoiceLanguage,
  gender: KokoroVoice["gender"],
  sample: string,
): readonly KokoroVoice[] {
  return [Object.assign(voice(0, name, language, gender), { piper: { sample } })];
}

// Piper voices speak one language each, so the preview uses a sentence in it.
const PIPER_VOICES: Record<string, readonly KokoroVoice[]> = {
  "piper-en_GB-alba-medium": piperVoice(
    "Alba",
    "british",
    "female",
    "Hi, this is how I sound when I read replies aloud in Amble.",
  ),
  "piper-de_DE-thorsten-medium": piperVoice(
    "Thorsten",
    "german",
    "male",
    "Hallo, so klinge ich, wenn ich Antworten in Amble vorlese.",
  ),
  "piper-fr_FR-siwis-medium": piperVoice(
    "Siwis",
    "french",
    "female",
    "Bonjour, voici ma voix quand je lis les réponses dans Amble.",
  ),
  "piper-es_ES-davefx-medium": piperVoice(
    "davefx",
    "spanish",
    "male",
    "Hola, así sueno cuando leo las respuestas en voz alta en Amble.",
  ),
};

// The int8 downloads are quantized graphs with the same voice table as their full-size model.
const KOKORO_VOICES: Record<string, readonly KokoroVoice[]> = {
  ...BASE_VOICES,
  "kokoro-int8-en-v0_19": BASE_VOICES["kokoro-en-v0_19"],
  "kokoro-int8-multi-lang-v1_0": BASE_VOICES["kokoro-multi-lang-v1_0"],
  [V1_1_MODEL_ID]: V1_1_VOICES,
  ...PIPER_VOICES,
};

/** True for the American and British voices, which the host's English frontend can speak. */
export function isEnglishVoice(entry: KokoroVoice): boolean {
  return entry.language === "american" || entry.language === "british";
}

/** Languages the optional pronunciation add-on can speak natively (ADR-0177). */
export function needsPronunciationAddon(entry: KokoroVoice): boolean {
  return (
    entry.language === "spanish" ||
    entry.language === "french" ||
    entry.language === "hindi" ||
    entry.language === "italian" ||
    entry.language === "portuguese"
  );
}

/** True when the host reads this voice's own language, possibly with the add-on. */
export function isSpokenByHost(entry: KokoroVoice): boolean {
  return (
    isEnglishVoice(entry) ||
    needsPronunciationAddon(entry) ||
    entry.mandarin === true ||
    entry.piper !== undefined
  );
}

/** The host's default read-aloud model, used while none is saved (`DEFAULT_LOCAL_TTS_MODEL`). */
export const KOKORO_DEFAULT_MODEL_ID = "kokoro-en-v0_19";

/** Voices to offer for a model, or an empty list for a model this app does not know. */
export function kokoroVoicesFor(modelId: string): readonly KokoroVoice[] {
  return KOKORO_VOICES[modelId] ?? [];
}

/** False only when the model is known and the speaker is outside its table. */
export function isSpeakerValidForModel(modelId: string, speakerId: number): boolean {
  const voices = KOKORO_VOICES[modelId];
  return voices === undefined || voices.some((entry) => entry.speakerId === speakerId);
}

/** The speaker the host uses when none is saved (`kokoroModelProfile.defaultSpeakerId`). */
export function defaultSpeakerFor(modelId: string): number {
  if (modelId === V1_1_MODEL_ID) return V1_1_FIRST_SPEAKER;
  return KOKORO_VOICES[modelId] === BASE_VOICES["kokoro-multi-lang-v1_0"] ? 3 : 0;
}

/** The voice a sheet shows as selected: the picked or saved one, if this model has it. */
export function selectedSpeakerFor(
  modelId: string,
  speakerId: number | null,
  savedSpeakerId: number | undefined,
): number {
  const effective = speakerId ?? savedSpeakerId ?? defaultSpeakerFor(modelId);
  // A saved voice from another model's table is not offered; fall back to this model's own.
  return kokoroVoicesFor(modelId).some((entry) => entry.speakerId === effective)
    ? effective
    : defaultSpeakerFor(modelId);
}

export const KOKORO_SPEEDS: readonly number[] = [0.75, 0.9, 1, 1.1, 1.25, 1.5];
export const KOKORO_DEFAULT_SPEED = 1;

/** The offered speed closest to a saved one, so a hand-edited value still selects something. */
export function nearestSpeed(speed: number | undefined): number {
  if (speed === undefined || !Number.isFinite(speed)) return KOKORO_DEFAULT_SPEED;
  return KOKORO_SPEEDS.reduce((best, candidate) =>
    Math.abs(candidate - speed) < Math.abs(best - speed) ? candidate : best,
  );
}
