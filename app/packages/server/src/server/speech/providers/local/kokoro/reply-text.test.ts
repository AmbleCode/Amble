import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { KokoroTTS } from "./adapter.js";
import { createEnglishFrontend } from "./english-frontend.js";
import { readKokoroSource } from "./model-assets.js";
import { kokoroModelProfile, readTokenVocabulary, type KokoroModelId } from "./model-inputs.js";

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

describe.each([
  ["kokoro-en-v0_19", "kokoro-en-v0_19"],
  ["kokoro-int8-en-v0_19", "kokoro-en-v0_19"],
  ["kokoro-multi-lang-v1_0", "kokoro-multi-lang-v1_0"],
  ["kokoro-int8-multi-lang-v1_0", "kokoro-multi-lang-v1_0"],
] as const)("%s speaks real reply text", (modelId, fixtureId) => {
  let phonemize: (text: string) => readonly string[];
  beforeAll(async () => {
    phonemize = await createEnglishFrontend();
  }, 60_000);

  it("uses the pinned vocabulary of the downloaded model", async () => {
    const source = await readKokoroSource(modelId);
    expect(createHash("sha256").update(fixture(fixtureId)).digest("hex")).toBe(
      source.files.find((file) => file.name === "tokens.txt")?.sha256,
    );
  });

  // The app sends a reply in pieces and passes over a piece refused with exactly this code.
  it.each(["✅", "\u{1F389}", "日本語。"])(
    "refuses %s alone as having nothing to say",
    async (text) => {
      const tts = new KokoroTTS({ preset: modelId, modelDir: "/injected" }, async () => ({
        vocabulary: readTokenVocabulary(fixture(fixtureId)),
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
    const vocabulary = readTokenVocabulary(fixture(fixtureId));
    const profile = kokoroModelProfile(modelId);
    const runs: number[] = [];
    const tts = new KokoroTTS({ preset: modelId, modelDir: "/injected" }, async () => ({
      vocabulary,
      voices: new Float32Array(profile.speakers * profile.styleRows * 256),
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
});
