// Modified by Amble Contributors. See app/MODIFICATIONS.md.
//
// Wake phrases: a short phrase the user says to start a call without touching the phone
// ("hey Amble" / "hey ada"). The phone listens only while Amble is open, only when the user
// has turned listening on, and only binds a phrase to a Bot the user picked. Nothing is
// stored on the host; the phrase list stays on this device.
//
// Behaviour ported from the MIT-licensed reference recorded in legal/third-party-notices.txt:
// normalised phrases, the "at least two words" rule, whole-word in-order matching for spaced
// scripts, a contiguous run for scripts without word spacing, and the most specific phrase
// winning when several match.

export interface WakePhraseBinding {
  /** The Bot the call starts with. */
  botId: string;
  /** The Bot's name, for the settings row and the call it starts. */
  botName: string;
  phrase: string;
}

export interface CompiledWakePhrase extends WakePhraseBinding {
  /** Lowercased, single-spaced phrase, as matching reads it. */
  normalized: string;
  words: string[];
}

export type WakePhraseIssue = "empty" | "too_short" | "duplicate";

/** Lowercase, trim and collapse inner whitespace; the form matching reads. */
export function normalizeWakePhrase(phrase: string): string {
  return phrase.trim().replace(/\s+/g, " ").toLowerCase();
}

const UNSPACED_SCRIPT =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;

/** Lowercased, accent-folded runs of letters and digits. */
export function wakeWords(text: string): string[] {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0);
}

function usesWordSpacing(words: readonly string[]): boolean {
  return words.every((word) => !UNSPACED_SCRIPT.test(word));
}

/**
 * A phrase needs at least two words (or two characters for scripts without word spacing):
 * a single common word would fire constantly.
 */
export function isUsableWakePhrase(phrase: string): boolean {
  const words = wakeWords(phrase);
  if (words.length === 0) return false;
  if (usesWordSpacing(words)) return words.length >= 2;
  return words.join("").length >= 2;
}

/** Why a phrase cannot be saved, or null when it can. */
export function wakePhraseIssue(
  phrase: string,
  existing: readonly WakePhraseBinding[],
): WakePhraseIssue | null {
  const normalized = normalizeWakePhrase(phrase);
  if (!normalized) return "empty";
  if (!isUsableWakePhrase(normalized)) return "too_short";
  if (existing.some((binding) => normalizeWakePhrase(binding.phrase) === normalized)) {
    return "duplicate";
  }
  return null;
}

/** The phrases the listener will watch for, de-duplicated by normalised phrase. */
export function compileWakePhrases(
  bindings: readonly WakePhraseBinding[],
): CompiledWakePhrase[] {
  const seen = new Set<string>();
  const compiled: CompiledWakePhrase[] = [];
  for (const binding of bindings) {
    const normalized = normalizeWakePhrase(binding.phrase);
    if (!normalized || seen.has(normalized)) continue;
    // A one-word phrase would fire on ordinary speech; it is never watched for.
    if (!isUsableWakePhrase(normalized)) continue;
    seen.add(normalized);
    compiled.push({
      ...binding,
      normalized,
      words: wakeWords(normalized),
    });
  }
  return compiled;
}

function containsRun(needle: readonly string[], haystack: readonly string[]): boolean {
  if (needle.length === 0 || needle.length > haystack.length) return false;
  for (let start = 0; start <= haystack.length - needle.length; start += 1) {
    let matches = true;
    for (let index = 0; index < needle.length; index += 1) {
      if (haystack[start + index] !== needle[index]) {
        matches = false;
        break;
      }
    }
    if (matches) return true;
  }
  return false;
}

/**
 * Finds a bound wake phrase in a running transcript. Whole words in order for spaced
 * scripts ("hey fam" matches "ok hey fam what's up", never "hey family"); a contiguous run
 * for scripts without word spacing. The most specific phrase wins when several match.
 */
export function matchWakePhrase(
  transcript: string,
  bindings: readonly WakePhraseBinding[],
): CompiledWakePhrase | null {
  const phrases = compileWakePhrases(bindings).filter((phrase) =>
    isUsableWakePhrase(phrase.phrase),
  );
  if (phrases.length === 0) return null;
  const transcriptWords = wakeWords(transcript);
  if (transcriptWords.length === 0) return null;
  const compactTranscript = transcriptWords.join("");
  let best: { phrase: CompiledWakePhrase; length: number } | null = null;
  for (const phrase of phrases) {
    const spaced = usesWordSpacing(phrase.words);
    const matched = spaced
      ? containsRun(phrase.words, transcriptWords)
      : compactTranscript.includes(phrase.words.join(""));
    if (!matched) continue;
    const length = spaced ? phrase.words.length : phrase.words.join("").length;
    if (!best || length > best.length) best = { phrase, length };
  }
  return best?.phrase ?? null;
}
