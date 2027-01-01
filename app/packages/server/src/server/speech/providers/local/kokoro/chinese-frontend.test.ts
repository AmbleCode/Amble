import { describe, expect, it } from "vitest";
import {
  createChineseFrontend,
  readChineseLexicon,
  spellChineseNumbers,
} from "./chinese-frontend.js";

const LEXICON = readChineseLexicon(
  ["a x", "一 i 1", "你 n i 3", "好 h ao 3", "你好 n i 2 h ao 3", "中 zh 1", ""].join("\n"),
);
const english = (text: string) => [`<${text}>`];

describe("Mandarin frontend", () => {
  it("matches the longest word first and maps Chinese punctuation", async () => {
    const speak = createChineseFrontend(LEXICON, english);
    await expect(speak("你好，中。")).resolves.toEqual("n i 2 h ao 3 , zh 1 .".split(" "));
  });

  it("reads Latin text with the English frontend and skips unknown characters", async () => {
    const speak = createChineseFrontend(LEXICON, english);
    await expect(speak("好龘 Amble 好")).resolves.toEqual([
      "h",
      "ao",
      "3",
      " ",
      "<Amble>",
      " ",
      "h",
      "ao",
      "3",
    ]);
    await expect(speak("Take 5 now.")).resolves.toEqual(["<Take 5 now.>"]);
  });

  it("breaks a long run so that it can be split for the model", async () => {
    const speak = createChineseFrontend(LEXICON, english);
    expect(await speak("好".repeat(100))).toContain(" ");
  });

  it.each([
    ["0", "零"],
    ["15", "十五"],
    ["105", "一百零五"],
    ["1,200", "一千二百"],
    ["100000", "十万"],
    ["100000005", "一亿零五"],
    ["3.14", "三点一四"],
    ["15%", "百分之十五"],
    ["2026年", "二零二六年"],
    ["007", "零零七"],
  ])("spells %s", (digits, spoken) => {
    expect(spellChineseNumbers(digits)).toBe(spoken);
  });
});
