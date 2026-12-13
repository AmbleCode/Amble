// Modified by Amble Contributors. See app/MODIFICATIONS.md.
//
// Spoken commands a voice call answers itself: the Stop and End phrases, and the hang-up
// requests a live call takes. Shared by the app (which edits the lists) and the computer
// (which consumes a command instead of sending it to the agent), so both read a phrase the
// same way.
//
// Matching is deliberately conservative: a command fires only when the WHOLE transcribed
// utterance equals a WHOLE configured phrase after canonicalisation. There is no substring,
// fuzzy or semantic matching, so "can you stop talking about that" is a request, not a Stop.
// Both the utterance and the configured phrases are canonicalised the same way, so a stored
// phrase needs no trimming, lowercasing or punctuation work first.
//
// Behaviour ported from the MIT-licensed reference recorded in legal/third-party-notices.txt.

/** A command a call carries out locally instead of sending the utterance to the agent. */
export type VoiceSpokenCommand = "stop" | "end";

/**
 * Spoken phrases that end a live call when the user asks to hang up. They sit beside the
 * user's own End phrases, so a call ends on "hang up" even when the model does not close it.
 */
export const HANG_UP_PHRASES: readonly string[] = [
  "hang up",
  "end the call",
  "end this call",
  "end call",
  "end the conversation",
  "end this conversation",
  "close the call",
  "you can hang up",
  "go ahead and hang up",
];

/**
 * Built-in Stop phrases per app language. Written for the recogniser, not for reading: a
 * whole utterance must equal one entry. Languages Amble ships without an entry use English.
 */
const BUILT_IN_STOP_PHRASES: Record<string, readonly string[]> = {
  ar: ["توقف", "توقف عن الكلام", "اصمت"],
  de: ["stopp", "stop", "hör auf", "sei still"],
  en: ["stop", "stop talking", "be quiet"],
  es: ["para", "detente", "cállate", "silencio"],
  fr: ["stop", "arrête", "tais-toi", "silence"],
  ja: ["ストップ", "止めて", "やめて", "静かにして"],
  ko: ["멈춰", "그만", "조용히 해"],
  "pt-BR": ["para", "pare", "chega", "silêncio"],
  ru: ["стоп", "хватит", "замолчи", "тише"],
  uk: ["стоп", "зупинись", "замовкни"],
  "zh-CN": ["停止", "别说了", "不要说了"],
};

/**
 * Built-in End phrases per app language. Avoid a word that also means hello.
 */
const BUILT_IN_END_PHRASES: Record<string, readonly string[]> = {
  ar: ["إلى اللقاء", "مع السلامة", "انتهت المحادثة", "هذا كل شيء"],
  de: ["tschüss", "auf wiedersehen", "gespräch beenden", "das war's"],
  en: ["goodbye", "bye", "end conversation", "that's all"],
  es: ["adiós", "chao", "terminar conversación", "eso es todo"],
  fr: ["au revoir", "bye", "terminer la conversation", "c'est tout"],
  ja: ["さようなら", "バイバイ", "じゃあね", "会話を終了", "以上です"],
  ko: ["안녕히 계세요", "잘 있어", "대화 종료", "이제 됐어"],
  "pt-BR": ["tchau", "até logo", "encerrar conversa", "é só isso"],
  ru: ["пока", "до свидания", "закончить разговор", "это всё"],
  uk: ["до побачення", "бувай", "завершити розмову", "це все"],
  "zh-CN": ["再见", "拜拜", "结束对话", "就这样吧"],
};

const FALLBACK_LANGUAGE = "en";

function builtInsFor(
  table: Record<string, readonly string[]>,
  language: string | undefined,
): readonly string[] {
  if (!language) return table[FALLBACK_LANGUAGE];
  const exact = table[language];
  if (exact) return exact;
  // "pt" or "zh" still finds the regional list when it is the only one.
  const base = language.split("-")[0];
  const regional = Object.keys(table).find((key) => key.split("-")[0] === base);
  return regional ? table[regional] : table[FALLBACK_LANGUAGE];
}

/** The Stop phrases a new profile follows: the app language's built-ins. */
export function builtInStopPhrases(language: string | undefined): string[] {
  return [...builtInsFor(BUILT_IN_STOP_PHRASES, language)];
}

/** The End phrases a new profile follows: the app language's built-ins. */
export function builtInEndPhrases(language: string | undefined): string[] {
  return [...builtInsFor(BUILT_IN_END_PHRASES, language)];
}

/**
 * The single normalisation used on both utterances and configured phrases: case folding,
 * typographic apostrophe folding (speech-to-text emits U+2019 for the U+0027 in
 * "that's all"), and leading/trailing whitespace and punctuation stripping. Internal
 * punctuation such as the folded apostrophe survives.
 */
export function canonicalizeSpokenPhrase(text: string): string {
  return text
    .toLowerCase()
    .replace(/\u2019/g, "'")
    .replace(/^[\s\p{P}]+/u, "")
    .replace(/[\s\p{P}]+$/u, "");
}

/**
 * True only when the whole utterance matches a whole configured phrase. An utterance that
 * canonicalises to empty never matches, and an empty list disables matching entirely.
 */
export function spokenPhraseMatches(
  utterance: string,
  phrases: readonly string[],
): boolean {
  const normalized = canonicalizeSpokenPhrase(utterance);
  if (!normalized) return false;
  return phrases.some((phrase) => canonicalizeSpokenPhrase(phrase) === normalized);
}

/**
 * Spoken courtesies around an end phrase ("okay, goodbye", "bye, thanks"). Pairs are written
 * as one entry, ahead of their single words, so "for now" goes as a whole.
 */
const LEADING_COURTESIES: readonly (readonly string[])[] = [
  ["all", "right"],
  ["thank", "you"],
  ["ok"],
  ["okay"],
  ["alright"],
  ["thanks"],
  ["cool"],
  ["great"],
  ["well"],
  ["so"],
  ["please"],
  ["好的"],
  ["好"],
  ["谢谢"],
];

const TRAILING_COURTESIES: readonly (readonly string[])[] = [
  ["for", "now"],
  ["thank", "you"],
  ["thanks"],
  ["now"],
  ["then"],
  ["please"],
  ["谢谢"],
];

const MAX_CHAINED_PHRASES = 3;

function commandWords(text: string): string[] {
  const words = canonicalizeSpokenPhrase(text)
    .split(/[^\p{L}\p{N}']+/u)
    .map((word) => word.replace(/^'+|'+$/g, ""))
    .filter((word) => word.length > 0);
  return words;
}

function stripCourtesies(words: string[]): string[] {
  const result = [...words];
  let changed = true;
  while (changed) {
    changed = false;
    for (const courtesy of LEADING_COURTESIES) {
      if (result.length > courtesy.length && startsWith(result, courtesy)) {
        result.splice(0, courtesy.length);
        changed = true;
      }
    }
    for (const courtesy of TRAILING_COURTESIES) {
      if (result.length > courtesy.length && endsWith(result, courtesy)) {
        result.splice(result.length - courtesy.length, courtesy.length);
        changed = true;
      }
    }
  }
  return result;
}

function startsWith(words: readonly string[], prefix: readonly string[]): boolean {
  return prefix.every((word, index) => words[index] === word);
}

function endsWith(words: readonly string[], suffix: readonly string[]): boolean {
  const offset = words.length - suffix.length;
  return suffix.every((word, index) => words[offset + index] === word);
}

function isSequenceOf(text: string, keys: ReadonlySet<string>, upTo: number): boolean {
  if (upTo <= 0) return false;
  for (const key of keys) {
    if (!key || !text.startsWith(key)) continue;
    const rest = text.slice(key.length);
    if (!rest || isSequenceOf(rest, keys, upTo - 1)) return true;
  }
  return false;
}

/**
 * Like `spokenPhraseMatches`, but for how a live model transcribes speech: inner spaces and
 * punctuation do not count ("Good bye." is "goodbye"), up to three phrases may follow each
 * other ("bye bye", "Bye. Goodbye."), and courtesies around them are allowed ("Okay,
 * goodbye.", "Bye, thanks!"). Anything else in the utterance still means it is not a
 * command ("goodbye to the old server" never matches).
 */
export function matchesSpokenCommand(
  utterance: string,
  phrases: readonly string[],
): boolean {
  if (spokenPhraseMatches(utterance, phrases)) return true;
  const spoken = stripCourtesies(commandWords(utterance)).join("");
  if (!spoken) return false;
  const keys = new Set(
    phrases
      .map((phrase) => stripCourtesies(commandWords(phrase)).join(""))
      .filter((key) => key.length > 0),
  );
  return isSequenceOf(spoken, keys, MAX_CHAINED_PHRASES);
}

/**
 * True when a live call's user turn, all of it, asks to end the call: one of the user's End
 * phrases, or asking to hang up. An emptied End list turns ending by voice off, hang-up
 * requests included.
 */
export function asksToEndCall(
  utterance: string,
  endPhrases: readonly string[],
): boolean {
  if (endPhrases.length === 0) return false;
  return matchesSpokenCommand(utterance, [...endPhrases, ...HANG_UP_PHRASES]);
}

/**
 * "End call:" at the very start of a live model's delegation: the model, having said its
 * goodbye, asks the call to close. "End the call:" counts too.
 */
export function isEndCallMarker(request: string): boolean {
  return /^\s*end[ -]?(?:(?:the|this)\s+)?call\s*:/i.test(request);
}

/**
 * The command a whole utterance carries out, End winning over Stop when a list puts the same
 * phrase in both. Null when the utterance is ordinary speech.
 */
export function spokenCommandFor(params: {
  utterance: string;
  stopPhrases: readonly string[];
  endPhrases: readonly string[];
}): VoiceSpokenCommand | null {
  if (asksToEndCall(params.utterance, params.endPhrases)) return "end";
  if (matchesSpokenCommand(params.utterance, params.stopPhrases)) return "stop";
  return null;
}

/**
 * Save-time canonicalisation for a phrase list: trim each entry, drop entries that
 * canonicalise to empty, and de-duplicate by the same canonical form used at runtime, keeping
 * the first occurrence's trimmed display form so user capitalisation survives.
 */
export function canonicalizedPhraseList(phrases: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const phrase of phrases) {
    const trimmed = phrase.trim();
    const canonical = canonicalizeSpokenPhrase(trimmed);
    if (!canonical || seen.has(canonical)) continue;
    seen.add(canonical);
    result.push(trimmed);
  }
  return result;
}
