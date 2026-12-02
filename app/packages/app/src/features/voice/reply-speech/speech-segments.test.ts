import { describe, expect, it } from "vitest";
import { MAX_SPEECH_SEGMENT_CHARS, splitSpeechSegments } from "./speech-segments";
import { replyToSpeechText } from "./speech-text";

describe("splitSpeechSegments", () => {
  it("splits sentences and keeps every word, in order", () => {
    expect(splitSpeechSegments("  One.  Two?\nThree! ")).toEqual(["One.", "Two?", "Three!"]);
    expect(splitSpeechSegments("   ")).toEqual([]);
  });

  it("keeps each segment within the limit on clauses, then words, then characters", () => {
    const clause = "a clause with several words in it";
    const long = Array.from({ length: 20 }, () => clause).join(", ");
    const unbroken = "x".repeat(MAX_SPEECH_SEGMENT_CHARS * 2 + 5);
    const segments = splitSpeechSegments(`${long}. ${unbroken}`);
    expect(segments.every((s) => s.length <= MAX_SPEECH_SEGMENT_CHARS)).toBe(true);
    expect(segments.join(" ").replace(/\s+/g, "")).toBe(`${long}. ${unbroken}`.replace(/\s+/g, ""));
  });

  it("turns a long markdown reply into pieces the host accepts", () => {
    const reply = replyToSpeechText(
      Array.from(
        { length: 60 },
        (_, i) =>
          `- Fixed \`model-inputs.ts\` in **app/packages/server**; tests 42/42 (commit ${i}).`,
      ).join("\n"),
    );
    expect(reply.length).toBeGreaterThan(4000);
    const segments = splitSpeechSegments(reply);
    expect(segments.length).toBeGreaterThan(1);
    expect(segments.every((s) => s.length <= MAX_SPEECH_SEGMENT_CHARS)).toBe(true);
  });
});
