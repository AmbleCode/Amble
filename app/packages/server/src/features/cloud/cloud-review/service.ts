import { createHash } from "node:crypto";
import { unifiedDiff } from "./diff.js";
import { CLOUD_REVIEW_CODES as C, CloudReviewError } from "./errors.js";
import type {
  CloudReviewAuthorityPort,
  CloudReviewBaselinePort,
  CloudReviewChange,
  CloudReviewChangeStatus,
  CloudReviewContent,
  CloudReviewList,
  CloudReviewOptions,
  CloudReviewRuntimePort,
  CloudReviewScannerPort,
  CloudReviewScope,
} from "./types.js";

export const CLOUD_REVIEW_LIMITS: CloudReviewOptions = Object.freeze({
  maxEntries: 1000,
  maxPathsPerRead: 50,
  maxFileBytes: 256 * 1024,
  maxResponseBytes: 1024 * 1024,
  maxDiffLines: 4000,
});

export interface CloudReviewDependencies {
  authority: CloudReviewAuthorityPort;
  baseline: CloudReviewBaselinePort;
  runtime: CloudReviewRuntimePort;
  /** Advisory only: a finding annotates the result and never blocks or rewrites it. */
  scanner?: CloudReviewScannerPort;
  options?: Partial<CloudReviewOptions>;
}

export interface CloudReviewService {
  listChanges(scope: CloudReviewScope, signal?: AbortSignal): Promise<CloudReviewList>;
  readChanges(
    scope: CloudReviewScope,
    request: { paths: readonly string[]; mode: "diff" | "content" },
    signal?: AbortSignal,
  ): Promise<{ baseRevision: string; files: readonly CloudReviewContent[] }>;
}

const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/u;
const PATH_BYTES = 512;
const excluded = new Set([
  ".git",
  ".hg",
  ".svn",
  ".amble",
  ".lyre",
  ".paseo",
  ".originai",
  ".cache",
  ".expo",
  ".next",
  ".venv",
  "venv",
  "node_modules",
  "dist",
  "build",
  "coverage",
  "tmp",
  "temp",
]);
// Matches the checkpoint owner's credential-path rule so review never shows more than a return could.
const secretSegment =
  /(?:secret|credential|password|private[-_.]?key)|^(?:id_(?:rsa|dsa|ecdsa|ed25519)|\.env|\.npmrc|\.yarnrc|\.pypirc|\.netrc|\.gitconfig|\.ssh|\.aws|\.azure|\.config)|\.(?:pem|key|p12|pfx|jks|keystore|sqlite3?|db|dump|bak)$/iu;
const credentialContent =
  /-----BEGIN(?: [A-Z0-9]+)* PRIVATE KEY-----|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\b(?:ghp_|github_pat_|glpat-|xox[baprs]-)[A-Za-z0-9_-]{12,}|\b(?:sk_(?:live|test)_|sk-proj-|AIza)[A-Za-z0-9_-]{16,}|\bBearer\s+[A-Za-z0-9._~+/=-]{16,}|\b(?:access[_ -]?token|api[_ -]?key|client[_ -]?secret|refresh[_ -]?token|token|secret|password)\s*[:=]\s*["']?[A-Za-z0-9+/=_\-.]{16,}|\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^/\s:@]+:[^@\s]+@/iu;

const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

/** Relative, "/"-separated, no traversal. Returns false for anything that could escape the root. */
function safePath(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !value ||
    Buffer.byteLength(value) > PATH_BYTES ||
    value.startsWith("/") ||
    /[\\:*?"<>|\p{Cc}\p{Cf}]/u.test(value)
  )
    return false;
  return !value
    .split("/")
    .some((s) => !s || s === "." || s === ".." || s.trim() !== s || /[. ]$/u.test(s));
}

type Class = "skip" | "withheld" | "normal";
function classify(path: string): Class {
  const segments = path.split("/");
  if (segments.some((s) => secretSegment.test(s))) return "withheld";
  if (segments.some((s) => excluded.has(s.toLowerCase()))) return "skip";
  return "normal";
}

function decode(bytes: Uint8Array): string | null {
  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    return text.includes("\0") ? null : text;
  } catch {
    return null;
  }
}

function validScope(scope: CloudReviewScope): void {
  if (
    !scope ||
    ![scope.accountId, scope.projectId, scope.cloudComputerId].every(
      (v) => typeof v === "string" && ID.test(v),
    )
  )
    throw new CloudReviewError(C.INVALID);
}

export function createCloudReviewService(deps: CloudReviewDependencies): CloudReviewService {
  const limits: CloudReviewOptions = { ...CLOUD_REVIEW_LIMITS, ...deps.options };

  /** Account ownership, project binding and lifecycle. Never starts the computer. */
  async function admit(scope: CloudReviewScope): Promise<void> {
    validScope(scope);
    let access;
    try {
      access = await deps.authority.resolve(scope);
    } catch {
      throw new CloudReviewError(C.UNAVAILABLE, "unreachable");
    }
    // Foreign account, another project and unknown computers are indistinguishable.
    if (!access || access.accountId !== scope.accountId || access.projectId !== scope.projectId)
      throw new CloudReviewError(C.DENIED);
    if (access.state === "closed" || access.state === "revoked")
      throw new CloudReviewError(C.CLOSED);
    if (access.state === "stopped") throw new CloudReviewError(C.UNAVAILABLE, "stopped");
    if (access.state === "pending") throw new CloudReviewError(C.UNAVAILABLE, "pending");
    if (access.state !== "running") throw new CloudReviewError(C.UNAVAILABLE, "state_unknown");
  }

  async function compute(
    scope: CloudReviewScope,
    signal: AbortSignal,
    wanted?: ReadonlySet<string>,
  ) {
    const base = await deps.baseline.get(scope);
    if (!base) throw new CloudReviewError(C.UNAVAILABLE, "no_baseline");
    let entries;
    try {
      entries = await deps.runtime.list(scope, signal);
    } catch {
      throw new CloudReviewError(C.UNAVAILABLE, "unreachable");
    }
    let omitted = 0;
    const seen = new Set<string>();
    const changes: CloudReviewChange[] = [];
    for (const entry of entries) {
      if (!safePath(entry.path)) {
        omitted++;
        continue;
      }
      const kind = classify(entry.path);
      if (kind === "skip") continue;
      seen.add(entry.path);
      const baseHash = Object.hasOwn(base.files, entry.path) ? base.files[entry.path]! : null;
      let wouldBe: CloudReviewChangeStatus | null = null;
      if (baseHash === null) wouldBe = "created";
      else if (entry.sha256 !== baseHash) wouldBe = "modified";
      if (entry.kind !== "file") {
        changes.push({ path: entry.path, status: "unsafe", size: 0 });
        continue;
      }
      if (wouldBe === null) continue;
      if (kind === "withheld") {
        changes.push({ path: entry.path, status: "withheld", wouldBe, size: entry.size });
        continue;
      }
      changes.push({
        path: entry.path,
        status: wouldBe,
        size: entry.size,
        sha256: entry.sha256,
        baseSha256: baseHash,
      });
    }
    for (const [path, baseHash] of Object.entries(base.files)) {
      if (seen.has(path) || !safePath(path)) continue;
      const kind = classify(path);
      if (kind === "skip") continue;
      changes.push(
        kind === "withheld"
          ? { path, status: "withheld", wouldBe: "deleted", size: 0 }
          : { path, status: "deleted", size: 0, sha256: null, baseSha256: baseHash },
      );
    }
    changes.sort((a, b) => Number(a.path > b.path) - Number(a.path < b.path));
    // The list cap must not make a requested changed path look unchanged.
    const selected = wanted ? changes.filter((change) => wanted.has(change.path)) : changes;
    const truncated = selected.length > limits.maxEntries;
    return {
      baseRevision: base.revision,
      changes: wanted ? selected : selected.slice(0, limits.maxEntries),
      truncated,
      omitted,
    };
  }

  async function annotate(
    path: string,
    text: string,
  ): Promise<NonNullable<CloudReviewContent["advisory"]>> {
    if (!deps.scanner) return { status: "clear" };
    try {
      const result = await deps.scanner.scan({ path, text });
      return result.flagged
        ? { status: "flagged", ...(result.note ? { note: result.note.slice(0, 200) } : {}) }
        : { status: "clear" };
    } catch {
      return { status: "unavailable" };
    }
  }

  type Loaded =
    | { file: CloudReviewContent }
    | { after: string | null; hash: string | null; before: string | null };

  type Stop = (
    state: CloudReviewContent["state"],
    extra?: Partial<CloudReviewContent>,
  ) => { file: CloudReviewContent };

  /** Reads the current file content. Order of the early exits is part of the contract. */
  async function loadCurrent(
    scope: CloudReviewScope,
    change: CloudReviewChange,
    signal: AbortSignal,
    stop: Stop,
  ): Promise<{ file: CloudReviewContent } | { after: string; hash: string }> {
    const path = change.path;
    let read;
    try {
      read = await deps.runtime.read(scope, path, limits.maxFileBytes, signal);
    } catch {
      throw new CloudReviewError(C.UNAVAILABLE, "unreachable");
    }
    if (!read) return stop("changed_since_list");
    if (read.kind !== "file") return { file: { path, state: "unsafe" } };
    if (read.size > limits.maxFileBytes || read.bytes.byteLength !== read.size)
      return stop("too_large", { size: read.size });
    const hash = sha256(read.bytes);
    if (change.sha256 && hash !== change.sha256) return stop("changed_since_list");
    const after = decode(read.bytes);
    if (after === null) return stop("binary", { size: read.size, sha256: hash });
    return { after, hash };
  }

  /** Reads and validates one changed file. Every early exit is a visible, truthful state. */
  async function load(
    scope: CloudReviewScope,
    change: CloudReviewChange,
    signal: AbortSignal,
  ): Promise<Loaded> {
    const path = change.path;
    const kind = change.status as CloudReviewChangeStatus;
    const stop = (state: CloudReviewContent["state"], extra: Partial<CloudReviewContent> = {}) => ({
      file: { path, state, change: kind, ...extra } as CloudReviewContent,
    });
    if (change.size > limits.maxFileBytes) return stop("too_large", { size: change.size });
    let after: string | null = null;
    let hash: string | null = null;
    if (kind !== "deleted") {
      const current = await loadCurrent(scope, change, signal, stop);
      if ("file" in current) return current;
      ({ after, hash } = current);
    }
    let before: string | null = null;
    const baseBytes = kind === "created" ? null : await deps.baseline.read(scope, path);
    if (kind !== "created" && (!baseBytes || sha256(baseBytes) !== change.baseSha256))
      return stop("changed_since_list");
    if (baseBytes) {
      if (baseBytes.byteLength > limits.maxFileBytes)
        return stop("too_large", { size: baseBytes.byteLength });
      before = decode(baseBytes);
      if (before === null) return stop("binary", { size: change.size });
    }
    if (credentialContent.test(after ?? "") || credentialContent.test(before ?? ""))
      return stop("withheld");
    return { after, hash, before };
  }

  async function readOne(
    scope: CloudReviewScope,
    change: CloudReviewChange | undefined,
    path: string,
    mode: "diff" | "content",
    budget: number,
    signal: AbortSignal,
  ): Promise<{ file: CloudReviewContent; spent: number }> {
    if (!change) return { file: { path, state: "not_changed" }, spent: 0 };
    if (change.status === "withheld")
      return {
        file: { path, state: "withheld", ...(change.wouldBe ? { change: change.wouldBe } : {}) },
        spent: 0,
      };
    if (change.status === "unsafe") return { file: { path, state: "unsafe" }, spent: 0 };
    const kind = change.status;
    const loaded = await load(scope, change, signal);
    if ("file" in loaded) return { file: loaded.file, spent: 0 };
    const { after, hash, before } = loaded;
    const lines = (after ?? "").split("\n").length + (before ?? "").split("\n").length;
    if (mode === "diff" && lines > limits.maxDiffLines * 2)
      return { file: { path, state: "too_large", change: kind, size: change.size }, spent: 0 };
    const body =
      mode === "diff"
        ? { diff: unifiedDiff(path, kind === "created" ? null : (before ?? ""), after) }
        : { text: after ?? "" };
    const bytes = Buffer.byteLength(Object.values(body)[0] ?? "");
    if (bytes > budget)
      return {
        file: { path, state: "too_large", change: kind, size: change.size, truncated: true },
        spent: 0,
      };
    return {
      file: {
        path,
        state: "ok",
        change: kind,
        size: change.size,
        sha256: hash,
        ...body,
        advisory: await annotate(path, after ?? before ?? ""),
      },
      spent: bytes,
    };
  }

  return {
    async listChanges(scope, signal = new AbortController().signal) {
      await admit(scope);
      const result = await compute(scope, signal);
      // Recheck after remote I/O so revocation or a stop during the read delivers nothing.
      await admit(scope);
      return result;
    },

    async readChanges(scope, request, signal = new AbortController().signal) {
      validScope(scope);
      if (!request || !Array.isArray(request.paths) || !["diff", "content"].includes(request.mode))
        throw new CloudReviewError(C.INVALID);
      if (request.paths.length > limits.maxPathsPerRead) throw new CloudReviewError(C.TOO_MANY);
      if (!request.paths.length || !request.paths.every(safePath))
        throw new CloudReviewError(C.INVALID);
      const wanted = [...new Set(request.paths)];
      await admit(scope);
      const current = await compute(scope, signal, new Set(wanted));
      const byPath = new Map(current.changes.map((c) => [c.path, c]));
      const files: CloudReviewContent[] = [];
      let budget = limits.maxResponseBytes;
      for (const path of wanted) {
        if (signal.aborted) throw new CloudReviewError(C.UNAVAILABLE, "unreachable");
        const result = await readOne(scope, byPath.get(path), path, request.mode, budget, signal);
        budget -= result.spent;
        files.push(result.file);
      }
      await admit(scope);
      return { baseRevision: current.baseRevision, files };
    },
  };
}
