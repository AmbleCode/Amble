// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { lstat, mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type pino from "pino";

import { getSherpaOnnxModelSpec, type SherpaOnnxModelId } from "./model-catalog.js";
import { spawnProcess } from "../../../../../utils/spawn.js";
import {
  isParakeetCatalogId,
  LocalSttModelInvalidError,
  parakeetFiles,
  verifyParakeetModelAdmission,
  verifyParakeetV2ArchiveIdentity,
} from "./parakeet-model-admission.js";
import { verifyModelFiles } from "./model-admission.js";
import { ensureCleanKokoroModel } from "../kokoro/index.js";
import { isKokoroModelId } from "../kokoro/model-inputs.js";

// Reported while a model installs, so Settings can show real progress instead of a spinner.
export type SherpaOnnxModelInstallProgress =
  | { phase: "downloading"; receivedBytes: number; totalBytes: number }
  | { phase: "extracting" };

export interface EnsureSherpaOnnxModelOptions {
  modelsDir: string;
  modelId: SherpaOnnxModelId;
  logger: pino.Logger;
  signal?: AbortSignal;
  onProgress?: (progress: SherpaOnnxModelInstallProgress) => void;
}

export function getSherpaOnnxModelDir(modelsDir: string, modelId: SherpaOnnxModelId): string {
  const spec = getSherpaOnnxModelSpec(modelId);
  return path.join(modelsDir, spec.extractedDir);
}

interface DownloadToFileOptions {
  url: string;
  outputPath: string;
  expectedBytes: number;
  /** Lowercase hex SHA-256 of the archive. Checked before the download is published. */
  expectedSha256?: string;
  signal?: AbortSignal;
  onProgress?: (receivedBytes: number, totalBytes: number) => void;
}

async function downloadToFile(options: DownloadToFileOptions): Promise<void> {
  const { url, outputPath } = options;
  const res = await fetch(url, { signal: options.signal });
  if (!res.ok) {
    throw new Error(`Failed to download ${url}: ${res.status} ${res.statusText}`);
  }
  if (!res.body) {
    throw new Error(`Failed to download ${url}: missing response body`);
  }

  const tmpPath = `${outputPath}.tmp-${Date.now()}`;
  await mkdir(path.dirname(outputPath), { recursive: true });

  // The fetch ReadableStream type is slightly different from what Readable.fromWeb expects
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const nodeStream = Readable.fromWeb(res.body as any);
  const contentLength = Number(res.headers.get("content-length"));
  const totalBytes = contentLength > 0 ? contentLength : options.expectedBytes;
  let receivedBytes = 0;
  // Count inside the pipeline: a separate "data" listener would switch the source to
  // flowing mode before the file write is attached and can drop the first chunks.
  const digest = createHash("sha256");
  const progress = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      receivedBytes += chunk.length;
      digest.update(chunk);
      options.onProgress?.(receivedBytes, totalBytes);
      callback(null, chunk);
    },
  });

  try {
    await pipeline(nodeStream, progress, createWriteStream(tmpPath), { signal: options.signal });
    // A mismatch means the bytes are not the archive this catalog pinned. Nothing is published.
    if (options.expectedSha256 && digest.digest("hex") !== options.expectedSha256)
      throw new Error(`SPEECH_MODEL_CHECKSUM_MISMATCH: ${url}`);
    await rename(tmpPath, outputPath);
  } catch (error) {
    await rm(tmpPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

/** An archive left from an earlier attempt is checked again; one that differs is discarded. */
async function verifyCachedArchive(archivePath: string, sha256: string, url: string) {
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(archivePath)) digest.update(chunk);
  if (digest.digest("hex") === sha256) return;
  await rm(archivePath, { force: true });
  throw new Error(`SPEECH_MODEL_CHECKSUM_MISMATCH: ${url}`);
}

async function extractTarArchive(
  archivePath: string,
  destDir: string,
  signal?: AbortSignal,
): Promise<void> {
  await mkdir(destDir, { recursive: true });

  await new Promise<void>((resolve, reject) => {
    const child = spawnProcess("tar", ["xf", archivePath, "-C", destDir], {
      stdio: "inherit",
      shell: false,
      signal,
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`tar exited with code ${code}`));
    });
  });
}

interface SherpaOnnxModelPaths {
  modelDir: string;
  archivePath: string;
  extractionDir: string;
}

function getSherpaOnnxModelPaths(
  modelsDir: string,
  modelId: SherpaOnnxModelId,
): SherpaOnnxModelPaths {
  const spec = getSherpaOnnxModelSpec(modelId);
  const downloadsDir = path.join(modelsDir, ".downloads");
  return {
    modelDir: path.join(modelsDir, spec.extractedDir),
    archivePath: path.join(downloadsDir, path.basename(new URL(spec.archiveUrl).pathname)),
    extractionDir: path.join(downloadsDir, `${spec.extractedDir}.extracting`),
  };
}

async function isNonEmptyFile(filePath: string): Promise<boolean> {
  try {
    const s = await stat(filePath);
    return s.isFile() && s.size > 0;
  } catch {
    return false;
  }
}

// Parakeet keeps its header/identity admission; every other family only proves its
// declared files are ordinary and non-empty.
async function verifyAdmittedModel(params: {
  modelId: SherpaOnnxModelId;
  modelDir: string;
  requiredFiles: readonly string[];
  signal?: AbortSignal;
}): Promise<void> {
  if (isParakeetCatalogId(params.modelId)) {
    await verifyParakeetModelAdmission(
      parakeetFiles(params.modelDir),
      params.modelId,
      params.signal,
    );
    return;
  }
  await verifyModelFiles(params);
}

export async function ensureSherpaOnnxModel(
  options: EnsureSherpaOnnxModelOptions,
): Promise<string> {
  if (isKokoroModelId(options.modelId)) {
    return ensureCleanKokoroModel({
      modelsDir: options.modelsDir,
      modelId: options.modelId,
      signal: options.signal,
    });
  }
  const logger = options.logger.child({
    module: "speech",
    provider: "local",
    component: "model-downloader",
    modelId: options.modelId,
  });

  const spec = getSherpaOnnxModelSpec(options.modelId);
  const { modelDir, archivePath, extractionDir } = getSherpaOnnxModelPaths(
    options.modelsDir,
    options.modelId,
  );
  let retainedModel = false;
  try {
    const directory = await lstat(modelDir);
    if (!directory.isDirectory() || directory.isSymbolicLink())
      throw new LocalSttModelInvalidError(options.modelId, "model directory is not ordinary");
    retainedModel = true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT")
      throw error instanceof LocalSttModelInvalidError
        ? error
        : new LocalSttModelInvalidError(options.modelId, "retained artifact could not be read");
  }
  if (retainedModel) {
    try {
      await verifyAdmittedModel({
        modelId: options.modelId,
        modelDir,
        requiredFiles: spec.requiredFiles,
        signal: options.signal,
      });
    } catch (error) {
      logger.warn(
        { err: error, modelDir },
        "Retained local model admission denied; data preserved",
      );
      throw error;
    }
    return modelDir;
  }

  logger.info({ modelsDir: options.modelsDir }, "Starting model download");

  try {
    let retainedArchive = false;
    try {
      await lstat(archivePath);
      retainedArchive = true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT")
        throw error instanceof LocalSttModelInvalidError
          ? error
          : new LocalSttModelInvalidError(options.modelId, "retained artifact could not be read");
    }
    if (options.modelId === "parakeet-tdt-0.6b-v2-int8" && retainedArchive)
      await verifyParakeetV2ArchiveIdentity(archivePath, options.signal);
    else if (spec.sha256 && (await isNonEmptyFile(archivePath)))
      await verifyCachedArchive(archivePath, spec.sha256, spec.archiveUrl);
    if (!(await isNonEmptyFile(archivePath))) {
      await downloadToFile({
        url: spec.archiveUrl,
        outputPath: archivePath,
        expectedBytes: spec.downloadSizeBytes,
        ...(spec.sha256 ? { expectedSha256: spec.sha256 } : {}),
        signal: options.signal,
        onProgress: (receivedBytes, totalBytes) =>
          options.onProgress?.({ phase: "downloading", receivedBytes, totalBytes }),
      });
    }

    logger.info(
      {
        modelId: options.modelId,
        archivePath,
        modelDir,
      },
      "Extracting model archive",
    );
    options.onProgress?.({ phase: "extracting" });
    if (options.modelId === "parakeet-tdt-0.6b-v2-int8" && !retainedArchive)
      await verifyParakeetV2ArchiveIdentity(archivePath, options.signal);
    await rm(extractionDir, { recursive: true, force: true });
    try {
      await extractTarArchive(archivePath, extractionDir, options.signal);
      const extractedModelDir = path.join(extractionDir, spec.extractedDir);
      await verifyAdmittedModel({
        modelId: options.modelId,
        modelDir: extractedModelDir,
        requiredFiles: spec.requiredFiles,
        signal: options.signal,
      });
      // Publish only the fully admitted model. Retained invalid directories are
      // refused above; do not delete user-retained artifacts to make this succeed.
      await rename(extractedModelDir, modelDir);
      if (options.modelId !== "parakeet-tdt-0.6b-v2-int8") await rm(archivePath, { force: true });
    } finally {
      await rm(extractionDir, { recursive: true, force: true });
    }

    logger.info({ modelDir }, "Model download completed");
    return modelDir;
  } catch (error) {
    logger.error({ err: error }, "Model download failed");
    throw error;
  }
}

export async function ensureSherpaOnnxModels(options: {
  modelsDir: string;
  modelIds: SherpaOnnxModelId[];
  logger: pino.Logger;
  signal?: AbortSignal;
}): Promise<Record<SherpaOnnxModelId, string>> {
  const uniq = Array.from(new Set(options.modelIds));
  const entries: Array<[SherpaOnnxModelId, string]> = await Promise.all(
    uniq.map(async (id) => {
      const modelPath = await ensureSherpaOnnxModel({
        modelsDir: options.modelsDir,
        modelId: id,
        logger: options.logger,
        signal: options.signal,
      });
      return [id, modelPath] as [SherpaOnnxModelId, string];
    }),
  );
  // oxlint-disable-next-line typescript-eslint/no-unsafe-type-assertion
  return Object.fromEntries(entries) as Record<SherpaOnnxModelId, string>;
}
