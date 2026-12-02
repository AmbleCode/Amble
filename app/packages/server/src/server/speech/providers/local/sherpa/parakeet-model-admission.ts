import path from "node:path";
import type { Stats } from "node:fs";
import type { FileHandle } from "node:fs/promises";
import { createHash } from "node:crypto";
import { lstat as lstatAsync, open as openAsync } from "node:fs/promises";
import { closeSync, fstatSync, lstatSync, openSync, readSync } from "node:fs";

export class LocalSttModelInvalidError extends Error {
  readonly code = "LOCAL_STT_MODEL_INVALID";
  readonly modelId: string;
  readonly reason: string;
  // Explicit fields, not parameter properties: the speech worker runs under Node's strip-only mode.
  constructor(modelId: string, reason: string) {
    super(
      `LOCAL_STT_MODEL_INVALID: ${modelId}: ${reason}. Retained data is preserved; a verified replacement is required.`,
    );
    this.modelId = modelId;
    this.reason = reason;
  }
}
export function parakeetFiles(modelDir: string): ParakeetFiles {
  return {
    encoder: path.join(modelDir, "encoder.int8.onnx"),
    decoder: path.join(modelDir, "decoder.int8.onnx"),
    joiner: path.join(modelDir, "joiner.int8.onnx"),
    tokens: path.join(modelDir, "tokens.txt"),
  };
}

function assertEncoderProtobufComplete(
  fd: number,
  size: number,
  deny: (reason: string) => never,
): void {
  let position = 0;
  let fields = 0;
  let graphCount = 0;
  let bytesRead = 0;
  const byte = Buffer.alloc(1);
  const varint = (): bigint => {
    let value = 0n;
    for (let shift = 0; shift < 70; shift += 7) {
      if (position >= size || ++bytesRead > 65536 || readSync(fd, byte, 0, 1, position++) !== 1)
        deny("truncated protobuf header");
      const b = byte[0]!;
      if (shift === 63 && b > 1) deny("overflowing protobuf varint");
      value |= BigInt(b & 127) << BigInt(shift);
      if (!(b & 128)) return value;
    }
    return deny("unterminated protobuf varint");
  };
  while (position < size) {
    if (++fields > 4096) deny("protobuf field count exceeds admission bound");
    const tag = varint();
    const field = tag >> 3n;
    const wire = Number(tag & 7n);
    if (field === 0n || field > 536870911n) deny("invalid protobuf field number");
    let length = 0n;
    switch (wire) {
      case 0:
        varint();
        break;
      case 1:
        length = 8n;
        break;
      case 2:
        length = varint();
        break;
      case 5:
        length = 4n;
        break;
      default:
        deny("unsupported ONNX top-level protobuf wire type");
    }
    if (field === 7n) {
      if (wire !== 2 || length === 0n || ++graphCount !== 1) deny("invalid ONNX graph field");
    }
    if (length > BigInt(size - position)) deny("declared protobuf field exceeds encoder EOF");
    position += Number(length); // bounded by the safe-integer file size checked above
  }
  if (graphCount !== 1) deny("missing ONNX graph");
}

function assertParakeetEncoderCompleteUnchecked(
  encoderPath: string,
  modelId = "custom-parakeet",
): void {
  const deny = (reason: string): never => {
    throw new LocalSttModelInvalidError(modelId, reason);
  };
  const entry = lstatSync(encoderPath);
  if (
    !entry.isFile() ||
    entry.isSymbolicLink() ||
    entry.size <= 0 ||
    !Number.isSafeInteger(entry.size)
  )
    deny("encoder must be a nonempty regular file");
  const fd = openSync(encoderPath, "r");
  try {
    const before = fstatSync(fd);
    if (
      !before.isFile() ||
      before.dev !== entry.dev ||
      before.ino !== entry.ino ||
      before.size !== entry.size
    )
      deny("encoder changed while opening");
    assertEncoderProtobufComplete(fd, before.size, deny);
    const after = fstatSync(fd);
    if (
      after.size !== before.size ||
      after.mtimeMs !== before.mtimeMs ||
      after.ctimeMs !== before.ctimeMs
    )
      deny("encoder mutated during admission");
  } finally {
    closeSync(fd);
  }
}

export type ParakeetCatalogId = "parakeet-tdt-0.6b-v2-int8" | "parakeet-tdt-0.6b-v3-int8";

export function isParakeetCatalogId(id: string | undefined): id is ParakeetCatalogId {
  return id === "parakeet-tdt-0.6b-v2-int8" || id === "parakeet-tdt-0.6b-v3-int8";
}
export interface ParakeetFiles {
  encoder: string;
  decoder: string;
  joiner: string;
  tokens: string;
}
const V2_MEMBERS = {
  encoder: {
    size: 652282309,
    sha256: "92a10bd9c23936ea0566c29f963bc57c2a5df4261b6a8921c39abea66557ca8b",
  },
  decoder: {
    size: 7257753,
    sha256: "4d097bae3bac5c96018d5293ba39f1b657296102b142affda40378f38b020f41",
  },
  joiner: {
    size: 1739080,
    sha256: "77a29f3e5ac7d37074e0af465391b80f314015d5b97f0f90c6c7767f1d56f428",
  },
  tokens: {
    size: 9384,
    sha256: "ec182b70dd42113aff6c5372c75cac58c952443eb22322f57bbd7f53977d497d",
  },
} as const;
export const PARAKEET_V2_ARCHIVE = {
  size: 482440461,
  sha256: "6fc4426b54aa549a0019b8a75b8dea59164e71790a37ac56a045ad57f915f714",
} as const;

function assertExactFile(
  filePath: string,
  expected: { size: number; sha256: string },
  modelId: string,
): void {
  const entry = lstatSync(filePath);
  const fail = (): never => {
    throw new LocalSttModelInvalidError(modelId, "canonical identity mismatch");
  };
  if (!entry.isFile() || entry.isSymbolicLink() || entry.size !== expected.size) fail();
  const fd = openSync(filePath, "r");
  try {
    const before = fstatSync(fd);
    if (before.dev !== entry.dev || before.ino !== entry.ino || before.size !== expected.size)
      fail();
    const hash = createHash("sha256");
    const buffer = Buffer.alloc(65536);
    let total = 0;
    while (total < expected.size) {
      const n = readSync(fd, buffer, 0, Math.min(buffer.length, expected.size - total), total);
      if (!n) fail();
      hash.update(buffer.subarray(0, n));
      total += n;
    }
    const after = fstatSync(fd);
    if (
      hash.digest("hex") !== expected.sha256 ||
      after.size !== before.size ||
      after.mtimeMs !== before.mtimeMs ||
      after.ctimeMs !== before.ctimeMs
    )
      fail();
  } finally {
    closeSync(fd);
  }
}

function assertParakeetModelAdmissionUnchecked(
  files: ParakeetFiles,
  catalogId?: ParakeetCatalogId,
): void {
  // Shared pre-native structural denial; no native imports and no file mutation.
  for (const model of [files.encoder, files.decoder, files.joiner])
    assertParakeetEncoderComplete(model, catalogId);
  const tokenFile = lstatSync(files.tokens);
  if (!tokenFile.isFile() || tokenFile.isSymbolicLink() || tokenFile.size <= 0)
    throw new LocalSttModelInvalidError(catalogId ?? "custom-parakeet", "invalid tokens file");
  if (catalogId === "parakeet-tdt-0.6b-v2-int8") {
    for (const key of ["encoder", "decoder", "joiner", "tokens"] as const)
      assertExactFile(files[key], V2_MEMBERS[key], catalogId);
  }
}
async function assertExactOpenFileAsync(
  handle: FileHandle,
  entry: Stats,
  expected: { size: number; sha256: string },
  signal: AbortSignal | undefined,
  fail: () => never,
): Promise<void> {
  signal?.throwIfAborted();
  const before = await handle.stat();
  if (before.dev !== entry.dev || before.ino !== entry.ino || before.size !== expected.size) fail();
  const hash = createHash("sha256");
  const buffer = Buffer.alloc(65536);
  let total = 0;
  while (total < expected.size) {
    signal?.throwIfAborted();
    const requested = Math.min(buffer.length, expected.size - total);
    const { bytesRead } = await handle.read(buffer, 0, requested, total);
    if (bytesRead <= 0 || bytesRead > requested) fail();
    hash.update(buffer.subarray(0, bytesRead));
    total += bytesRead;
  }
  signal?.throwIfAborted();
  const after = await handle.stat();
  if (
    hash.digest("hex") !== expected.sha256 ||
    after.size !== before.size ||
    after.mtimeMs !== before.mtimeMs ||
    after.ctimeMs !== before.ctimeMs
  )
    fail();
}

async function assertExactFileAsync(
  filePath: string,
  expected: { size: number; sha256: string },
  signal?: AbortSignal,
  modelId = "parakeet-tdt-0.6b-v2-int8",
): Promise<void> {
  signal?.throwIfAborted();
  const entry = await lstatAsync(filePath);
  signal?.throwIfAborted();
  const fail = (): never => {
    throw new LocalSttModelInvalidError(modelId, "canonical identity mismatch");
  };
  if (!entry.isFile() || entry.isSymbolicLink() || entry.size !== expected.size) fail();
  const handle = await openAsync(filePath, "r");
  let primary: unknown;
  let failed = false;
  try {
    await assertExactOpenFileAsync(handle, entry, expected, signal, fail);
  } catch (error) {
    failed = true;
    primary = error;
  } finally {
    try {
      await handle.close();
    } catch {
      if (!failed) {
        failed = true;
        primary = new LocalSttModelInvalidError(modelId, "integrity handle close failed");
      }
      if (!(primary instanceof Error))
        primary = new LocalSttModelInvalidError(modelId, "model file could not be admitted");
      Object.defineProperty(primary, "integrityCleanupFailed", { value: true, enumerable: true });
    }
  }
  if (failed) throw primary;
}
async function verifyParakeetModelAdmissionUnchecked(
  files: ParakeetFiles,
  catalogId?: ParakeetCatalogId,
  signal?: AbortSignal,
): Promise<void> {
  signal?.throwIfAborted();
  // The undefined-ID call performs only bounded structural checks, never full hashes.
  assertParakeetModelAdmissionUnchecked(
    files,
    catalogId === "parakeet-tdt-0.6b-v2-int8" ? undefined : catalogId,
  );
  if (catalogId === "parakeet-tdt-0.6b-v2-int8") {
    for (const key of ["encoder", "decoder", "joiner", "tokens"] as const)
      await assertExactFileAsync(files[key], V2_MEMBERS[key], signal, catalogId);
  }
}
async function verifyParakeetV2ArchiveIdentityUnchecked(
  archive: string,
  signal?: AbortSignal,
  modelId = "parakeet-tdt-0.6b-v2-int8",
): Promise<void> {
  await assertExactFileAsync(archive, PARAKEET_V2_ARCHIVE, signal, modelId);
}

export function throwIfModelReadinessAborted(signal?: AbortSignal, error?: unknown): void {
  if (!signal?.aborted && !(error instanceof Error && error.name === "AbortError")) return;
  const cancelled = new Error("Local speech model admission cancelled.");
  cancelled.name = "AbortError";
  if (
    error instanceof Error &&
    "integrityCleanupFailed" in error &&
    error.integrityCleanupFailed === true
  )
    Object.defineProperty(cancelled, "integrityCleanupFailed", { value: true, enumerable: true });
  throw cancelled;
}

function admissionError(error: unknown, modelId: string): never {
  throwIfModelReadinessAborted(undefined, error);
  let safeError: LocalSttModelInvalidError;
  if (error instanceof LocalSttModelInvalidError) {
    if (error.modelId === modelId) safeError = error;
    else safeError = new LocalSttModelInvalidError(modelId, error.reason);
  } else {
    safeError = new LocalSttModelInvalidError(modelId, "model file could not be admitted");
  }
  if (
    safeError !== error &&
    error instanceof Error &&
    "integrityCleanupFailed" in error &&
    error.integrityCleanupFailed === true
  )
    Object.defineProperty(safeError, "integrityCleanupFailed", { value: true, enumerable: true });
  throw safeError;
}
export function assertParakeetModelAdmission(
  files: ParakeetFiles,
  catalogId?: ParakeetCatalogId,
): void {
  try {
    assertParakeetModelAdmissionUnchecked(files, catalogId);
  } catch (error) {
    admissionError(error, catalogId ?? "custom-parakeet");
  }
}
export async function verifyParakeetModelAdmission(
  files: ParakeetFiles,
  catalogId?: ParakeetCatalogId,
  signal?: AbortSignal,
): Promise<void> {
  try {
    await verifyParakeetModelAdmissionUnchecked(files, catalogId, signal);
    throwIfModelReadinessAborted(signal);
  } catch (error) {
    throwIfModelReadinessAborted(signal, error);
    admissionError(error, catalogId ?? "custom-parakeet");
  }
}
export async function verifyParakeetV2ArchiveIdentity(
  archive: string,
  signal?: AbortSignal,
): Promise<void> {
  try {
    await verifyParakeetV2ArchiveIdentityUnchecked(archive, signal);
    throwIfModelReadinessAborted(signal);
  } catch (error) {
    throwIfModelReadinessAborted(signal, error);
    admissionError(error, "parakeet-tdt-0.6b-v2-int8");
  }
}

export function assertParakeetEncoderComplete(
  encoderPath: string,
  modelId = "custom-parakeet",
): void {
  try {
    assertParakeetEncoderCompleteUnchecked(encoderPath, modelId);
  } catch (error) {
    admissionError(error, modelId);
  }
}
