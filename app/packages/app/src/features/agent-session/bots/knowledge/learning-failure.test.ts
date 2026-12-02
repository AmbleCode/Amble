import { describe, expect, it } from "vitest";
import { learningFailureCode, learningLoadFailureMessage } from "./learning-failure";

const t = (key: string) => key;

describe("learning load failure", () => {
  it("keeps the host's stable code instead of collapsing it to unavailable", () => {
    expect(learningFailureCode(new Error("SONG_KNOWLEDGE_DENIED"))).toBe("SONG_KNOWLEDGE_DENIED");
    expect(learningFailureCode(new Error("SONG_LEARNING_DENIED"))).toBe("SONG_LEARNING_DENIED");
  });

  it("falls back to unavailable for unknown, non-code and non-error failures", () => {
    for (const error of [new Error("socket hang up"), new Error("song_x"), "SONG_X", null]) {
      expect(learningFailureCode(error)).toBe("SONG_LEARNING_UNAVAILABLE");
    }
  });

  it("explains owner and setup requirements for either denial code", () => {
    for (const code of ["SONG_KNOWLEDGE_DENIED", "SONG_LEARNING_DENIED"]) {
      const message = learningLoadFailureMessage(new Error(code), t);
      expect(message).toContain("full owner access to this computer");
      expect(message).toContain(`(${code})`);
    }
  });

  it("reports other codes without implying an owner problem", () => {
    expect(learningLoadFailureMessage(new Error("SONG_LEARNING_INVALID"), t)).toBe(
      "Could not load learning setup. (SONG_LEARNING_INVALID)",
    );
    expect(learningLoadFailureMessage(new Error("timeout"), t)).toBe(
      "Could not load learning setup. (SONG_LEARNING_UNAVAILABLE)",
    );
  });
});
