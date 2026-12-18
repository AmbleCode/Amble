import { readFileSync, statSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  ARTIFACT_HASH_PATTERN,
  ARTIFACT_MAX_ARTIFACTS,
  ARTIFACT_MAX_CONTENT_BYTES,
  ARTIFACT_MAX_VERSIONS,
  ARTIFACT_NOTE_MAX,
  ARTIFACT_PAGE_DATA_MAX_BYTES,
  ARTIFACT_PAGE_DATA_MAX_KEYS,
  ARTIFACT_PAGE_KEY_PATTERN,
  ARTIFACT_PAGE_VALUE_MAX_BYTES,
  ARTIFACT_TITLE_MAX,
  ARTIFACTS_PROTOCOL_VERSION,
  ArtifactKindSchema,
  type ArtifactKind,
} from "@getpaseo/protocol/artifacts";
import { writePrivateFileAtomicSync } from "../../../server/private-files.js";
import { ArtifactsStorageError } from "./errors.js";

const DEFAULT_MAX_STATE_BYTES = 16 * 1024 * 1024;

const StoredVersionSchema = z
  .object({
    id: z.string().min(1).max(200),
    version: z.number().int().min(1).max(ARTIFACT_MAX_VERSIONS),
    title: z.string().min(1).max(ARTIFACT_TITLE_MAX),
    content: z.string().max(ARTIFACT_MAX_CONTENT_BYTES),
    contentHash: z.string().regex(ARTIFACT_HASH_PATTERN),
    createdAt: z.string().min(1).max(64),
    note: z.string().max(ARTIFACT_NOTE_MAX).optional(),
  })
  .strict();

const StoredArtifactSchema = z
  .object({
    id: z.string().min(1).max(200),
    kind: ArtifactKindSchema,
    title: z.string().min(1).max(ARTIFACT_TITLE_MAX),
    createdAt: z.string().min(1).max(64),
    updatedAt: z.string().min(1).max(64),
    archivedAt: z.string().min(1).max(64).nullable(),
    versions: z.array(StoredVersionSchema).min(1),
  })
  .strict();

const StoredStateSchema = z
  .object({
    version: z.literal(ARTIFACTS_PROTOCOL_VERSION),
    artifacts: z.array(StoredArtifactSchema).max(ARTIFACT_MAX_ARTIFACTS),
  })
  .strict();

// One file per page, so saving a tick does not rewrite every document in state.json.
// Entries rather than an object, so a key such as "__proto__" stays an ordinary key.
const StoredPageDataSchema = z
  .object({
    version: z.literal(ARTIFACTS_PROTOCOL_VERSION),
    entries: z
      .array(
        z.tuple([
          z.string().regex(ARTIFACT_PAGE_KEY_PATTERN),
          z.string().max(ARTIFACT_PAGE_VALUE_MAX_BYTES),
        ]),
      )
      .max(ARTIFACT_PAGE_DATA_MAX_KEYS),
  })
  .strict();

export type StoredArtifactVersion = z.infer<typeof StoredVersionSchema>;
export type StoredArtifact = z.infer<typeof StoredArtifactSchema>;

export interface ArtifactsLimits {
  maxArtifacts: number;
  maxVersionsPerArtifact: number;
  maxContentBytes: number;
  maxStateBytes: number;
}

export const DEFAULT_ARTIFACTS_LIMITS: ArtifactsLimits = {
  maxArtifacts: ARTIFACT_MAX_ARTIFACTS,
  maxVersionsPerArtifact: ARTIFACT_MAX_VERSIONS,
  maxContentBytes: ARTIFACT_MAX_CONTENT_BYTES,
  maxStateBytes: DEFAULT_MAX_STATE_BYTES,
};

export interface ArtifactsStoreOptions {
  /** Test-only lower bounds. Production uses the protocol limits. */
  limits?: Partial<ArtifactsLimits>;
}

/**
 * One host-owned store shared by every session. The path is host-derived; no session
 * may point this at a caller-supplied file.
 */
export class ArtifactsStore {
  private readonly file: string;
  readonly limits: ArtifactsLimits;
  private artifacts: StoredArtifact[];

  constructor(hostHome: string, options: ArtifactsStoreOptions = {}) {
    this.file = path.join(hostHome, "artifacts", "state.json");
    this.limits = { ...DEFAULT_ARTIFACTS_LIMITS, ...options.limits };
    this.artifacts = this.read();
  }

  list(): StoredArtifact[] {
    return this.artifacts.map(cloneArtifact);
  }

  get(artifactId: string): StoredArtifact | null {
    const found = this.artifacts.find((artifact) => artifact.id === artifactId);
    return found ? cloneArtifact(found) : null;
  }

  save(artifact: StoredArtifact): void {
    const parsed = StoredArtifactSchema.parse(artifact);
    this.assertWithinLimits(parsed);
    const next = [...this.artifacts.filter((candidate) => candidate.id !== parsed.id), parsed];
    if (next.length > this.limits.maxArtifacts) {
      throw new ArtifactsStorageError(
        "This computer has reached its artifact limit. Delete unused artifacts before publishing.",
      );
    }
    this.persist(next);
  }

  remove(artifactId: string): boolean {
    const next = this.artifacts.filter((artifact) => artifact.id !== artifactId);
    if (next.length === this.artifacts.length) return false;
    this.persist(next);
    return true;
  }

  /** The page's saved values, keyed as the page named them. Each value is JSON text. */
  readPageData(artifactId: string): Map<string, string> {
    const file = this.pageDataFile(artifactId);
    try {
      // JSON escaping can make the file larger than the values it holds.
      if (statSync(file).size > ARTIFACT_PAGE_DATA_MAX_BYTES * 8) {
        throw new ArtifactsStorageError("This page's saved data is too large to load.");
      }
      const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
      return new Map(StoredPageDataSchema.parse(raw).entries);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Map();
      if (error instanceof ArtifactsStorageError) throw error;
      throw new ArtifactsStorageError("This page's saved data could not be read.");
    }
  }

  async removePageData(artifactId: string): Promise<void> {
    await rm(this.pageDataFile(artifactId), { force: true });
  }

  writePageData(artifactId: string, data: ReadonlyMap<string, string>): void {
    const state = { version: ARTIFACTS_PROTOCOL_VERSION, entries: [...data] };
    writePrivateFileAtomicSync(this.pageDataFile(artifactId), JSON.stringify(state));
  }

  /** Named by hash: an artifact id is never used as a path. */
  private pageDataFile(artifactId: string): string {
    const name = createHash("sha256").update(artifactId, "utf8").digest("hex");
    return path.join(path.dirname(this.file), "data", `${name}.json`);
  }

  private assertWithinLimits(artifact: StoredArtifact): void {
    if (artifact.versions.length > this.limits.maxVersionsPerArtifact) {
      throw new ArtifactsStorageError("This artifact has reached its version limit.");
    }
    for (const version of artifact.versions) {
      if (Buffer.byteLength(version.content, "utf8") > this.limits.maxContentBytes) {
        throw new ArtifactsStorageError("This artifact version is too large to save.");
      }
    }
  }

  private read(): StoredArtifact[] {
    try {
      if (statSync(this.file).size > this.limits.maxStateBytes) {
        throw new ArtifactsStorageError("Artifact storage is too large to load.");
      }
      const raw = JSON.parse(readFileSync(this.file, "utf8")) as unknown;
      return StoredStateSchema.parse(raw).artifacts.map(cloneArtifact);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      if (error instanceof ArtifactsStorageError) throw error;
      throw new ArtifactsStorageError(
        "Artifact storage could not be read. Restore its backup before continuing.",
      );
    }
  }

  private persist(artifacts: readonly StoredArtifact[]): void {
    const state = { version: ARTIFACTS_PROTOCOL_VERSION, artifacts } as const;
    const serialized = JSON.stringify(state);
    if (Buffer.byteLength(serialized, "utf8") > this.limits.maxStateBytes) {
      throw new ArtifactsStorageError(
        "Artifact storage is too large to save. Delete unused artifacts or shorten their content.",
      );
    }
    writePrivateFileAtomicSync(this.file, serialized);
    this.artifacts = artifacts.map(cloneArtifact);
  }
}

export function createArtifactId(): string {
  return randomUUID();
}

export function artifactKindOf(value: string): ArtifactKind | null {
  const parsed = ArtifactKindSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function cloneArtifact(artifact: StoredArtifact): StoredArtifact {
  return {
    id: artifact.id,
    kind: artifact.kind,
    title: artifact.title,
    createdAt: artifact.createdAt,
    updatedAt: artifact.updatedAt,
    archivedAt: artifact.archivedAt,
    versions: artifact.versions.map((version) => ({
      id: version.id,
      version: version.version,
      title: version.title,
      content: version.content,
      contentHash: version.contentHash,
      createdAt: version.createdAt,
      ...(version.note === undefined ? {} : { note: version.note }),
    })),
  };
}
