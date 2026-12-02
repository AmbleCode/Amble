import { describe, expect, it } from "vitest";
import { encodeHostVoice, parseHostVoice } from "./host-voice";

describe("host voice ids", () => {
  it("round-trips a Kokoro speaker and an OpenAI voice", () => {
    expect(parseHostVoice(encodeHostVoice({ engine: "local", speakerId: 3 }))).toEqual({
      engine: "local",
      speakerId: 3,
    });
    expect(parseHostVoice(encodeHostVoice({ engine: "openai", voice: "nova" }))).toEqual({
      engine: "openai",
      voice: "nova",
    });
  });
  it("leaves device voice ids, empty and malformed values alone", () => {
    expect(parseHostVoice("urn:moz-tts:sapi:Microsoft David")).toBeNull();
    expect(parseHostVoice(undefined)).toBeNull();
    expect(parseHostVoice("host-kokoro:abc")).toBeNull();
    expect(parseHostVoice("host-openai:a b")).toBeNull();
  });
});
