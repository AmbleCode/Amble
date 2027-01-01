import { createHash } from "node:crypto";
import {
  ARTIFACT_PAGE_DATA_MAX_BYTES,
  ARTIFACT_PAGE_DATA_MAX_KEYS,
  ARTIFACT_PAGE_VALUE_MAX_BYTES,
  ArtifactsRequestSchema,
  ArtifactsResultSchema,
  type Artifact,
  type ArtifactKind,
  type ArtifactVersion,
  type ArtifactsAction,
  type ArtifactsResult,
} from "@getpaseo/protocol/artifacts";
import { isDashboardContent, parseDashboard } from "@getpaseo/protocol/artifact-dashboard";
import { ArtifactsFailure, ArtifactsStorageError } from "./errors.js";
import {
  ArtifactsStore,
  createArtifactId,
  type StoredArtifact,
  type StoredArtifactVersion,
} from "./store.js";
import { createKeptFiles } from "./kept.js";

const MAX_MESSAGE_LENGTH = 1_024;

const MESSAGES = {
  denied: "This session does not have access to agent artifacts.",
  invalid: "Check the artifact kind, title and content, then try again.",
  notFound: "This artifact is no longer available.",
  conflict: "This artifact changed. Refresh it before publishing again.",
  archived: "Archived artifacts cannot receive new versions. Restore the artifact first.",
  unavailable: "Artifacts could not be loaded on this computer.",
  versionLimit: "This artifact has reached its version limit.",
  artifactLimit:
    "This computer has reached its artifact limit. Delete unused artifacts before publishing.",
  contentLimit: "This artifact version is too large to publish.",
  notPage: "Only HTML pages keep saved data.",
  archivedData: "Archived pages are read-only. Restore the page first.",
  valueNotJson: "A page can only save JSON values.",
  dataLimit: "This page has saved as much data as it can.",
} as const;

/**
 * Session authority. Production supplies assertions bound to the current connection;
 * `assertCurrent` is the final fence before a write and before a result leaves the host.
 */
export interface ArtifactsAuthority {
  assertDeveloper(): void | Promise<void>;
  assertCurrent?(artifactId?: string): void | Promise<void>;
  signal?: AbortSignal;
}

export interface ArtifactsServiceOptions {
  hostHome: string;
  /** Test-only injected store. Production builds the host store from `hostHome`. */
  store?: ArtifactsStore;
  now?: () => Date;
}

export interface ArtifactsService {
  handle(input: unknown, authority: ArtifactsAuthority): Promise<ArtifactsResult>;
}

export function createArtifactsService(options: ArtifactsServiceOptions): ArtifactsService {
  const now = options.now ?? (() => new Date());
  let storageFailure: ArtifactsStorageError | null = null;
  let store: ArtifactsStore | null = options.store ?? null;
  if (!store) {
    try {
      store = new ArtifactsStore(options.hostHome);
    } catch (error) {
      storageFailure =
        error instanceof ArtifactsStorageError
          ? error
          : new ArtifactsStorageError(MESSAGES.unavailable);
    }
  }
  const kept = createKeptFiles(options.hostHome, now);
  let tail: Promise<unknown> = Promise.resolve();

  async function keptResult(
    action: Extract<ArtifactsAction, { op: `kept.${string}` }>,
    authority: ArtifactsAuthority,
  ): Promise<ArtifactsResult> {
    if (action.op !== "kept.list") await fence(authority);
    if (action.op === "kept.add") await kept.add(action);
    if (action.op === "kept.note") await kept.setNote(action.fileId, action.note);
    if (action.op === "kept.remove") await kept.remove(action.fileId);
    return { kind: "kept", files: await kept.list() };
  }

  function exclusive<T>(run: () => Promise<T>): Promise<T> {
    const result = tail.then(run, run);
    tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  function requireStore(): ArtifactsStore {
    if (!store) throw storageFailure ?? new ArtifactsStorageError(MESSAGES.unavailable);
    return store;
  }

  async function fence(authority: ArtifactsAuthority, artifactId?: string): Promise<void> {
    try {
      authority.signal?.throwIfAborted();
      await authority.assertCurrent?.(artifactId);
      authority.signal?.throwIfAborted();
    } catch {
      throw new ArtifactsFailure("ARTIFACTS_DENIED", MESSAGES.denied);
    }
  }

  /**
   * A dashboard is kept as Markdown holding its fenced JSON, so a computer that predates the kind
   * still reads the whole library after a downgrade.
   */
  function kindOf(stored: ArtifactKind, content: string): ArtifactKind {
    return stored === "markdown" && isDashboardContent(content) ? "dashboard" : stored;
  }

  function metadataOf(artifact: StoredArtifact): Artifact {
    const latest = artifact.versions[artifact.versions.length - 1];
    if (!latest) throw new ArtifactsStorageError(MESSAGES.unavailable);
    return {
      id: artifact.id,
      kind: kindOf(artifact.kind, latest.content),
      title: artifact.title,
      createdAt: artifact.createdAt,
      updatedAt: artifact.updatedAt,
      archivedAt: artifact.archivedAt,
      versionCount: artifact.versions.length,
      currentVersionId: latest.id,
      currentVersion: latest.version,
      currentContentHash: latest.contentHash,
      contentBytes: Buffer.byteLength(latest.content, "utf8"),
    };
  }

  function versionOf(artifact: StoredArtifact, version: StoredArtifactVersion): ArtifactVersion {
    return {
      id: version.id,
      artifactId: artifact.id,
      version: version.version,
      title: version.title,
      content: version.content,
      contentHash: version.contentHash,
      createdAt: version.createdAt,
      ...(version.note === undefined ? {} : { note: version.note }),
    };
  }

  function list(action: Extract<ArtifactsAction, { op: "list" }>): ArtifactsResult {
    const kind: ArtifactKind | undefined = action.kind;
    const artifacts = requireStore()
      .list()
      .filter((artifact) => (action.includeArchived === true ? true : !artifact.archivedAt))
      .filter((artifact) => (kind === undefined ? true : metadataOf(artifact).kind === kind))
      .sort(
        (left, right) =>
          right.updatedAt.localeCompare(left.updatedAt) ||
          left.title.localeCompare(right.title) ||
          left.id.localeCompare(right.id),
      );
    return { kind: "list", artifacts: artifacts.map(metadataOf) };
  }

  function get(action: Extract<ArtifactsAction, { op: "get" }>): ArtifactsResult {
    const artifact = requireStore().get(action.artifactId);
    if (!artifact) throw new ArtifactsFailure("ARTIFACTS_NOT_FOUND", MESSAGES.notFound);
    const version = action.versionId
      ? artifact.versions.find((candidate) => candidate.id === action.versionId)
      : artifact.versions[artifact.versions.length - 1];
    if (!version) throw new ArtifactsFailure("ARTIFACTS_NOT_FOUND", MESSAGES.notFound);
    return {
      kind: "artifact",
      artifact: metadataOf(artifact),
      version: versionOf(artifact, version),
      versions: artifact.versions.map((candidate) => versionOf(artifact, candidate)),
    };
  }

  /** The kind written to disk, once a new version is checked to keep the item's kind. */
  function storedKindFor(
    action: Extract<ArtifactsAction, { op: "publish" }>,
    existing: StoredArtifact | null | undefined,
  ): StoredArtifact["kind"] {
    if (action.kind === "dashboard" && !parseDashboard(action.content))
      throw new ArtifactsFailure("ARTIFACTS_INVALID", MESSAGES.invalid);
    const stored = action.kind === "dashboard" ? "markdown" : action.kind;
    if (existing && metadataOf(existing).kind !== kindOf(stored, action.content)) {
      throw new ArtifactsFailure(
        "ARTIFACTS_INVALID",
        "An artifact's kind cannot change after its first version.",
      );
    }
    return stored;
  }

  function publish(action: Extract<ArtifactsAction, { op: "publish" }>): ArtifactsResult {
    const host = requireStore();
    const title = action.title;
    if (!title) throw new ArtifactsFailure("ARTIFACTS_INVALID", MESSAGES.invalid);
    if (Buffer.byteLength(action.content, "utf8") > host.limits.maxContentBytes) {
      throw new ArtifactsFailure("ARTIFACTS_LIMIT", MESSAGES.contentLimit);
    }
    const contentHash = sha256(action.content);
    const existing = action.artifactId ? host.get(action.artifactId) : null;
    if (action.artifactId && !existing) {
      throw new ArtifactsFailure("ARTIFACTS_NOT_FOUND", MESSAGES.notFound);
    }
    const storedKind = storedKindFor(action, existing);
    if (existing?.archivedAt) {
      throw new ArtifactsFailure("ARTIFACTS_INVALID", MESSAGES.archived);
    }
    const latest = existing ? existing.versions[existing.versions.length - 1] : undefined;
    if (existing && action.expectedVersionId && latest?.id !== action.expectedVersionId) {
      throw new ArtifactsFailure("ARTIFACTS_CONFLICT", MESSAGES.conflict);
    }
    if (existing && latest && latest.contentHash === contentHash) {
      return {
        kind: "published",
        artifact: metadataOf(existing),
        version: versionOf(existing, latest),
        deduped: true,
      };
    }
    if (!existing && host.list().length >= host.limits.maxArtifacts) {
      throw new ArtifactsFailure("ARTIFACTS_LIMIT", MESSAGES.artifactLimit);
    }
    if (existing && existing.versions.length >= host.limits.maxVersionsPerArtifact) {
      throw new ArtifactsFailure("ARTIFACTS_LIMIT", MESSAGES.versionLimit);
    }

    const timestamp = now().toISOString();
    const version: StoredArtifactVersion = {
      id: createArtifactId(),
      version: (existing ? existing.versions.length : 0) + 1,
      title,
      content: action.content,
      contentHash,
      createdAt: timestamp,
      ...(action.note === undefined ? {} : { note: action.note }),
    };
    const next: StoredArtifact = existing
      ? {
          ...existing,
          title,
          updatedAt: timestamp,
          versions: [...existing.versions, version],
        }
      : {
          id: createArtifactId(),
          kind: storedKind,
          title,
          createdAt: timestamp,
          updatedAt: timestamp,
          archivedAt: null,
          versions: [version],
        };
    host.save(next);
    return {
      kind: "published",
      artifact: metadataOf(next),
      version: versionOf(next, version),
      deduped: false,
    };
  }

  function archive(action: Extract<ArtifactsAction, { op: "archive" }>): ArtifactsResult {
    const host = requireStore();
    const current = host.get(action.artifactId);
    if (!current) throw new ArtifactsFailure("ARTIFACTS_NOT_FOUND", MESSAGES.notFound);
    const archivedAt = action.archived ? (current.archivedAt ?? now().toISOString()) : null;
    if (current.archivedAt === archivedAt) {
      return { kind: "archived", artifact: metadataOf(current) };
    }
    const next: StoredArtifact = {
      ...current,
      archivedAt,
      updatedAt: now().toISOString(),
    };
    host.save(next);
    return { kind: "archived", artifact: metadataOf(next) };
  }

  async function remove(
    action: Extract<ArtifactsAction, { op: "delete" }>,
  ): Promise<ArtifactsResult> {
    if (!requireStore().remove(action.artifactId)) {
      throw new ArtifactsFailure("ARTIFACTS_NOT_FOUND", MESSAGES.notFound);
    }
    await requireStore().removePageData(action.artifactId);
    return { kind: "deleted", artifactId: action.artifactId };
  }

  function requirePage(artifactId: string): StoredArtifact {
    const artifact = requireStore().get(artifactId);
    if (!artifact) throw new ArtifactsFailure("ARTIFACTS_NOT_FOUND", MESSAGES.notFound);
    if (artifact.kind !== "html") {
      throw new ArtifactsFailure("ARTIFACTS_INVALID", MESSAGES.notPage);
    }
    return artifact;
  }

  function readData(artifactId: string): ArtifactsResult {
    requirePage(artifactId);
    const data = requireStore().readPageData(artifactId);
    return {
      kind: "data",
      artifactId,
      entries: [...data].map(([key, value]) => ({ key, value })),
    };
  }

  function changeData(
    action: Extract<ArtifactsAction, { op: "data.set" | "data.remove" }>,
  ): ArtifactsResult {
    const { artifactId, key } = action;
    if (requirePage(artifactId).archivedAt) {
      throw new ArtifactsFailure("ARTIFACTS_INVALID", MESSAGES.archivedData);
    }
    const data = requireStore().readPageData(artifactId);
    if (action.op === "data.remove") {
      if (data.delete(key)) requireStore().writePageData(artifactId, data);
      return { kind: "data_changed", artifactId };
    }
    if (!isJson(action.value)) {
      throw new ArtifactsFailure("ARTIFACTS_INVALID", MESSAGES.valueNotJson);
    }
    data.set(key, action.value);
    let total = 0;
    for (const [name, value] of data) {
      total += Buffer.byteLength(name, "utf8") + Buffer.byteLength(value, "utf8");
    }
    if (
      Buffer.byteLength(action.value, "utf8") > ARTIFACT_PAGE_VALUE_MAX_BYTES ||
      data.size > ARTIFACT_PAGE_DATA_MAX_KEYS ||
      total > ARTIFACT_PAGE_DATA_MAX_BYTES
    ) {
      throw new ArtifactsFailure("ARTIFACTS_LIMIT", MESSAGES.dataLimit);
    }
    requireStore().writePageData(artifactId, data);
    return { kind: "data_changed", artifactId };
  }

  async function execute(
    action: ArtifactsAction,
    authority: ArtifactsAuthority,
  ): Promise<ArtifactsResult> {
    switch (action.op) {
      case "kept.list":
      case "kept.add":
      case "kept.note":
      case "kept.remove":
        return keptResult(action, authority);
      case "list":
        return list(action);
      case "get":
        return get(action);
      case "publish": {
        await fence(authority, action.artifactId);
        return publish(action);
      }
      case "archive": {
        await fence(authority, action.artifactId);
        return archive(action);
      }
      case "delete": {
        await fence(authority, action.artifactId);
        return remove(action);
      }
      case "data.get":
        return readData(action.artifactId);
      case "data.set":
      case "data.remove": {
        await fence(authority, action.artifactId);
        return changeData(action);
      }
    }
  }

  return {
    async handle(input, authority) {
      try {
        await authority.assertDeveloper();
      } catch {
        return deny();
      }
      const parsed = ArtifactsRequestSchema.safeParse(input);
      if (!parsed.success) {
        return { kind: "error", code: "ARTIFACTS_INVALID", message: MESSAGES.invalid };
      }
      const action = parsed.data.action;
      return exclusive(async () => {
        try {
          const result = await execute(action, authority);
          await fence(authority);
          return ArtifactsResultSchema.parse(result);
        } catch (error) {
          return failure(error);
        }
      });
    },
  };
}

function deny(): ArtifactsResult {
  return { kind: "error", code: "ARTIFACTS_DENIED", message: MESSAGES.denied };
}

function failure(error: unknown): ArtifactsResult {
  if (error instanceof ArtifactsFailure) {
    return { kind: "error", code: error.code, message: bound(error.message, MESSAGES.invalid) };
  }
  if (error instanceof ArtifactsStorageError) {
    return {
      kind: "error",
      code: "ARTIFACTS_UNAVAILABLE",
      message: bound(error.message, MESSAGES.unavailable),
    };
  }
  return { kind: "error", code: "ARTIFACTS_UNAVAILABLE", message: MESSAGES.unavailable };
}

function isJson(value: string): boolean {
  try {
    JSON.parse(value);
    return true;
  } catch {
    return false;
  }
}

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function bound(value: string, fallback: string): string {
  const text = value.trim();
  const safe = text.length > 0 ? text : fallback;
  return Array.from(safe).slice(0, MAX_MESSAGE_LENGTH).join("");
}
