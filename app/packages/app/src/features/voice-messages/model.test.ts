import { describe, expect, it } from "vitest";
import {
  audioExtensionForMime,
  durationLabel,
  parseVoiceMessage,
  voiceFileName,
  voicePromptText,
} from "./model";

describe("voice messages", () => {
  it("formats lengths and names the recording as a voice message", () => {
    expect(durationLabel(4)).toBe("0:04");
    expect(durationLabel(723)).toBe("12:03");
    expect(durationLabel(3723)).toBe("1:02:03");
    expect(voiceFileName("m4a", new Date(2026, 11, 17, 9, 5, 7))).toBe(
      "voice-message-20261217-090507.m4a",
    );
  });

  it("writes the prompt with or without a transcript", () => {
    expect(voicePromptText(4, "")).toBe(
      "[Voice message, 0:04. No transcript: listen to the attached audio file if you can.]",
    );
    expect(voicePromptText(4, "book the table")).toBe(
      "[Voice message, 0:04. Transcript:]\nbook the table",
    );
  });

  it("reads a sent voice message back for its bubble", () => {
    expect(parseVoiceMessage(voicePromptText(4, "see you at eight"))).toEqual({
      duration: "0:04",
      transcript: "see you at eight",
    });
    expect(parseVoiceMessage(voicePromptText(4, ""))).toEqual({
      duration: "0:04",
      transcript: "",
    });
    expect(parseVoiceMessage("ordinary message")).toBeNull();
  });

  it("chooses an extension from the recording mime", () => {
    expect(audioExtensionForMime("audio/webm;codecs=opus")).toBe("webm");
    expect(audioExtensionForMime("audio/mp4")).toBe("m4a");
    expect(audioExtensionForMime("audio/ogg;codecs=opus")).toBe("ogg");
  });
});
