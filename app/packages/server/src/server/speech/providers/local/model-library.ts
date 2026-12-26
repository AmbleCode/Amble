// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { lstat, rm } from "node:fs/promises";
import path from "node:path";
import type { Logger } from "pino";

import {
  ensureSherpaOnnxModel,
  type SherpaOnnxModelInstallProgress,
} from "./sherpa/model-downloader.js";
import {
  getLocalSpeechModelDir,
  getLocalSpeechModelReadiness,
  listMissingLocalSpeechModels,
  listLocalSpeechModels,
  type LocalSpeechModelId,
  type LocalSpeechModelSpec,
} from "./models.js";

export type LocalSpeechModelInstallState =
  | { status: "installed" }
  | { status: "not_installed" }
  | { status: "downloading"; receivedBytes: number; totalBytes: number }
  | { status: "extracting" }
  // replaceable: installed files failed verification and a verified copy can take their place.
  | { status: "failed"; error: string; replaceable?: boolean };

export interface LocalSpeechModelEntry {
  spec: LocalSpeechModelSpec;
  state: LocalSpeechModelInstallState;
}

type InFlightState = Extract<
  LocalSpeechModelInstallState,
  { status: "downloading" | "extracting" }
>;

interface InFlightDownload {
  promise: Promise<void>;
  state: InFlightState;
}

export class LocalSpeechModelBusyError extends Error {
  constructor(public readonly modelId: LocalSpeechModelId) {
    super(`${modelId} is downloading. Wait for the download to finish before deleting it.`);
    this.name = "LocalSpeechModelBusyError";
  }
}

// Owns the models directory for settings: install state through the existing admission-aware
// readiness check, explicit single-model downloads (never started implicitly) and guarded
// deletion. Concurrent downloads of one model share a single transfer.
export class LocalSpeechModelLibrary {
  private readonly inFlight = new Map<LocalSpeechModelId, InFlightDownload>();
  private readonly failures = new Map<LocalSpeechModelId, string>();
  private readonly abortController = new AbortController();
  private readonly logger: Logger;

  constructor(
    private readonly modelsDir: string,
    logger: Logger,
  ) {
    this.logger = logger.child({ module: "speech", component: "local-model-library" });
  }

  getModelsDir(): string {
    return this.modelsDir;
  }

  listMissing(modelIds: LocalSpeechModelId[]): Promise<LocalSpeechModelId[]> {
    return listMissingLocalSpeechModels({ modelsDir: this.modelsDir, modelIds });
  }

  async list(): Promise<LocalSpeechModelEntry[]> {
    return Promise.all(
      listLocalSpeechModels().map(async (spec) => ({ spec, state: await this.getState(spec.id) })),
    );
  }

  download(
    modelId: LocalSpeechModelId,
    options: { replaceRetained?: boolean } = {},
  ): Promise<void> {
    const existing = this.inFlight.get(modelId);
    if (existing) {
      return existing.promise;
    }
    this.failures.delete(modelId);
    const entry: InFlightDownload = {
      state: { status: "downloading", receivedBytes: 0, totalBytes: 0 },
      promise: Promise.resolve(),
    };
    const progress = (update: SherpaOnnxModelInstallProgress): void => {
      entry.state =
        update.phase === "downloading"
          ? {
              status: "downloading",
              receivedBytes: update.receivedBytes,
              totalBytes: update.totalBytes,
            }
          : { status: "extracting" };
    };
    entry.promise = ensureSherpaOnnxModel({
      modelsDir: this.modelsDir,
      modelId,
      logger: this.logger,
      signal: this.abortController.signal,
      onProgress: progress,
      replaceRetained: options.replaceRetained,
    })
      .catch((error: unknown) => {
        this.failures.set(modelId, error instanceof Error ? error.message : String(error));
        throw error;
      })
      .finally(() => {
        this.inFlight.delete(modelId);
      })
      .then(() => undefined);
    this.inFlight.set(modelId, entry);
    return entry.promise;
  }

  async delete(modelId: LocalSpeechModelId): Promise<void> {
    if (this.inFlight.has(modelId)) throw new LocalSpeechModelBusyError(modelId);
    this.failures.delete(modelId);
    const modelDir = getLocalSpeechModelDir(this.modelsDir, modelId);
    // The id selects a catalog directory under the models root; refuse anything else.
    const relative = path.relative(path.resolve(this.modelsDir), path.resolve(modelDir));
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new Error("Refusing to delete outside the models directory");
    }
    try {
      const entry = await lstat(modelDir);
      if (entry.isSymbolicLink()) {
        await rm(modelDir, { force: true });
      } else {
        await rm(modelDir, { recursive: true, force: true });
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    this.logger.info({ modelId }, "Deleted local speech model");
  }

  async stop(): Promise<void> {
    this.abortController.abort();
    await Promise.allSettled(Array.from(this.inFlight.values(), (entry) => entry.promise));
  }

  private async getState(modelId: LocalSpeechModelId): Promise<LocalSpeechModelInstallState> {
    const inFlight = this.inFlight.get(modelId);
    if (inFlight) return inFlight.state;
    const readiness = await getLocalSpeechModelReadiness(this.modelsDir, modelId);
    if (readiness.status === "ready") return { status: "installed" };
    const failure = this.failures.get(modelId);
    if (readiness.status === "invalid")
      // A failed replacement says why; otherwise report what is wrong with the installed files.
      return { status: "failed", error: failure ?? readiness.error, replaceable: true };
    return failure ? { status: "failed", error: failure } : { status: "not_installed" };
  }
}
