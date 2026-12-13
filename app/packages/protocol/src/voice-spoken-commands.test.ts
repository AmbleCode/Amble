// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";
import {
  asksToEndCall,
  builtInEndPhrases,
  builtInStopPhrases,
  canonicalizeSpokenPhrase,
  canonicalizedPhraseList,
  isEndCallMarker,
  matchesSpokenCommand,
  spokenCommandFor,
  spokenPhraseMatches,
} from "./voice-spoken-commands.js";

describe("spoken phrase matching", () => {
  test("case, punctuation and whitespace normalise to a match", () => {
    const phrases = ["goodbye"];
    expect(spokenPhraseMatches("Goodbye.", phrases)).toBe(true);
    expect(spokenPhraseMatches(" GOODBYE ", phrases)).toBe(true);
    expect(spokenPhraseMatches("goodbye!!!", phrases)).toBe(true);
  });

  test("configured phrases are normalised before matching", () => {
    const phrases = ["  Goodbye!  ", "BYE"];
    expect(spokenPhraseMatches("goodbye.", phrases)).toBe(true);
    expect(spokenPhraseMatches("bye", phrases)).toBe(true);
  });

  test("apostrophe variants match across utterance and phrase", () => {
    expect(spokenPhraseMatches("that's all", ["that's all"])).toBe(true);
    expect(spokenPhraseMatches("that\u2019s all", ["that's all"])).toBe(true);
    expect(spokenPhraseMatches("that's all.", ["that\u2019s all"])).toBe(true);
    expect(spokenPhraseMatches("That\u2019s All!", ["  that's all  "])).toBe(true);
    expect(spokenPhraseMatches("that's all folks", ["that's all"])).toBe(false);
  });

  test("a substring never matches", () => {
    expect(spokenPhraseMatches("goodbye", ["goodbye"])).toBe(true);
    expect(spokenPhraseMatches("I said goodbye to them", ["goodbye"])).toBe(false);
    expect(spokenPhraseMatches("can you stop talking about that", ["stop", "stop talking"])).toBe(
      false,
    );
  });

  test("an empty canonical utterance never matches and an empty list disables matching", () => {
    expect(spokenPhraseMatches("...", ["!!!"])).toBe(false);
    expect(spokenPhraseMatches("   ", ["stop"])).toBe(false);
    expect(spokenPhraseMatches("stop", [])).toBe(false);
  });

  test("Chinese commands match whole utterances and never embedded ones", () => {
    const end = builtInEndPhrases("zh-CN");
    expect(spokenPhraseMatches("再见", end)).toBe(true);
    expect(spokenPhraseMatches("再见。", end)).toBe(true);
    expect(spokenPhraseMatches(" 拜拜。 ", end)).toBe(true);
    expect(spokenPhraseMatches("我跟他说再见了", end)).toBe(false);

    const stop = builtInStopPhrases("zh-CN");
    expect(spokenPhraseMatches("停止", stop)).toBe(true);
    expect(spokenPhraseMatches("不要停止这个任务", stop)).toBe(false);
  });

  test("canonicalising keeps internal punctuation and folds typographic apostrophes", () => {
    expect(canonicalizeSpokenPhrase("  That\u2019s All!  ")).toBe("that's all");
    expect(canonicalizeSpokenPhrase("... ")).toBe("");
  });
});

describe("spoken commands as a live model transcribes them", () => {
  // The built-ins a call could carry: the original's default list mixed English and Chinese,
  // so a goodbye in either is recognised whatever the app language.
  const end = [...builtInEndPhrases("en"), ...builtInEndPhrases("zh-CN")];

  test("a goodbye with inner spaces, case or punctuation still ends the call", () => {
    for (const utterance of [
      "Goodbye.",
      " Good bye.",
      "Good-bye!",
      "Okay, goodbye.",
      "Alright, bye bye!",
      "Bye, thanks!",
      "Thank you, goodbye.",
      "Bye for now.",
      "That\u2019s all, thanks.",
      "好的，再见。",
    ]) {
      expect(matchesSpokenCommand(utterance, end), utterance).toBe(true);
    }
  });

  test("a phrase inside ordinary speech does not", () => {
    for (const utterance of [
      "goodbye to the old server",
      "say goodbye to Sam",
      "Thanks.",
      "Okay.",
      "bye the way, one more thing",
      "",
    ]) {
      expect(matchesSpokenCommand(utterance, end), utterance).toBe(false);
    }
  });

  test("up to three end phrases may follow each other", () => {
    for (const utterance of ["Bye Goodbye", "Bye. Goodbye.", "Okay, bye, goodbye, thanks!"]) {
      expect(matchesSpokenCommand(utterance, end), utterance).toBe(true);
    }
    expect(matchesSpokenCommand("bye bye bye bye", end)).toBe(false);
  });

  test("hanging up ends a live call but a sentence about it does not", () => {
    const phrases = ["goodbye"];
    for (const utterance of [
      "End the call.",
      "Hang up please.",
      "Okay, you can hang up.",
      "Cool. Okay, goodbye.",
    ]) {
      expect(asksToEndCall(utterance, phrases), utterance).toBe(true);
    }
    for (const utterance of [
      "Hang up the laundry reminder",
      "End the call with Alex at five",
      "Tell Sam goodbye",
    ]) {
      expect(asksToEndCall(utterance, phrases), utterance).toBe(false);
    }
  });

  test("an emptied end list turns ending by voice off, hang-up requests included", () => {
    expect(asksToEndCall("End the call.", [])).toBe(false);
  });

  test("a model's end-call marker is recognised only at the start", () => {
    expect(isEndCallMarker("End call:")).toBe(true);
    expect(isEndCallMarker("  end-call: goodbye")).toBe(true);
    expect(isEndCallMarker("End the call: the user said goodbye")).toBe(true);
    expect(isEndCallMarker("Hang up: the posters in the garage")).toBe(false);
    expect(isEndCallMarker("Send: end call reminders")).toBe(false);
  });

  test("courtesies around a configured phrase still match", () => {
    expect(matchesSpokenCommand("Okay, bye.", ["okay bye"])).toBe(true);
    expect(matchesSpokenCommand("Bye.", ["okay bye"])).toBe(true);
    expect(matchesSpokenCommand("Okay.", ["okay bye"])).toBe(false);
  });
});

describe("which command an utterance carries out", () => {
  test("end wins over stop when a list holds the same phrase twice", () => {
    const command = spokenCommandFor({
      utterance: "stop",
      stopPhrases: ["stop"],
      endPhrases: ["stop"],
    });
    expect(command).toBe("end");
  });

  test("a stop phrase stops and ordinary speech does neither", () => {
    expect(
      spokenCommandFor({ utterance: "Halt.", stopPhrases: [" halt "], endPhrases: ["goodbye"] }),
    ).toBe("stop");
    expect(
      spokenCommandFor({
        utterance: "What is on my plate today?",
        stopPhrases: ["stop"],
        endPhrases: ["goodbye"],
      }),
    ).toBe(null);
  });
});

describe("phrase lists", () => {
  test("saving trims, drops blanks and de-duplicates by canonical form", () => {
    expect(canonicalizedPhraseList(["  Stop ", "", "STOP", "be quiet", "   ", "stop!"])).toEqual([
      "Stop",
      "be quiet",
    ]);
  });

  test("every shipped language has its own Stop and End list", () => {
    for (const language of ["ar", "en", "es", "fr", "ja", "ko", "pt-BR", "ru", "uk", "zh-CN"]) {
      const stop = builtInStopPhrases(language);
      const end = builtInEndPhrases(language);
      expect(stop.length, language).toBeGreaterThan(0);
      expect(end.length, language).toBeGreaterThan(0);
      const stopKeys = new Set(stop.map(canonicalizeSpokenPhrase));
      expect(end.some((phrase) => stopKeys.has(canonicalizeSpokenPhrase(phrase)))).toBe(false);
    }
  });

  test("an unknown language follows English", () => {
    expect(builtInStopPhrases("xx")).toEqual(builtInStopPhrases("en"));
  });
});
