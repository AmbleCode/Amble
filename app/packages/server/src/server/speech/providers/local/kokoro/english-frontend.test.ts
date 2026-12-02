import { describe, expect, it, vi } from "vitest";
import { createEnglishFrontend } from "./english-frontend.js";

describe("pinned local English frontend", () => {
  it("pronounces words, numbers and unknown names deterministically without network", async () => {
    const network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network forbidden"));
    try {
      const phonemize = await createEnglishFrontend();
      for (const text of ["Hello world.", "There are 42 files.", "AmbleCode and Zorvath."]) {
        const phonemes = phonemize(text);
        expect(phonemes.length).toBeGreaterThan(0);
        expect(phonemes).toEqual(phonemize(text));
      }
      expect(network).not.toHaveBeenCalled();
    } finally {
      network.mockRestore();
    }
  });
});
