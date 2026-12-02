import { describe, expect, it } from "vitest";
import { liveCallVoiceFor, liveCallVoiceNotice } from "./live-call-voice";

describe("live call voice", () => {
  it("maps computer voices and leaves the default alone", () => {
    expect(liveCallVoiceFor(undefined)).toEqual({ deviceOnly: false });
    expect(liveCallVoiceFor("")).toEqual({ deviceOnly: false });
    expect(liveCallVoiceFor("host-kokoro:12")).toEqual({
      voice: { engine: "local", speakerId: 12 },
      deviceOnly: false,
    });
    expect(liveCallVoiceFor("host-openai:nova")).toEqual({
      voice: { engine: "openai", voice: "nova" },
      deviceOnly: false,
    });
  });

  it("treats any other saved voice as device-only, including malformed host ids", () => {
    expect(liveCallVoiceFor("com.apple.voice.Samantha").deviceOnly).toBe(true);
    expect(liveCallVoiceFor("host-kokoro:-1").deviceOnly).toBe(true);
    expect(liveCallVoiceFor("host-openai:bad voice").voice).toBeUndefined();
  });

  it("only says the default voice is used when the computer did not confirm the bot's", () => {
    const choice = liveCallVoiceFor("host-kokoro:3");
    expect(liveCallVoiceNotice(choice, "applied")).toBeNull();
    expect(liveCallVoiceNotice(choice, "none")).toBeNull();
    expect(liveCallVoiceNotice(choice, "default")).toBe("hostDefault");
    expect(liveCallVoiceNotice(liveCallVoiceFor("x"), "none")).toBe("deviceOnly");
    expect(liveCallVoiceNotice(liveCallVoiceFor(undefined), "default")).toBeNull();
  });
});
