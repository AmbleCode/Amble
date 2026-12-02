import { lstat } from "node:fs/promises";
import path from "node:path";

import {
  LocalSttModelInvalidError,
  throwIfModelReadinessAborted,
} from "./parakeet-model-admission.js";

/**
 * Verify the ordinary files a non-Parakeet engine needs. Parakeet keeps its own
 * header/identity admission; this only proves each declared file is a regular,
 * non-empty file, so a partial or linked extraction is never published.
 */
export async function verifyModelFiles(params: {
  modelId: string;
  modelDir: string;
  requiredFiles: readonly string[];
  signal?: AbortSignal;
}): Promise<void> {
  const { modelId, modelDir, requiredFiles, signal } = params;
  for (const name of requiredFiles) {
    throwIfModelReadinessAborted(signal);
    const target = path.join(modelDir, name);
    let stats;
    try {
      stats = await lstat(target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        throw new LocalSttModelInvalidError(modelId, `missing model file ${name}`);
      }
      throw new LocalSttModelInvalidError(modelId, "model file could not be read");
    }
    throwIfModelReadinessAborted(signal);
    if (stats.isSymbolicLink() || !stats.isFile() || stats.size <= 0) {
      throw new LocalSttModelInvalidError(modelId, `model file ${name} is not ordinary`);
    }
  }
}
