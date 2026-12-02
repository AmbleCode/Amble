import { describe, expect, it, vi } from "vitest";

vi.mock("expo-speech", () => ({ maxSpeechInputLength: 40, speak: vi.fn(), stop: vi.fn() }));

import * as Speech from "expo-speech";
import { chunkSpeechText, createDeviceSpeechPort } from "./port.native";

describe("native reply speech port", () => {
  it("chunks long text on sentence or word boundaries without losing words", () => {
    const text = "One sentence here. Another sentence follows it. A third one ends the reply now.";
    const chunks = chunkSpeechText(text, 30);
    expect(chunks.every((c) => c.length <= 30)).toBe(true);
    expect(chunks.join(" ").replace(/\s+/g, " ")).toBe(text);
  });

  it("speaks chunks in order and reports done once, after the last", () => {
    const calls: Array<{ text: string; opts: { onDone: () => void } }> = [];
    vi.mocked(Speech.speak).mockImplementation(((text: string, opts: { onDone: () => void }) => {
      calls.push({ text, opts });
    }) as never);
    const onDone = vi.fn();
    createDeviceSpeechPort()!.speak("First part of it. Second part of it goes on and on.", onDone);
    expect(calls).toHaveLength(1);
    calls[0].opts.onDone();
    expect(calls).toHaveLength(2);
    expect(onDone).not.toHaveBeenCalled();
    calls[1].opts.onDone();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("stops the engine and reports done once on cancel", () => {
    vi.mocked(Speech.speak).mockImplementation((() => {}) as never);
    const onDone = vi.fn();
    const cancel = createDeviceSpeechPort()!.speak("hello there", onDone);
    cancel();
    cancel();
    expect(Speech.stop).toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("reports an engine error with its code, and nothing on stop", () => {
    const calls: Array<{ onError: () => void; onStopped: () => void }> = [];
    vi.mocked(Speech.speak).mockImplementation(((_text: string, opts: (typeof calls)[number]) => {
      calls.push(opts);
    }) as never);
    const failed = vi.fn();
    createDeviceSpeechPort()!.speak("hello there", failed);
    calls[0].onError();
    expect(failed).toHaveBeenCalledWith({
      kind: "playback",
      code: "READ_ALOUD_DEVICE_VOICE_FAILED",
    });
    const stopped = vi.fn();
    createDeviceSpeechPort()!.speak("hello again", stopped);
    calls[1].onStopped();
    expect(stopped).toHaveBeenCalledWith(undefined);
  });
});
