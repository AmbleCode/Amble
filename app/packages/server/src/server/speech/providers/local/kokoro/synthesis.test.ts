// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Sherpa TTS lifecycle tests now exercise Kokoro.
import { describe, expect, it } from "vitest";
import { KokoroTTS, type KokoroConfig } from "./adapter.js";

function createTts(numThreads?: number, beforeGenerate?: () => Promise<void>) {
  let resourceConfig: KokoroConfig | undefined;
  const requests: unknown[] = [];
  const released: boolean[] = [];
  const tts = new KokoroTTS(
    { preset: "kokoro-en-v0_19", modelDir: "/injected", numThreads },
    async (config) => {
      resourceConfig = config;
      return {
        vocabulary: new Map([["a", 1]]),
        voices: new Float32Array(11 * 511 * 256),
        phonemize: (text) => {
          requests.push(text);
          return ["a"];
        },
        inference: {
          async run() {
            await beforeGenerate?.();
            return Float32Array.from([0, 0.5, -0.5, 0.25]);
          },
          release() {
            released.push(true);
          },
        },
      };
    },
  );
  return { tts, requests, resourceConfig: () => resourceConfig, released };
}

async function yieldNativeQueue(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
}

function holdNativeSynthesis() {
  const pending: Array<() => void> = [];
  function wait() {
    return new Promise<void>((resolve) => pending.push(resolve));
  }
  return { pending, wait };
}

describe("replacement local speech synthesis", () => {
  it("requests Electron-compatible copied samples and returns PCM audio", async () => {
    const { tts, requests } = createTts();
    const result = await tts.synthesizeSpeech("hello");
    expect(requests).toEqual(["hello"]);
    expect(result.format).toBe("pcm;rate=24000");
    const chunks: Buffer[] = [];
    for await (const chunk of result.stream) chunks.push(chunk);
    expect(Buffer.concat(chunks).length).toBe(8);
    tts.free();
  });

  it("keeps the event loop available and serializes native synthesis", async () => {
    const { pending, wait } = holdNativeSynthesis();
    const { tts, requests } = createTts(undefined, wait);
    const first = tts.synthesizeSpeech("first");
    const second = tts.synthesizeSpeech("second");
    try {
      await yieldNativeQueue();
      expect(requests).toEqual(["first"]);
      expect(pending).toHaveLength(1);
      pending.shift()!();
      const audio = await first;
      audio.stream.destroy();
      await yieldNativeQueue();
      expect(requests).toHaveLength(2);
      expect(pending).toHaveLength(1);
      pending.shift()!();
      (await second).stream.destroy();
      expect(requests).toEqual(["first", "second"]);
    } finally {
      for (const release of pending) release();
      await Promise.allSettled([first, second]);
      tts.free();
    }
  });

  it("continues queued synthesis after a native failure", async () => {
    let attempts = 0;
    const { tts, requests } = createTts(undefined, async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("generation failed");
    });
    const first = tts.synthesizeSpeech("first");
    const second = tts.synthesizeSpeech("second");
    await expect(first).rejects.toThrow("generation failed");
    (await second).stream.destroy();
    expect(requests).toEqual(["first", "second"]);
    tts.free();
  });

  it("waits for active native synthesis before freeing and drops queued synthesis", async () => {
    const { pending, wait } = holdNativeSynthesis();
    const { tts, requests, released } = createTts(undefined, wait);
    const first = tts.synthesizeSpeech("first");
    const second = tts.synthesizeSpeech("second");
    const rejected = expect(second).rejects.toThrow("TTS provider closed");
    await yieldNativeQueue();
    tts.free();
    expect(released).toEqual([]);
    pending.shift()!();
    (await first).stream.destroy();
    await rejected;
    await yieldNativeQueue();
    expect(requests).toHaveLength(1);
    expect(released).toEqual([true]);
    await expect(tts.synthesizeSpeech("third")).rejects.toThrow("TTS provider closed");
  });

  it.each([undefined, 4])(
    "retains the requested thread count at the resource boundary (%s)",
    async (threads) => {
      const { tts, resourceConfig } = createTts(threads);
      (await tts.synthesizeSpeech("hello")).stream.destroy();
      expect(resourceConfig()?.numThreads).toBe(threads);
      tts.free();
    },
  );
});
