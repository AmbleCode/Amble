// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { ensureSherpaOnnxModels, getSherpaOnnxModelDir } from "./sherpa/model-downloader.js";
import { lstat } from "node:fs/promises";
import {
  isParakeetCatalogId,
  LocalSttModelInvalidError,
  parakeetFiles,
  throwIfModelReadinessAborted,
  verifyParakeetModelAdmission,
} from "./sherpa/parakeet-model-admission.js";
import { verifyModelFiles } from "./sherpa/model-admission.js";
import { isCleanKokoroModelReady } from "./kokoro/index.js";
import { isKokoroModelId } from "./kokoro/model-inputs.js";
import { resolvePronunciationAddon } from "./kokoro/pronunciation-addon.js";
import { isPiperModelId } from "./piper/voices.js";
import { pronunciationAddonInstallable } from "../../../../features/voice/pronunciation-addon/releases.js";
import {
  DEFAULT_LOCAL_STT_MODEL,
  DEFAULT_LOCAL_TTS_MODEL,
  LocalSpeechModelIdSchema,
  LocalSttModelIdSchema,
  LocalTtsModelIdSchema,
  getSherpaOnnxModelSpec,
  listSherpaOnnxModels,
  type LocalSpeechModelId,
  type LocalSttModelId,
  type LocalTtsModelId,
} from "./sherpa/model-catalog.js";

export {
  DEFAULT_LOCAL_STT_MODEL,
  DEFAULT_LOCAL_TTS_MODEL,
  LocalSpeechModelIdSchema,
  LocalSttModelIdSchema,
  LocalTtsModelIdSchema,
  type LocalSpeechModelId,
  type LocalSttModelId,
  type LocalTtsModelId,
};

export type LocalSpeechModelSpec = ReturnType<typeof listSherpaOnnxModels>[number];

/** Piper voices cannot speak without the add-on, so they are offered only where it can be had. */
export function listLocalSpeechModels(
  addonInstallable: boolean = pronunciationAddonInstallable(),
): LocalSpeechModelSpec[] {
  return listSherpaOnnxModels().filter((model) => addonInstallable || !isPiperModelId(model.id));
}

export function getLocalSpeechModelDir(modelsDir: string, modelId: LocalSpeechModelId): string {
  return getSherpaOnnxModelDir(modelsDir, modelId);
}

export type LocalSpeechModelReadiness =
  | { status: "ready" | "missing" }
  | { status: "invalid"; error: string };

export async function getLocalSpeechModelReadiness(
  modelsDir: string,
  modelId: LocalSpeechModelId,
  signal?: AbortSignal,
): Promise<LocalSpeechModelReadiness> {
  throwIfModelReadinessAborted(signal);
  const modelDir = getLocalSpeechModelDir(modelsDir, modelId);
  if (isKokoroModelId(modelId)) {
    try {
      const ready = await isCleanKokoroModelReady(modelDir, modelId);
      throwIfModelReadinessAborted(signal);
      return { status: ready ? "ready" : "missing" };
    } catch (error) {
      throwIfModelReadinessAborted(signal, error);
      throw error;
    }
  }
  try {
    const directory = await lstat(modelDir);
    throwIfModelReadinessAborted(signal);
    if (!directory.isDirectory() || directory.isSymbolicLink())
      return {
        status: "invalid",
        error: new LocalSttModelInvalidError(modelId, "model directory is not ordinary").message,
      };
  } catch (error) {
    throwIfModelReadinessAborted(signal, error);
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { status: "missing" };
    return {
      status: "invalid",
      error: new LocalSttModelInvalidError(modelId, "model directory could not be read").message,
    };
  }
  try {
    if (isParakeetCatalogId(modelId)) {
      await verifyParakeetModelAdmission(parakeetFiles(modelDir), modelId, signal);
    } else {
      await verifyModelFiles({
        modelId,
        modelDir,
        requiredFiles: getSherpaOnnxModelSpec(modelId).requiredFiles,
        signal,
      });
    }
    // A Piper voice is usable only with the add-on; "missing" offers the download that installs it.
    const usable =
      !isPiperModelId(modelId) || (await resolvePronunciationAddon(modelsDir)).status === "ready";
    throwIfModelReadinessAborted(signal);
    return { status: usable ? "ready" : "missing" };
  } catch (error) {
    throwIfModelReadinessAborted(signal, error);
    return {
      status: "invalid",
      error:
        error instanceof LocalSttModelInvalidError
          ? error.message
          : new LocalSttModelInvalidError(modelId, "model admission failed").message,
    };
  }
}
export async function isLocalSpeechModelReady(
  modelsDir: string,
  modelId: LocalSpeechModelId,
  signal?: AbortSignal,
): Promise<boolean> {
  return (await getLocalSpeechModelReadiness(modelsDir, modelId, signal)).status === "ready";
}

export async function listMissingLocalSpeechModels(options: {
  modelsDir: string;
  modelIds: LocalSpeechModelId[];
}): Promise<LocalSpeechModelId[]> {
  const installed = await Promise.all(
    options.modelIds.map((modelId) => isLocalSpeechModelReady(options.modelsDir, modelId)),
  );
  return options.modelIds.filter((_modelId, index) => !installed[index]);
}

export async function ensureLocalSpeechModels(options: {
  modelsDir: string;
  modelIds: LocalSpeechModelId[];
  logger: import("pino").Logger;
  signal?: AbortSignal;
}): Promise<Record<LocalSpeechModelId, string>> {
  return ensureSherpaOnnxModels({
    modelsDir: options.modelsDir,
    modelIds: options.modelIds,
    logger: options.logger,
    signal: options.signal,
  });
}
