import { describe, expect, it } from "vitest";
import { choosePhonemizer } from "./index.js";

// kokoro-multi-lang-v1_0: speaker 3 is American English, speaker 28 is Spanish.
function phonemizer(modelId: string, speakerId: number) {
  const asked: string[] = [];
  const phonemize = choosePhonemizer({
    modelsDir: "models",
    modelId,
    speakerId,
    english: (text) => [...text],
    resolveAddon: async (dir) => {
      asked.push(dir);
      return { status: "absent" };
    },
  });
  return { phonemize, asked };
}

describe.each(["kokoro-multi-lang-v1_0", "kokoro-int8-multi-lang-v1_0"])(
  "choosePhonemizer for %s",
  (modelId) => {
    it("follows the speaker of the utterance, not the configured one", async () => {
      const english = phonemizer(modelId, 28);
      expect(await english.phonemize("hi", 3)).toEqual(["h", "i"]);
      expect(english.asked).toEqual([]);

      const spanish = phonemizer(modelId, 3);
      expect(await spanish.phonemize("hi", 28)).toEqual(["h", "i"]);
      expect(spanish.asked).toEqual(["models"]);
    });

    it("uses the configured speaker when the utterance names none, and checks again for the add-on", async () => {
      const { phonemize, asked } = phonemizer(modelId, 28);
      await phonemize("hi");
      await phonemize("hi");
      expect(asked).toEqual(["models", "models"]);
    });
  },
);
