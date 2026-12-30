import { Readable } from "node:stream";
import pino from "pino";
import { describe, expect, it, vi } from "vitest";
import { OpenAITTS } from "../../../server/speech/providers/openai/tts.js";
import { createReadAloudSynthesizer, type ReadAloudLocalTts } from "./synthesize.js";

const logger = pino({ level: "silent" });

function request(extra: Record<string, unknown> = {}) {
  return {
    type: "speech.synthesize.request" as const,
    requestId: "r1",
    text: "Hello there",
    ...extra,
  };
}

function localTts(bytes: Buffer): ReadAloudLocalTts & { calls: unknown[] } {
  const calls: unknown[] = [];
  return {
    calls,
    synthesizeSpeech: vi.fn(async (_text: string, voice?: unknown) => {
      calls.push(voice);
      return { stream: Readable.from([bytes]), format: "pcm;rate=24000" };
    }),
  };
}

describe("createReadAloudSynthesizer", () => {
  it("speaks locally with the requested speaker and wraps raw PCM as WAV", async () => {
    const tts = localTts(Buffer.from([1, 0, 2, 0]));
    const synthesize = createReadAloudSynthesizer({
      logger,
      resolveLocalTts: () => tts,
      resolveConfiguredTts: () => null,
    });
    const reply = await synthesize(request({ speakerId: 4, speed: 1.2 }));
    expect(tts.calls).toEqual([{ speakerId: 4, speed: 1.2 }]);
    expect(reply.payload.error).toBeNull();
    expect(reply.payload.mimeType).toBe("audio/wav");
    const wav = Buffer.from(reply.payload.audioBase64 ?? "", "base64");
    expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
    expect(wav.length).toBe(44 + 4);
  });

  it("refuses empty text, oversized text, unknown engines and a missing engine", async () => {
    const synthesize = createReadAloudSynthesizer({
      logger,
      resolveLocalTts: () => null,
      resolveConfiguredTts: () => null,
    });
    expect((await synthesize(request({ text: "   " }))).payload.error).toMatch(/no text/i);
    expect((await synthesize(request({ text: "a".repeat(4001) }))).payload.error).toMatch(
      /too long/i,
    );
    expect((await synthesize(request({ engine: "elevenlabs" }))).payload.error).toMatch(
      /not supported/i,
    );
    expect((await synthesize(request())).payload.error).toMatch(/not set up/i);
    expect((await synthesize(request({ engine: "openai" }))).payload.error).toMatch(/not set up/i);
  });

  it("speaks a saved OpenAI voice locally when no compatible server is set up", async () => {
    const tts = localTts(Buffer.from([1, 0]));
    const synthesize = createReadAloudSynthesizer({
      logger,
      resolveLocalTts: () => tts,
      resolveConfiguredTts: () => null,
    });
    const reply = await synthesize(request({ engine: "openai", voice: "nova" }));
    expect(reply.payload.error).toBeNull();
    expect(tts.calls).toEqual([{}]);
  });

  it("rejects an OpenAI voice name with unsafe characters before using the key", async () => {
    const configured = new OpenAITTS({ apiKey: "sk-test" }, logger);
    const synthesize = createReadAloudSynthesizer({
      logger,
      resolveLocalTts: () => null,
      resolveConfiguredTts: () => configured,
    });
    const reply = await synthesize(request({ engine: "openai", voice: "nova/../x" }));
    expect(reply.payload.error).toMatch(/not valid/i);
  });
});
