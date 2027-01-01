// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { lstat, mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type pino from "pino";

import {
  getSherpaOnnxModelSpec,
  type PinnedModelFile,
  type SherpaOnnxModelId,
  type SherpaOnnxModelSpec,
} from "./model-catalog.js";
import { spawnProcess } from "../../../../../utils/spawn.js";
import {
  isParakeetCatalogId,
  LocalSttModelInvalidError,
  parakeetFiles,
  verifyParakeetModelAdmission,
} from "./parakeet-model-admission.js";
import { verifyModelFiles } from "./model-admission.js";
import { ensureCleanKokoroModel } from "../kokoro/index.js";
import { isKokoroModelId } from "../kokoro/model-inputs.js";
import { resolvePronunciationAddon } from "../kokoro/pronunciation-addon.js";
import { isPiperModelId } from "../piper/voices.js";
import type { installPronunciationAddon } from "../../../../../features/voice/pronunciation-addon/index.js";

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
  /**
   * The user asked to replace installed files that failed verification. A verified copy takes
   * their place and they are kept in a folder beside it. Working files are never replaced.
   */
  replaceRetained?: boolean;
  /** Replaced in tests; downloads the add-on a Piper voice needs. */
  installAddon?: typeof installPronunciationAddon;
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

async function sha256OfFile(filePath: string): Promise<string> {
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) digest.update(chunk);
  return digest.digest("hex");
}

/** An archive left from an earlier attempt is checked again; one that differs is discarded. */
async function verifyCachedArchive(archivePath: string, sha256: string, url: string) {
  if ((await sha256OfFile(archivePath)) === sha256) return;
  await rm(archivePath, { force: true });
  throw new Error(`SPEECH_MODEL_CHECKSUM_MISMATCH: ${url}`);
}

/** A file staged by an earlier attempt is reused only when it still matches its pin. */
async function isStagedFile(filePath: string, pin: PinnedModelFile): Promise<boolean> {
  try {
    const entry = await lstat(filePath);
    if (!entry.isFile() || entry.size !== pin.sizeBytes) return false;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
  return (await sha256OfFile(filePath)) === pin.sha256;
}

async function downloadPinnedFiles(params: {
  source: NonNullable<SherpaOnnxModelSpec["pinnedFiles"]>;
  stagingDir: string;
  signal?: AbortSignal;
  onProgress?: EnsureSherpaOnnxModelOptions["onProgress"];
}): Promise<void> {
  const { source, stagingDir, signal, onProgress } = params;
  const totalBytes = source.files.reduce((total, pin) => total + pin.sizeBytes, 0);
  let completedBytes = 0;
  await mkdir(stagingDir, { recursive: true });
  for (const pin of source.files) {
    signal?.throwIfAborted();
    const outputPath = path.join(stagingDir, pin.name);
    if (!(await isStagedFile(outputPath, pin)))
      await downloadToFile({
        url: `${source.baseUrl}/${pin.name}`,
        outputPath,
        expectedBytes: pin.sizeBytes,
        expectedSha256: pin.sha256,
        signal,
        onProgress: (receivedBytes) =>
          onProgress?.({
            phase: "downloading",
            receivedBytes: completedBytes + receivedBytes,
            totalBytes,
          }),
      });
    completedBytes += pin.sizeBytes;
  }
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

/**
 * Moves an admitted staging directory into place. Files already there failed admission and the
 * user asked for a replacement, so they are renamed beside it rather than deleted.
 */
async function publishModel(params: {
  stagedDir: string;
  modelDir: string;
  replaceRetained: boolean;
  logger: pino.Logger;
}): Promise<void> {
  const { stagedDir, modelDir, replaceRetained, logger } = params;
  if (!replaceRetained) {
    await rename(stagedDir, modelDir);
    return;
  }
  const keptDir = `${modelDir}.kept-${Date.now()}`;
  await rename(modelDir, keptDir);
  try {
    await rename(stagedDir, modelDir);
  } catch (error) {
    await rename(keptDir, modelDir);
    throw error;
  }
  logger.info({ keptDir }, "Replaced local model; the previous files were kept");
}

interface InstallParams {
  spec: SherpaOnnxModelSpec;
  modelsDir: string;
  options: EnsureSherpaOnnxModelOptions;
  replaceRetained: boolean;
  logger: pino.Logger;
}

async function installPinnedFiles(
  params: InstallParams & { source: NonNullable<SherpaOnnxModelSpec["pinnedFiles"]> },
): Promise<void> {
  const { spec, modelsDir, options, source, replaceRetained, logger } = params;
  const modelDir = path.join(modelsDir, spec.extractedDir);
  // Verified files stay here after a failed attempt, so a retry only fetches what is missing.
  const stagingDir = path.join(modelsDir, ".downloads", `${spec.extractedDir}.files`);
  await downloadPinnedFiles({
    source,
    stagingDir,
    signal: options.signal,
    onProgress: options.onProgress,
  });
  await verifyAdmittedModel({
    modelId: options.modelId,
    modelDir: stagingDir,
    requiredFiles: spec.requiredFiles,
    signal: options.signal,
  });
  await publishModel({ stagedDir: stagingDir, modelDir, replaceRetained, logger });
}

async function installArchive(params: InstallParams & { archiveUrl: string }): Promise<void> {
  const { spec, modelsDir, options, archiveUrl, replaceRetained, logger } = params;
  const modelDir = path.join(modelsDir, spec.extractedDir);
  const downloadsDir = path.join(modelsDir, ".downloads");
  const archivePath = path.join(downloadsDir, path.basename(new URL(archiveUrl).pathname));
  const extractionDir = path.join(downloadsDir, `${spec.extractedDir}.extracting`);

  if (spec.sha256 && (await isNonEmptyFile(archivePath)))
    await verifyCachedArchive(archivePath, spec.sha256, archiveUrl);
  if (!(await isNonEmptyFile(archivePath))) {
    await downloadToFile({
      url: archiveUrl,
      outputPath: archivePath,
      expectedBytes: spec.downloadSizeBytes,
      ...(spec.sha256 ? { expectedSha256: spec.sha256 } : {}),
      signal: options.signal,
      onProgress: (receivedBytes, totalBytes) =>
        options.onProgress?.({ phase: "downloading", receivedBytes, totalBytes }),
    });
  }

  logger.info({ archivePath, modelDir }, "Extracting model archive");
  options.onProgress?.({ phase: "extracting" });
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
    // Publish only the fully admitted model.
    await publishModel({ stagedDir: extractedModelDir, modelDir, replaceRetained, logger });
    await rm(archivePath, { force: true });
  } finally {
    await rm(extractionDir, { recursive: true, force: true });
  }
}

/** Asking for a Piper voice is asking for the add-on it speaks through: no separate step. */
async function ensurePronunciationAddon(options: EnsureSherpaOnnxModelOptions): Promise<void> {
  const { modelsDir, signal } = options;
  if ((await resolvePronunciationAddon(modelsDir)).status === "ready") return;
  // Loaded on demand: the speech worker imports this file and cannot load the installer's host code.
  const installAddon =
    options.installAddon ??
    (await import("../../../../../features/voice/pronunciation-addon/index.js"))
      .installPronunciationAddon;
  await installAddon({ modelsDir, signal });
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
  if (isPiperModelId(options.modelId)) await ensurePronunciationAddon(options);
  const logger = options.logger.child({
    module: "speech",
    provider: "local",
    component: "model-downloader",
    modelId: options.modelId,
  });

  const spec = getSherpaOnnxModelSpec(options.modelId);
  const modelDir = getSherpaOnnxModelDir(options.modelsDir, options.modelId);
  let retained: "none" | "directory" | "other" = "none";
  try {
    const entry = await lstat(modelDir);
    retained = entry.isDirectory() && !entry.isSymbolicLink() ? "directory" : "other";
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT")
      throw new LocalSttModelInvalidError(options.modelId, "retained artifact could not be read");
  }
  if (retained !== "none") {
    try {
      if (retained === "other")
        throw new LocalSttModelInvalidError(options.modelId, "model directory is not ordinary");
      await verifyAdmittedModel({
        modelId: options.modelId,
        modelDir,
        requiredFiles: spec.requiredFiles,
        signal: options.signal,
      });
      return modelDir;
    } catch (error) {
      if (!options.replaceRetained || !(error instanceof LocalSttModelInvalidError)) {
        logger.warn(
          { err: error, modelDir },
          "Retained local model admission denied; data preserved",
        );
        throw error;
      }
    }
  }

  logger.info({ modelsDir: options.modelsDir }, "Starting model download");

  const install: InstallParams = {
    spec,
    modelsDir: options.modelsDir,
    options,
    replaceRetained: retained !== "none",
    logger,
  };
  try {
    if (spec.pinnedFiles) await installPinnedFiles({ ...install, source: spec.pinnedFiles });
    else if (spec.archiveUrl) await installArchive({ ...install, archiveUrl: spec.archiveUrl });
    else throw new Error(`No download source for local speech model: ${options.modelId}`);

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
