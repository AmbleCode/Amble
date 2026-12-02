import { createHash } from "node:crypto";
import type {
  CheckpointBundle,
  CheckpointContinuation,
  CheckpointContinuationReference,
  CheckpointGitState,
  CheckpointManifest,
  CheckpointScope,
} from "./types.js";

export const CHECKPOINT_LIMITS = Object.freeze({
  files: 1000,
  fileBytes: 1024 * 1024,
  totalBytes: 16 * 1024 * 1024,
  storedBytes: 24 * 1024 * 1024,
  pathBytes: 512,
  reviewMs: 10 * 60 * 1000,
  reviews: 128,
});

export const CHECKPOINT_CODES = {
  INVALID: "CLOUD_CHECKPOINT_INVALID",
  DENIED: "CLOUD_CHECKPOINT_DENIED",
  BLOCKED: "CLOUD_CHECKPOINT_BLOCKED",
  TAMPERED: "CLOUD_CHECKPOINT_TAMPERED",
  REVIEW_REQUIRED: "CLOUD_CHECKPOINT_REVIEW_REQUIRED",
  CONFLICT: "CLOUD_CHECKPOINT_CONFLICT",
  UNAVAILABLE: "CLOUD_CHECKPOINT_UNAVAILABLE",
  INCOMPLETE: "CLOUD_CHECKPOINT_INCOMPLETE",
  STORAGE_LIMIT: "CLOUD_CHECKPOINT_STORAGE_LIMIT",
} as const;

export class CloudCheckpointError extends Error {
  constructor(readonly code: (typeof CHECKPOINT_CODES)[keyof typeof CHECKPOINT_CODES]) {
    super(code);
    this.name = "CloudCheckpointError";
  }
}
export function fail(code: (typeof CHECKPOINT_CODES)[keyof typeof CHECKPOINT_CODES]): never {
  throw new CloudCheckpointError(code);
}
export const hash = (value: string | Uint8Array): string =>
  createHash("sha256").update(value).digest("hex");
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
export const validId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/u.test(value);
export function assertRevision(value: unknown): asserts value is string {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/u.test(value)) fail(CHECKPOINT_CODES.INVALID);
}
export function scopeOf(value: CheckpointScope): CheckpointScope {
  if (!isRecord(value)) fail(CHECKPOINT_CODES.INVALID);
  const { principalId, projectId, workspaceId, cloudComputerId } = value;
  if (![principalId, projectId, workspaceId, cloudComputerId].every(validId))
    fail(CHECKPOINT_CODES.INVALID);
  return Object.freeze({ principalId, projectId, workspaceId, cloudComputerId });
}
export const scopeKey = (scope: CheckpointScope): string => hash(JSON.stringify(scopeOf(scope)));

const excluded = new Set([
  ".git",
  ".hg",
  ".svn",
  ".amble",
  ".lyre",
  ".paseo",
  ".originai",
  ".ssh",
  ".aws",
  ".azure",
  ".config",
  ".cache",
  ".expo",
  ".next",
  ".venv",
  "venv",
  "node_modules",
  "vendor",
  "deps",
  "dist",
  "build",
  "builds",
  "coverage",
  "generated",
  "out",
  "target",
  "tmp",
  "temp",
  "logs",
  "data",
  "db",
  ".npmrc",
  ".yarnrc",
  ".pypirc",
  ".netrc",
  ".gitconfig",
]);
const secretName =
  /(?:secret|credential|password|private[-_.]?key)|^(?:id_(?:rsa|dsa|ecdsa|ed25519)|\.env)|\.(?:pem|key|p12|pfx|jks|keystore|sqlite3?|db|dump|bak|log)$/iu;
const binaryAsset = /\.(?:png|jpe?g|gif|webp|ico|avif|woff2?|ttf|otf)$/iu;

export function checkpointPath(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value ||
    Buffer.byteLength(value) > CHECKPOINT_LIMITS.pathBytes ||
    /[\\:*?"<>|\p{Cc}\p{Cf}]/u.test(value)
  )
    fail(CHECKPOINT_CODES.INVALID);
  const segments = value.split("/");
  if (
    segments.some(
      (s) =>
        !s ||
        s === "." ||
        s === ".." ||
        s.trim() !== s ||
        /[. ]$/u.test(s) ||
        /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(s),
    )
  )
    fail(CHECKPOINT_CODES.INVALID);
  if (segments.some((s) => excluded.has(s.toLowerCase()) || secretName.test(s)))
    fail(CHECKPOINT_CODES.BLOCKED);
  return value;
}

export function checkpointPaths(paths: readonly string[]): readonly string[] {
  if (!Array.isArray(paths) || !paths.length || paths.length > CHECKPOINT_LIMITS.files)
    fail(CHECKPOINT_CODES.INVALID);
  const sorted = paths.map(checkpointPath).sort();
  const keys = sorted.map((p) => p.normalize("NFC").toLowerCase());
  if (new Set(keys).size !== keys.length) fail(CHECKPOINT_CODES.INVALID);
  // A file cannot also be the parent directory of another selected file.
  const all = new Set(keys);
  if (
    keys.some((p) =>
      p
        .split("/")
        .slice(0, -1)
        .some((_, i, a) => all.has(a.slice(0, i + 1).join("/"))),
    )
  )
    fail(CHECKPOINT_CODES.INVALID);
  return Object.freeze(sorted);
}

export function containsCredential(content: string): boolean {
  return /-----BEGIN(?: [A-Z0-9]+)* PRIVATE KEY-----|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\b(?:ghp_|github_pat_|glpat-|xox[baprs]-)[A-Za-z0-9_-]{12,}|\b(?:sk_(?:live|test)_|sk-proj-|AIza)[A-Za-z0-9_-]{16,}|\bBearer\s+[A-Za-z0-9._~+/=-]{16,}|\b(?:access[_ -]?token|api[_ -]?key|client[_ -]?secret|refresh[_ -]?token|token|secret|password)\s*[:=]\s*["']?[A-Za-z0-9+/=_\-.]{16,}|\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^/\s:@]+:[^@\s]+@/iu.test(
    content,
  );
}

export function validateContent(path: string, bytes: Uint8Array): void {
  if (bytes.byteLength > CHECKPOINT_LIMITS.fileBytes) fail(CHECKPOINT_CODES.BLOCKED);
  // Scan even allowed assets for obvious credential material. Binary assets are explicit opt-in.
  if (containsCredential(Buffer.from(bytes).toString("utf8"))) fail(CHECKPOINT_CODES.BLOCKED);
  if (binaryAsset.test(path)) return;
  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    if (text.includes("\0")) fail(CHECKPOINT_CODES.BLOCKED);
  } catch {
    fail(CHECKPOINT_CODES.BLOCKED);
  }
}

export function gitOf(value: CheckpointGitState): CheckpointGitState {
  if (
    !isRecord(value) ||
    (value.head !== null &&
      (typeof value.head !== "string" || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u.test(value.head))) ||
    (value.branch !== null &&
      (typeof value.branch !== "string" ||
        !value.branch.length ||
        value.branch.length > 255 ||
        /[\p{Cc}\p{Cf}]/u.test(value.branch))) ||
    typeof value.dirty !== "boolean"
  )
    fail(CHECKPOINT_CODES.INVALID);
  assertRevision(value.statusHash);
  return Object.freeze({
    head: value.head,
    branch: value.branch,
    dirty: value.dirty,
    statusHash: value.statusHash,
  });
}

export function continuationOf(
  value: CheckpointContinuation | undefined | null,
): CheckpointContinuation | null {
  if (value == null) return null;
  if (
    !isRecord(value) ||
    !validId(value.agentId) ||
    !validId(value.historyRevision) ||
    typeof value.summary !== "string" ||
    !value.summary.trim() ||
    value.summary.length > 12000 ||
    containsCredential(value.summary)
  )
    fail(CHECKPOINT_CODES.BLOCKED);
  return Object.freeze({
    agentId: value.agentId,
    historyRevision: value.historyRevision,
    summary: value.summary,
  });
}

function continuationReferenceOf(
  value: CheckpointContinuationReference | null,
): CheckpointContinuationReference | null {
  if (value === null) return null;
  if (
    !isRecord(value) ||
    !validId(value.agentId) ||
    !validId(value.historyRevision) ||
    !Number.isSafeInteger(value.summaryBytes) ||
    value.summaryBytes < 1 ||
    value.summaryBytes > 48000
  )
    fail(CHECKPOINT_CODES.INVALID);
  assertRevision(value.summarySha256);
  return Object.freeze({
    agentId: value.agentId,
    historyRevision: value.historyRevision,
    summarySha256: value.summarySha256,
    summaryBytes: value.summaryBytes,
  });
}

export function manifestOf(value: CheckpointManifest): CheckpointManifest {
  if (
    !isRecord(value) ||
    value.version !== 1 ||
    !Array.isArray(value.files) ||
    typeof value.createdAt !== "string" ||
    value.createdAt.length > 40 ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u.test(
      value.createdAt,
    ) ||
    !Number.isFinite(Date.parse(value.createdAt))
  )
    fail(CHECKPOINT_CODES.INVALID);
  if (value.parentRevision !== null) assertRevision(value.parentRevision);
  const paths = checkpointPaths(value.files.map((file) => file?.path));
  const files = paths.map((path) => {
    const file = value.files.find((entry) => entry.path === path)!;
    if (
      !Number.isSafeInteger(file.bytes) ||
      file.bytes < 0 ||
      file.bytes > CHECKPOINT_LIMITS.fileBytes
    )
      fail(CHECKPOINT_CODES.INVALID);
    if (file.sha256 !== null) assertRevision(file.sha256);
    else if (file.bytes !== 0) fail(CHECKPOINT_CODES.INVALID);
    return Object.freeze({ path, bytes: file.bytes, sha256: file.sha256 });
  });
  const totalBytes = files.reduce((total, file) => total + file.bytes, 0);
  if (value.totalBytes !== totalBytes || totalBytes > CHECKPOINT_LIMITS.totalBytes)
    fail(CHECKPOINT_CODES.INVALID);
  return Object.freeze({
    version: 1,
    scope: scopeOf(value.scope),
    createdAt: value.createdAt,
    parentRevision: value.parentRevision,
    git: gitOf(value.git),
    continuation: continuationReferenceOf(value.continuation),
    files: Object.freeze(files),
    totalBytes,
  });
}

/** Canonicalize before hashing and reject extra data that could become an unreviewed upload. */
export function validateCheckpointBundle(value: unknown): CheckpointBundle {
  try {
    if (!isRecord(value) || !isRecord(value.contents)) fail(CHECKPOINT_CODES.TAMPERED);
    assertRevision(value.revision);
    const manifest = manifestOf(value.manifest as CheckpointManifest);
    if (hash(JSON.stringify(manifest)) !== value.revision) fail(CHECKPOINT_CODES.TAMPERED);
    let continuationText: string | null = null;
    if (manifest.continuation) {
      const reference = manifest.continuation;
      const text = value.continuationText;
      if (
        typeof text !== "string" ||
        Buffer.byteLength(text) !== reference.summaryBytes ||
        hash(text) !== reference.summarySha256
      )
        fail(CHECKPOINT_CODES.TAMPERED);
      continuationOf({
        agentId: reference.agentId,
        historyRevision: reference.historyRevision,
        summary: text,
      });
      continuationText = text;
    } else if (value.continuationText !== null) fail(CHECKPOINT_CODES.TAMPERED);
    const contents: Record<string, string> = Object.create(null);
    for (const file of manifest.files) {
      if (file.sha256 === null) continue;
      const encoded = value.contents[file.path];
      if (
        typeof encoded !== "string" ||
        encoded.length > Math.ceil(CHECKPOINT_LIMITS.fileBytes / 3) * 4
      )
        fail(CHECKPOINT_CODES.TAMPERED);
      const bytes = Buffer.from(encoded, "base64");
      if (
        bytes.toString("base64") !== encoded ||
        bytes.byteLength !== file.bytes ||
        hash(bytes) !== file.sha256
      )
        fail(CHECKPOINT_CODES.TAMPERED);
      validateContent(file.path, bytes);
      contents[file.path] = encoded;
    }
    if (Object.keys(value.contents).length !== Object.keys(contents).length)
      fail(CHECKPOINT_CODES.TAMPERED);
    return Object.freeze({
      revision: value.revision,
      manifest,
      contents: Object.freeze(contents),
      continuationText,
    });
  } catch (error) {
    if (error instanceof CloudCheckpointError && error.code === CHECKPOINT_CODES.TAMPERED)
      throw error;
    fail(CHECKPOINT_CODES.TAMPERED);
  }
}
