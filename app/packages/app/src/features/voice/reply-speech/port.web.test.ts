import { afterEach, describe, expect, it, vi } from "vitest";
import { createDeviceSpeechPort } from "./port.web";

class Utterance extends EventTarget {
  voice: unknown = null;
  constructor(readonly text: string) {
    super();
  }
}

function speakAndFail(error: string) {
  const spoken: Utterance[] = [];
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
  vi.stubGlobal("window", {
    speechSynthesis: {
      getVoices: () => [],
      speak: (utterance: Utterance) => spoken.push(utterance),
      cancel: () => undefined,
    },
  });
  const onDone = vi.fn();
  createDeviceSpeechPort()!.speak("hello", onDone);
  spoken[0].dispatchEvent(Object.assign(new Event("error"), { error }));
  return onDone;
}

describe("web device reply speech", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reports an engine error with its code", () => {
    expect(speakAndFail("synthesis-failed")).toHaveBeenCalledWith({
      kind: "playback",
      code: "READ_ALOUD_DEVICE_VOICE_FAILED",
    });
  });

  it("reports nothing when speech was canceled", () => {
    expect(speakAndFail("canceled")).toHaveBeenCalledWith(undefined);
  });
});
