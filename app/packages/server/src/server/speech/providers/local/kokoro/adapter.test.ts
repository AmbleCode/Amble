import { describe, expect, it } from "vitest";
import { KokoroTTS, type KokoroResources } from "./adapter.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((ok, deny) => {
    resolve = ok;
    reject = deny;
  });
  return { promise, resolve, reject };
}

function fixture() {
  const runs: Array<{ done: ReturnType<typeof deferred<Float32Array>>; tokens: BigInt64Array }> =
    [];
  let releases = 0;
  const resources: KokoroResources = {
    vocabulary: new Map([
      [" ", 1],
      ["a", 2],
      ["b", 3],
    ]),
    voices: new Float32Array(11 * 511 * 256),
    phonemize: (text) => [...text],
    inference: {
      run: (input) => {
        const done = deferred<Float32Array>();
        runs.push({ done, tokens: input.tokens });
        return done.promise;
      },
      release: () => {
        releases++;
      },
    },
  };
  const tts = new KokoroTTS(
    { preset: "kokoro-en-v0_19", modelDir: "/injected" },
    async () => resources,
  );
  return { tts, resources, runs, releases: () => releases };
}

async function tick() {
  await new Promise<void>((resolve) => setImmediate(resolve));
}
async function collect(stream: AsyncIterable<Buffer>): Promise<Buffer> {
  const buffers: Buffer[] = [];
  for await (const buffer of stream) buffers.push(buffer);
  return Buffer.concat(buffers);
}

describe("local Kokoro lifecycle", () => {
  it("serializes overlapping requests and owns PCM before native samples change", async () => {
    const { tts, runs } = fixture();
    const first = tts.synthesizeSpeech("a");
    const second = tts.synthesizeSpeech("b");
    await tick();
    expect(runs.length).toBe(1);
    const native = Float32Array.of(0, 0.5, -0.5);
    runs[0].done.resolve(native);
    const audio = await first;
    native.fill(1);
    expect(audio.format).toBe("pcm;rate=24000");
    const pcm = await collect(audio.stream);
    expect(pcm.length).toBe(6);
    expect(pcm.readInt16LE(0)).toBe(0);
    await tick();
    expect(runs.length).toBe(2);
    expect([...runs[1].tokens]).toEqual([0n, 3n, 0n]);
    runs[1].done.resolve(Float32Array.of(0));
    (await second).stream.destroy();
    tts.free();
  });
  it("continues the queue after inference failure", async () => {
    const { tts, runs } = fixture();
    const first = tts.synthesizeSpeech("a");
    const denied = expect(first).rejects.toThrow("fixture inference failure");
    const second = tts.synthesizeSpeech("b");
    await tick();
    runs[0].done.reject(new Error("fixture inference failure"));
    await denied;
    await tick();
    runs[1].done.resolve(Float32Array.of(0));
    (await second).stream.destroy();
    tts.free();
  });
  it("waits for active inference, rejects queued work, and releases once", async () => {
    const { tts, runs, releases } = fixture();
    const first = tts.synthesizeSpeech("a");
    const second = tts.synthesizeSpeech("b");
    const denied = expect(second).rejects.toThrow("TTS provider closed");
    await tick();
    tts.free();
    tts.free();
    expect(releases()).toBe(0);
    runs[0].done.resolve(Float32Array.of(0));
    (await first).stream.destroy();
    await denied;
    await tick();
    expect(releases()).toBe(1);
    expect(runs.length).toBe(1);
  });
  it("releases a late initialization after shutdown and retries failed initialization", async () => {
    const { resources, releases } = fixture();
    const initialization = deferred<KokoroResources>();
    const tts = new KokoroTTS(
      { preset: "kokoro-en-v0_19", modelDir: "/injected" },
      () => initialization.promise,
    );
    const denied = expect(tts.synthesizeSpeech("a")).rejects.toThrow("TTS provider closed");
    await tick();
    tts.free();
    initialization.resolve(resources);
    await denied;
    expect(releases()).toBe(1);
    let attempts = 0;
    const retry = new KokoroTTS({ preset: "kokoro-en-v0_19", modelDir: "/injected" }, async () => {
      attempts++;
      if (attempts === 1) throw new Error("fixture initialization failure");
      return {
        ...resources,
        inference: { run: async () => Float32Array.of(0), release: () => undefined },
      };
    });
    await expect(retry.synthesizeSpeech("a")).rejects.toThrow("fixture initialization failure");
    (await retry.synthesizeSpeech("a")).stream.destroy();
    expect(attempts).toBe(2);
    retry.free();
  });
  it("finishes every chunk of an active long utterance before releasing", async () => {
    const { tts, runs, releases } = fixture();
    const result = tts.synthesizeSpeech("a ".repeat(300));
    await tick();
    tts.free();
    runs[0].done.resolve(Float32Array.of(0));
    await tick();
    expect(runs.length).toBe(2);
    expect(releases()).toBe(0);
    runs[1].done.resolve(Float32Array.of(0));
    (await result).stream.destroy();
    await tick();
    expect(releases()).toBe(1);
  });
  it("rejects empty text and invalid audio without a provider fallback", async () => {
    const { tts, runs } = fixture();
    await expect(tts.synthesizeSpeech(" ")).rejects.toThrow("Cannot synthesize empty text");
    const denied = expect(tts.synthesizeSpeech("a")).rejects.toThrow("KOKORO_AUDIO_INVALID");
    await tick();
    runs[0].done.resolve(Float32Array.of(NaN));
    await denied;
    tts.free();
  });
  it("uses a per-call speaker and rejects one outside the model's table", async () => {
    const { tts, runs } = fixture();
    await expect(tts.synthesizeSpeech("a", { speakerId: 99 })).rejects.toThrow();
    const result = tts.synthesizeSpeech("a", { speakerId: 4, speed: 1.25 });
    await tick();
    runs[0].done.resolve(Float32Array.of(0));
    (await result).stream.destroy();
    tts.free();
  });
});

describe("speakers a model does not offer", () => {
  it("speaks with the default voice instead of an excluded one", async () => {
    const styles = new Float32Array(103 * 510 * 256);
    // The first style value of each speaker's rows names the speaker.
    for (let speaker = 0; speaker < 103; speaker++)
      styles.fill(speaker, speaker * 510 * 256, (speaker + 1) * 510 * 256);
    const spoken: number[] = [];
    const tts = new KokoroTTS(
      { preset: "kokoro-int8-multi-lang-v1_1", modelDir: "/injected", speakerId: 0 },
      async () => ({
        vocabulary: new Map([
          [" ", 1],
          ["a", 2],
        ]),
        voices: styles,
        phonemize: (text) => [...text],
        inference: {
          run: async (input) => {
            spoken.push(input.style[0]);
            return Float32Array.of(0);
          },
          release: () => undefined,
        },
      }),
    );
    await tts.synthesizeSpeech("a");
    await tts.synthesizeSpeech("a", { speakerId: 2 });
    await tts.synthesizeSpeech("a", { speakerId: 60 });
    expect(spoken).toEqual([3, 3, 60]);
    await expect(tts.synthesizeSpeech("a", { speakerId: 103 })).rejects.toThrow(
      "KOKORO_SPEAKER_INVALID",
    );
    tts.free();
  });
});
