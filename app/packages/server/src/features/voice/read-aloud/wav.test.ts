import { describe, expect, it } from "vitest";
import { pcm16MonoToWav } from "./wav.js";

describe("pcm16MonoToWav", () => {
  it("prefixes samples with a valid 44-byte mono PCM16 header", () => {
    const samples = Buffer.from([1, 0, 2, 0, 3, 0]);
    const wav = pcm16MonoToWav(samples, 24000);
    expect(wav.length).toBe(44 + samples.length);
    expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
    expect(wav.toString("ascii", 8, 12)).toBe("WAVE");
    expect(wav.readUInt32LE(4)).toBe(36 + samples.length);
    expect(wav.readUInt16LE(22)).toBe(1);
    expect(wav.readUInt32LE(24)).toBe(24000);
    expect(wav.readUInt32LE(28)).toBe(48000);
    expect(wav.readUInt32LE(40)).toBe(samples.length);
    expect(wav.subarray(44).equals(samples)).toBe(true);
  });
});
