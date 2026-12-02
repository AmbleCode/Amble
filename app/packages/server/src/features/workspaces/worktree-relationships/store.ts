import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  WORKTREE_RELATIONSHIPS_MAX_PER_HOST,
  WORKTREE_RELATIONSHIPS_MAX_PER_PROJECT,
  WORKTREE_RELATIONSHIPS_MAX_PROJECTS,
  WORKTREE_RELATIONSHIPS_PROTOCOL_VERSION,
  WorktreeRelationshipSchema,
  type WorktreeRelationship,
} from "@getpaseo/protocol/worktree-relationships";
import { writePrivateFileAtomicSync } from "../../../server/private-files.js";
import { WorktreeRelationshipsFailure, WorktreeRelationshipsStorageError } from "./errors.js";

const MAX_STATE_BYTES = 2 * 1024 * 1024;

const StoredProjectSchema = z
  .object({
    projectId: z.string().min(1).max(200),
    revision: z.string().min(1).max(128),
    relationships: z.array(WorktreeRelationshipSchema).max(WORKTREE_RELATIONSHIPS_MAX_PER_PROJECT),
    updatedAt: z.string().min(1).max(64),
  })
  .strict();

const StoredStateSchema = z
  .object({
    version: z.literal(WORKTREE_RELATIONSHIPS_PROTOCOL_VERSION),
    projects: z.array(StoredProjectSchema).max(WORKTREE_RELATIONSHIPS_MAX_PROJECTS),
  })
  .strict()
  .refine(
    (state) =>
      state.projects.reduce((total, project) => total + project.relationships.length, 0) <=
      WORKTREE_RELATIONSHIPS_MAX_PER_HOST,
    "Relationship storage exceeds the host limit.",
  );

export interface StoredWorktreeRelationshipsProject {
  projectId: string;
  revision: string;
  relationships: WorktreeRelationship[];
  updatedAt: string;
}

export interface WorktreeRelationshipsStoreOptions {
  /** Test-only lower bound. Production always uses 2 MiB. */
  maxStateBytes?: number;
}

/** One host-owned store. Corrupt or oversized state throws and is never replaced. */
export class WorktreeRelationshipsStore {
  private readonly file: string;
  private readonly maxStateBytes: number;
  private projects: StoredWorktreeRelationshipsProject[];

  constructor(hostHome: string, options: WorktreeRelationshipsStoreOptions = {}) {
    this.file = path.join(hostHome, "worktree-relationships", "state.json");
    this.maxStateBytes = options.maxStateBytes ?? MAX_STATE_BYTES;
    this.projects = this.read();
  }

  get(projectId: string): StoredWorktreeRelationshipsProject | null {
    const found = this.projects.find((project) => project.projectId === projectId);
    return found ? cloneProject(found) : null;
  }

  save(project: StoredWorktreeRelationshipsProject): void {
    const parsed = StoredProjectSchema.safeParse(project);
    if (!parsed.success) {
      throw new WorktreeRelationshipsFailure("WORKTREE_RELATIONSHIPS_LIMIT");
    }
    const next = [
      ...this.projects.filter((candidate) => candidate.projectId !== parsed.data.projectId),
      parsed.data,
    ];
    if (
      next.length > WORKTREE_RELATIONSHIPS_MAX_PROJECTS ||
      next.reduce((total, candidate) => total + candidate.relationships.length, 0) >
        WORKTREE_RELATIONSHIPS_MAX_PER_HOST
    ) {
      throw new WorktreeRelationshipsFailure("WORKTREE_RELATIONSHIPS_LIMIT");
    }
    const serialized = JSON.stringify({
      version: WORKTREE_RELATIONSHIPS_PROTOCOL_VERSION,
      projects: next,
    });
    if (Buffer.byteLength(serialized, "utf8") > this.maxStateBytes) {
      throw new WorktreeRelationshipsFailure("WORKTREE_RELATIONSHIPS_LIMIT");
    }
    writePrivateFileAtomicSync(this.file, serialized);
    this.projects = next.map(cloneProject);
  }

  private read(): StoredWorktreeRelationshipsProject[] {
    try {
      if (statSync(this.file).size > this.maxStateBytes) {
        throw new WorktreeRelationshipsStorageError(
          "Workspace relationship storage is too large to load.",
        );
      }
      const raw = JSON.parse(readFileSync(this.file, "utf8")) as unknown;
      return StoredStateSchema.parse(raw).projects.map(cloneProject);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      if (error instanceof WorktreeRelationshipsStorageError) throw error;
      throw new WorktreeRelationshipsStorageError(
        "Workspace relationship storage could not be read. Restore its backup before continuing.",
      );
    }
  }
}

function cloneProject(
  project: StoredWorktreeRelationshipsProject,
): StoredWorktreeRelationshipsProject {
  return {
    projectId: project.projectId,
    revision: project.revision,
    relationships: project.relationships.map((edge) => ({ ...edge })),
    updatedAt: project.updatedAt,
  };
}
