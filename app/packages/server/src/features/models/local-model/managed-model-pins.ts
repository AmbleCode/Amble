import type { PinnedOllamaModel } from "../../../integrations/local-models/index.js";

/** Raw 825-byte registry manifest was saved at artifacts/local-model-metadata-2026-09-22.manifest.json
 * and independently hashed to this full SHA-256. The registry did not send a
 * Docker-Content-Digest header and rejected a digest-addressed GET. Pull by tag,
 * then compare Ollama's reported local digest to this pin. */
export const MANAGED_OLLAMA_MODELS: readonly PinnedOllamaModel[] = [
  {
    id: "granite-4.2-3b-q4-k-m",
    name: "granite4.2:3b-q4_K_M",
    digest: "sha256:40577dc168a3a9ad34e9a1234e0c2570be86097fa75a236d4574ae985705d3c4",
    downloadBytes: 2_244_023_965,
    license: "Apache-2.0",
  },
];
