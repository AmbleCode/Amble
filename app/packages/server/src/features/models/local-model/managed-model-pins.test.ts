import { expect, test } from "vitest";
import { MANAGED_OLLAMA_MODELS } from "./managed-model-pins.js";

test("pins the reviewed Granite registry manifest and full blob size", () => {
  expect(MANAGED_OLLAMA_MODELS).toEqual([
    {
      id: "granite-4.2-3b-q4-k-m",
      name: "granite4.2:3b-q4_K_M",
      digest: "sha256:40577dc168a3a9ad34e9a1234e0c2570be86097fa75a236d4574ae985705d3c4",
      downloadBytes: 2_244_023_965,
      license: "Apache-2.0",
    },
  ]);
});
