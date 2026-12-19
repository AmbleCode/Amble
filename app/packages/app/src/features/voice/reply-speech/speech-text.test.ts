import { describe, expect, it } from "vitest";
import { replyToSpokenSummary, replyToSpeechText } from "./speech-text";

describe("reply speech text", () => {
  it("speaks markdown as plain text without code, links or markers", () => {
    expect(
      replyToSpeechText("## Result\n**Done** with `npm test` and [the plan](https://example.com)."),
    ).toBe("Result Done with npm test and the plan.");
  });

  it("keeps short replies whole for automatic playback", () => {
    const short = "The build passed and the preview is ready.";
    expect(replyToSpokenSummary(short)).toBe(short);
  });

  it("speaks a concise opening summary for a long answer and points to the full chat reply", () => {
    const long = [
      "The release is ready for review. All six installers were signed and their checksums match.",
      "The Linux archive and macOS updates are attached to the workflow run.",
      "The full test notes include every platform, every architecture and the manual verification steps that still need an owner decision.",
      "The release notes also cover the migration from the previous build, the new setup checks, the rollback plan, the support announcement and every check that an owner still needs to approve before the public download page changes.",
      "No store upload has happened, and the separate npm job needs attention before distribution is complete.",
    ].join(" ");
    const spoken = replyToSpokenSummary(long);
    expect(spoken).toContain("The release is ready for review.");
    expect(spoken).toContain("The full answer is in the chat.");
    expect(spoken.length).toBeLessThan(replyToSpeechText(long).length);
    expect(spoken).not.toContain("separate npm job");
  });

  it("clips one enormous sentence instead of reading it all", () => {
    const spoken = replyToSpokenSummary("word ".repeat(400));
    expect(spoken).toContain("The full answer is in the chat.");
    expect(spoken.length).toBeLessThan(330);
  });
});
