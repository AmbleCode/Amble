import { expect, test } from "vitest";
import { isLocalDictationModelReady } from "./speech-runtime.js";

test("ready dictation does not depend on a missing speech-output model", () => {
  expect(
    isLocalDictationModelReady({
      model: "parakeet-tdt-0.6b-v2-int8",
      missingModelIds: ["kokoro-en-v0_19"],
    }),
  ).toBe(true);
});

test("a missing selected recognition model still denies dictation", () => {
  expect(
    isLocalDictationModelReady({
      model: "parakeet-tdt-0.6b-v2-int8",
      missingModelIds: ["parakeet-tdt-0.6b-v2-int8", "kokoro-en-v0_19"],
    }),
  ).toBe(false);
});
