import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { KokoroTTS } from "./adapter.js";
import { createEnglishFrontend } from "./english-frontend.js";
import { readTokenVocabulary, type KokoroModelId } from "./model-inputs.js";

// A Bot reply after the app removes markdown markers (inline code keeps its text), and one with
// the markers left in. Both must be spoken, not refused for one symbol the model lacks.
const REPLY_TEXT =
  "Done. Fixed model-inputs.ts in app/packages/server; tests pass 42/42 at commit 2950655e87 " +
  "(see the docs). Use pnpm test:architecture -> ok & 100% ~ #3 @owner {x} [y] $5 é ü 日本 — " +
  "“quoted” 😀 built-in read-aloud.";
const REPLY_MARKDOWN =
  "## Result\n\n- Fixed `model-inputs.ts` in **app/packages/server**\n- Tests: `42/42` (commit `2950655e87`)\n\n```ts\nconst a = b - c;\n```";

function fixture(modelId: KokoroModelId): string {
  return readFileSync(new URL(`./test-fixtures/${modelId}-tokens.txt`, import.meta.url), "utf8");
}

function pinnedSha(modelId: KokoroModelId): string {
  const source = modelId === "kokoro-en-v0_19" ? "model-source.json" : "model-source.v1_0.json";
  const manifest = JSON.parse(
    readFileSync(new URL(`./assets/${source}`, import.meta.url), "utf8"),
  ) as unknown;
  const found = JSON.stringify(manifest).match(/"name":"tokens\.txt","sha256":"([0-9a-f]{64})"/);
  if (!found?.[1]) throw new Error("tokens.txt pin not found");
  return found[1];
}

describe.each(["kokoro-en-v0_19", "kokoro-multi-lang-v1_0"] as const)(
  "%s speaks real reply text",
  (modelId) => {
    let phonemize: (text: string) => readonly string[];
    beforeAll(async () => {
      phonemize = await createEnglishFrontend();
    }, 60_000);

    it("uses the pinned vocabulary of the downloaded model", () => {
      expect(createHash("sha256").update(fixture(modelId)).digest("hex")).toBe(pinnedSha(modelId));
    });

    // The app sends a reply in pieces and passes over a piece refused with exactly this code.
    it.each(["✅", "\u{1F389}", "日本語。"])(
      "refuses %s alone as having nothing to say",
      async (text) => {
        const tts = new KokoroTTS({ preset: modelId, modelDir: "/injected" }, async () => ({
          vocabulary: readTokenVocabulary(fixture(modelId)),
          voices: new Float32Array(0),
          phonemize,
          inference: { run: async () => Float32Array.of(0), release: () => undefined },
        }));
        await expect(tts.synthesizeSpeech(text)).rejects.toThrow("KOKORO_NO_SPEAKABLE_TEXT");
        tts.free();
      },
    );

    it.each([
      ["plain text", REPLY_TEXT],
      ["raw markdown", REPLY_MARKDOWN],
    ])("synthesizes %s with markdown, code, paths and symbols", async (_label, text) => {
      const vocabulary = readTokenVocabulary(fixture(modelId));
      const profile =
        modelId === "kokoro-en-v0_19" ? { speakers: 11, rows: 511 } : { speakers: 54, rows: 510 };
      const runs: number[] = [];
      const tts = new KokoroTTS({ preset: modelId, modelDir: "/injected" }, async () => ({
        vocabulary,
        voices: new Float32Array(profile.speakers * profile.rows * 256),
        phonemize,
        inference: {
          async run(inputs) {
            runs.push(inputs.tokens.length);
            return Float32Array.from([0.1, -0.1]);
          },
          release: () => undefined,
        },
      }));
      const result = await tts.synthesizeSpeech(text);
      const chunks: Buffer[] = [];
      for await (const chunk of result.stream) chunks.push(chunk as Buffer);
      expect(result.format).toBe("pcm;rate=24000");
      expect(Buffer.concat(chunks).length).toBeGreaterThan(0);
      expect(runs.length).toBeGreaterThan(0);
      tts.free();
    });
  },
);
