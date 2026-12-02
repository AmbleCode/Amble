import { describe, expect, it, vi } from "vitest";
import { createHostSpeechPort } from "./host-port";

const reply = (audioBase64: string | null) => ({ audioBase64, mimeType: "audio/wav", error: null });

describe("createHostSpeechPort", () => {
  it("synthesizes on the host with the chosen speaker, plays it, then reports done", async () => {
    const synthesizeSpeech = vi.fn().mockResolvedValue(reply("QUJD"));
    const play = vi.fn().mockResolvedValue(undefined);
    const port = createHostSpeechPort(
      () => ({ synthesizeSpeech }),
      () => ({ engine: "local", speakerId: 7 }),
      play,
    );
    await new Promise((done) => port.speak("Hello", done));
    expect(synthesizeSpeech).toHaveBeenCalledWith({ text: "Hello", speakerId: 7 });
    expect(play).toHaveBeenCalledWith("QUJD", "audio/wav", expect.any(AbortSignal));
  });

  it("asks for the named OpenAI voice when the bot uses one", async () => {
    const synthesizeSpeech = vi.fn().mockResolvedValue(reply("QUJD"));
    const port = createHostSpeechPort(
      () => ({ synthesizeSpeech }),
      () => ({ engine: "openai", voice: "nova" }),
      vi.fn().mockResolvedValue(undefined),
    );
    await new Promise((done) => port.speak("Hello", done));
    expect(synthesizeSpeech).toHaveBeenCalledWith({
      text: "Hello",
      engine: "openai",
      voice: "nova",
    });
  });

  it("reports the host's failure code instead of ending as if it had played", async () => {
    const failing = createHostSpeechPort(
      () => ({
        synthesizeSpeech: vi.fn().mockResolvedValue({
          audioBase64: null,
          mimeType: null,
          error: "KOKORO_NO_SPEAKABLE_TEXT",
        }),
      }),
      () => null,
    );
    const failure = await new Promise((done) => failing.speak("Hi", done));
    expect(failure).toEqual({ kind: "host", code: "KOKORO_NO_SPEAKABLE_TEXT" });
  });

  it("reports an old host, a lost request and a missing computer", async () => {
    const outdated = createHostSpeechPort(
      () => ({
        synthesizeSpeech: vi.fn().mockRejectedValue(new Error("speech_synthesize_unavailable")),
      }),
      () => null,
    );
    expect(await new Promise((done) => outdated.speak("Hi", done))).toEqual({
      kind: "outdated",
      code: "READ_ALOUD_HOST_OUTDATED",
    });
    const lost = createHostSpeechPort(
      () => ({ synthesizeSpeech: vi.fn().mockRejectedValue(new Error("socket closed")) }),
      () => null,
    );
    expect(await new Promise((done) => lost.speak("Hi", done))).toEqual({
      kind: "host",
      code: "READ_ALOUD_HOST_FAILED",
    });
    const absent = createHostSpeechPort(
      () => null,
      () => null,
    );
    expect(await new Promise((done) => absent.speak("Hi", done))).toEqual({
      kind: "offline",
      code: "READ_ALOUD_HOST_OFFLINE",
    });
  });

  it("reports audio this device cannot play", async () => {
    const port = createHostSpeechPort(
      () => ({ synthesizeSpeech: vi.fn().mockResolvedValue(reply("QUJD")) }),
      () => null,
      vi.fn().mockRejectedValue(new Error("NotSupportedError")),
    );
    expect(await new Promise((done) => port.speak("Hi", done))).toEqual({
      kind: "playback",
      code: "READ_ALOUD_PLAYBACK_FAILED",
    });
  });

  it("speaks a long reply sentence by sentence, two segments ahead, in order", async () => {
    const sentences = Array.from({ length: 5 }, (_, i) => `Sentence number ${i} is here.`);
    const requests: Array<{
      text: string;
      answer: PromiseWithResolvers<ReturnType<typeof reply>>;
    }> = [];
    const synthesizeSpeech = vi.fn(({ text }: { text: string }) => {
      const answer = Promise.withResolvers<ReturnType<typeof reply>>();
      requests.push({ text, answer });
      return answer.promise;
    });
    const played: string[] = [];
    const play = vi.fn(async (base64: string) => {
      played.push(atob(base64));
    });
    const port = createHostSpeechPort(
      () => ({ synthesizeSpeech }),
      () => null,
      play,
    );
    const finished = new Promise((done) => port.speak(sentences.join(" "), done));
    // The first segment plus two ahead are requested before anything plays.
    expect(synthesizeSpeech).toHaveBeenCalledTimes(3);
    for (let i = 0; i < sentences.length; i++) {
      await vi.waitFor(() => expect(requests.length).toBeGreaterThan(i));
      requests[i].answer.resolve(reply(btoa(requests[i].text)));
    }
    expect(await finished).toBeUndefined();
    expect(played).toEqual(sentences);
  });

  it("stops at the first failed segment and does not play the rest", async () => {
    const synthesizeSpeech = vi.fn(async ({ text }: { text: string }) =>
      text.startsWith("Bad")
        ? { audioBase64: null, mimeType: null, error: "ESPEAK_TIMEOUT" }
        : reply("QUJD"),
    );
    const play = vi.fn().mockResolvedValue(undefined);
    const port = createHostSpeechPort(
      () => ({ synthesizeSpeech }),
      () => null,
      play,
    );
    const failure = await new Promise((done) => port.speak("Good one. Bad two. Good three.", done));
    expect(failure).toEqual({ kind: "addon", code: "ESPEAK_TIMEOUT" });
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("passes over a segment with nothing to say and plays the rest", async () => {
    const synthesizeSpeech = vi.fn(async ({ text }: { text: string }) =>
      /[a-z]/i.test(text)
        ? reply(btoa(text))
        : { audioBase64: null, mimeType: null, error: "KOKORO_NO_SPEAKABLE_TEXT" },
    );
    const played: string[] = [];
    const port = createHostSpeechPort(
      () => ({ synthesizeSpeech }),
      () => null,
      async (base64) => {
        played.push(atob(base64));
      },
    );
    // Emoji on their own, in the middle and at the end, as many replies have.
    const failure = await new Promise((done) =>
      port.speak("All done. ✅! Pushed nothing. 🎉", done),
    );
    expect(failure).toBeUndefined();
    expect(played).toEqual(["All done.", "Pushed nothing."]);
    expect(synthesizeSpeech).toHaveBeenCalledTimes(4);
  });

  it("does not play audio that arrives after cancel", async () => {
    let resolveReply!: (value: ReturnType<typeof reply>) => void;
    const synthesizeSpeech = vi.fn(
      () => new Promise<ReturnType<typeof reply>>((resolve) => (resolveReply = resolve)),
    );
    const play = vi.fn();
    const port = createHostSpeechPort(
      () => ({ synthesizeSpeech }),
      () => null,
      play,
    );
    const onDone = vi.fn();
    const cancel = port.speak("Hi", onDone);
    cancel();
    resolveReply(reply("QUJD"));
    await Promise.resolve();
    await Promise.resolve();
    expect(play).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith(undefined);
  });
});
