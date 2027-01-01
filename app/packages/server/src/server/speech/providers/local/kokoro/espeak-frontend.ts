// Pronunciation for the Kokoro voices the bundled English frontend cannot speak (Spanish, French,
// Hindi, Italian, Portuguese). It drives an optional, separate, unmodified `espeak-ng` program
// installed by the pronunciation add-on (ADR-0177). eSpeak NG is GPL-3.0-or-later: Amble never
// links it, loads it in process or ships it in the core app. The program is started with fixed
// arguments, no shell, the text on stdin and bounded time and output, so it is only an
// isolated text-to-IPA converter.
//
// The IPA-to-Kokoro symbol rewrite below follows hexgrad/misaki `EspeakG2P` (Apache-2.0) for
// Kokoro v1.0, which is how the model was trained.
import { spawn } from "node:child_process";

/** eSpeak voice names for the Kokoro languages this frontend supports. */
export type EspeakVoice = "es" | "fr-fr" | "hi" | "it" | "pt-br";

export interface EspeakAddonFiles {
  executable: string;
  /** The directory that contains `espeak-ng-data`, passed as `--path`. */
  dataDir: string;
}

export interface EspeakRunInput {
  files: EspeakAddonFiles;
  /** An eSpeak NG voice name. */
  voice: string;
  /** `--ipa=3` marks the joined letters Kokoro's mapping needs; Piper takes plain `--ipa`. */
  ipa?: "--ipa" | "--ipa=3";
  /** One clause of text with no sentence punctuation. A trailing newline is required by eSpeak. */
  text: string;
  signal?: AbortSignal;
}

export type EspeakRunner = (input: EspeakRunInput) => Promise<string>;

const TIMEOUT_MS = 10_000;
const MAX_OUTPUT_BYTES = 64 * 1024;
const MAX_TEXT_CHARS = 8_000;
const MAX_CLAUSES = 256;

// The marks Kokoro's vocabulary keeps as pauses. eSpeak's CLI drops punctuation, so the text is
// split here and the marks are put back between clauses, as the reference phonemizer does.
const PUNCTUATION = /([;:,.!?¡¿—…"«»“”()।])/u;
const IS_PUNCTUATION = /^[;:,.!?¡¿—…"«»“”()।]$/u;
// Marks the model has no token for are turned into the nearest one it has.
const PUNCTUATION_TOKEN: Record<string, string> = {
  "।": ".",
  "¡": "",
  "¿": "",
  "«": "“",
  "»": "”",
};

// espeak joins the two halves of an affricate or diphthong with U+200D (ZWJ) or U+0361 (tie bar).
const TIE = /\u200d|\u0361/gu;
const E2M: readonly (readonly [string, string])[] = [
  ["a^ɪ", "I"],
  ["a^ʊ", "W"],
  ["d^z", "ʣ"],
  ["d^ʒ", "ʤ"],
  ["e^ɪ", "A"],
  ["o^ʊ", "O"],
  ["s^s", "S"],
  ["t^s", "ʦ"],
  ["t^ʃ", "ʧ"],
  ["ɔ^ɪ", "Y"],
  ["ə^ʊ", "Q"],
];

/** The default runner: start the add-on's program once for one clause. */
export const runEspeak: EspeakRunner = ({ files, voice, text, signal, ipa = "--ipa=3" }) =>
  new Promise((resolve, reject) => {
    const child = spawn(
      files.executable,
      ["--path=" + files.dataDir, "-q", ipa, "-v", voice, "--stdin"],
      { shell: false, windowsHide: true, stdio: ["pipe", "pipe", "ignore"], signal },
    );
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    const finish = (error: Error | null, value?: string): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) {
        child.kill();
        reject(error);
      } else {
        resolve(value ?? "");
      }
    };
    const timer = setTimeout(() => finish(new Error("ESPEAK_TIMEOUT")), TIMEOUT_MS);
    child.stdout.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_OUTPUT_BYTES) finish(new Error("ESPEAK_OUTPUT_TOO_LARGE"));
      else chunks.push(chunk);
    });
    child.on("error", () => finish(new Error("ESPEAK_UNAVAILABLE")));
    child.on("close", (code) =>
      finish(
        code === 0 ? null : new Error("ESPEAK_FAILED"),
        Buffer.concat(chunks).toString("utf8"),
      ),
    );
    child.stdin.on("error", () => undefined);
    // eSpeak drops the last letters of the final word without a trailing newline.
    child.stdin.end(text + "\n");
  });

/** Rewrites one clause of espeak IPA into the symbols Kokoro's vocabulary uses. */
export function espeakIpaToKokoro(ipa: string): string {
  let ps = ipa.replace(/\r/gu, "").replace(/\n/gu, " ").trim().replace(TIE, "^");
  for (const [from, to] of E2M) ps = ps.split(from).join(to);
  return ps.replace(/\^/gu, "").replace(/-/gu, "");
}

export type PronunciationFrontend = (text: string, signal?: AbortSignal) => Promise<string[]>;

export function createEspeakFrontend(options: {
  files: EspeakAddonFiles;
  voice: EspeakVoice;
  run?: EspeakRunner;
}): PronunciationFrontend {
  const run = options.run ?? runEspeak;
  return async (text, signal) => {
    if (text.length > MAX_TEXT_CHARS) throw new Error("ESPEAK_TEXT_TOO_LONG");
    const parts = text.split(PUNCTUATION).filter((part) => part.trim().length > 0);
    if (parts.length > MAX_CLAUSES) throw new Error("ESPEAK_TEXT_TOO_LONG");
    const words: string[] = [];
    for (const part of parts) {
      if (IS_PUNCTUATION.test(part)) {
        const mark = PUNCTUATION_TOKEN[part] ?? part;
        if (mark) words.push(mark);
        continue;
      }
      const ipa = await run({
        files: options.files,
        voice: options.voice,
        text: part.trim(),
        signal,
      });
      const clause = espeakIpaToKokoro(ipa);
      if (clause) words.push(clause);
    }
    // Words are joined by spaces; a closing mark hugs the word before it and an opening one the word after.
    return [
      ...words
        .join(" ")
        .replace(/ ([;:,.!?…”)])/gu, "$1")
        .replace(/([“(]) /gu, "$1"),
    ];
  };
}
