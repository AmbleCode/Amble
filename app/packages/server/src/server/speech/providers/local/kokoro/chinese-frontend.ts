/**
 * Text to Kokoro v1.1-zh symbols, without eSpeak, jieba or Sherpa's rule files.
 *
 * The release ships `lexicon-zh.txt`: one word or character per line followed by its symbols,
 * generated with misaki (Apache-2.0) and pypinyin (MIT), with tone sandhi applied inside each word.
 * Han text is matched longest word first. Latin text goes to the bundled English frontend, so it
 * is read in the chosen voice. Sandhi across word boundaries is not applied.
 */
export interface ChineseLexicon {
  entries: ReadonlyMap<string, readonly string[]>;
  longestWord: number;
}

export function readChineseLexicon(text: string): ChineseLexicon {
  const entries = new Map<string, readonly string[]>();
  let longestWord = 0;
  for (const line of text.split(/\r?\n/u)) {
    const [word, ...symbols] = line.split(" ");
    // Latin entries are the English frontend's job, and the first spelling of a word wins.
    if (!word || symbols.length === 0 || !/^\p{Script=Han}+$/u.test(word)) continue;
    if (entries.has(word)) continue;
    entries.set(word, symbols);
    longestWord = Math.max(longestWord, [...word].length);
  }
  if (entries.size === 0) throw new Error("KOKORO_LEXICON_INVALID");
  return { entries, longestWord };
}

const DIGITS = "零一二三四五六七八九";

function spellDigits(digits: string): string {
  return [...digits].map((digit) => DIGITS[Number(digit)]).join("");
}

// 1 to 9999, with a zero for each internal gap.
function underTenThousand(value: number): string {
  let text = "";
  let gap = false;
  for (const [size, unit] of [
    [1000, "千"],
    [100, "百"],
    [10, "十"],
    [1, ""],
  ] as const) {
    const digit = Math.floor(value / size) % 10;
    if (digit === 0) {
      gap = text !== "";
      continue;
    }
    if (gap) text += "零";
    gap = false;
    text += `${DIGITS[digit]}${unit}`;
  }
  return text;
}

function cardinal(value: number): string {
  if (value === 0) return "零";
  let text = "";
  let gap = false;
  for (const [size, unit] of [
    [1e12, "兆"],
    [1e8, "亿"],
    [1e4, "万"],
    [1, ""],
  ] as const) {
    const group = Math.floor(value / size) % 10000;
    if (group === 0) {
      gap = text !== "";
      continue;
    }
    if (text && (gap || group < 1000)) text += "零";
    gap = false;
    text += `${underTenThousand(group)}${unit}`;
  }
  return text.startsWith("一十") ? text.slice(1) : text;
}

function readNumber(digits: string, fraction: string | undefined): string {
  // Codes, phone numbers and very long runs are read digit by digit.
  const whole =
    (digits.length > 1 && digits.startsWith("0")) || digits.length > 15
      ? spellDigits(digits)
      : cardinal(Number(digits));
  return fraction === undefined ? whole : `${whole}点${spellDigits(fraction)}`;
}

export function spellChineseNumbers(text: string): string {
  return (
    text
      .replace(/\d{1,3}(?:,\d{3})+/gu, (grouped) => grouped.replaceAll(",", ""))
      // A year is read digit by digit.
      .replace(/(?<!\d)\d{4}(?=年)/gu, spellDigits)
      .replace(
        /(\d+)(?:\.(\d+))?([%％])?/gu,
        (_match, digits: string, fraction: string | undefined, percent: string | undefined) =>
          `${percent ? "百分之" : ""}${readNumber(digits, fraction)}`,
      )
  );
}

const PUNCTUATION: Readonly<Record<string, string>> = {
  "，": ",",
  "、": ",",
  "。": ".",
  "．": ".",
  "！": "!",
  "？": "?",
  "；": ";",
  "：": ":",
  "（": "(",
  "）": ")",
  "《": "“",
  "》": "”",
  "「": "“",
  "」": "”",
  "\n": " ",
};

// The model takes a few hundred symbols at once, and Chinese has no spaces to split a long run at.
const BREAK_AFTER_SYMBOLS = 200;

export function createChineseFrontend(
  lexicon: ChineseLexicon,
  english: (text: string) => readonly string[] | Promise<readonly string[]>,
): (text: string) => Promise<readonly string[]> {
  return async (text) => {
    const symbols: string[] = [];
    let sinceBreak = 0;
    const push = (added: readonly string[]) => {
      for (const symbol of added) {
        symbols.push(symbol);
        sinceBreak = /^[ .,!?;:]$/u.test(symbol) ? 0 : sinceBreak + 1;
      }
    };
    // Numbers inside an all-English reply are left for the English frontend to read.
    const source = /\p{Script=Han}/u.test(text) ? spellChineseNumbers(text) : text;
    for (const [run] of source.matchAll(
      /\p{Script=Han}+|[A-Za-z0-9][A-Za-z0-9 .,'’!?;:-]*|[\s\S]/gu,
    )) {
      if (/^[A-Za-z0-9]/u.test(run)) {
        push(await english(run.trim()));
        if (run.endsWith(" ")) push([" "]);
        continue;
      }
      if (!/^\p{Script=Han}/u.test(run)) {
        push([PUNCTUATION[run] ?? run]);
        continue;
      }
      const characters = [...run];
      for (let start = 0; start < characters.length; ) {
        let length = Math.min(lexicon.longestWord, characters.length - start);
        let match: readonly string[] | undefined;
        for (; length > 0; length--) {
          match = lexicon.entries.get(characters.slice(start, start + length).join(""));
          if (match) break;
        }
        // A character the lexicon lacks is skipped.
        start += Math.max(length, 1);
        if (!match) continue;
        push(match);
        if (sinceBreak >= BREAK_AFTER_SYMBOLS) push([" "]);
      }
    }
    return symbols;
  };
}
