import { BRIEF_MAX_BYTES, BriefSchema, emptyBrief, type ProjectBrief } from "./brief";
import { ownedMemoryFile, type JsonSnapshot, type ProjectMemoryClient } from "./storage";

export type { ProjectMemoryClient } from "./storage";
export type MemoryScope = "worktree" | "repository" | "off";
export interface MemoryProvenance {
  sourceWorktree: string;
  authorAgent: string | null;
  savedAt: string;
  basedOnRevision: string | null;
}
export interface BriefSnapshot extends JsonSnapshot<ProjectBrief> {
  scope?: MemoryScope;
  sources?: Record<string, MemoryProvenance>;
  sourceIds?: Record<string, string>;
  repositoryRevision?: string | null;
  scopeRevision?: string | null;
  /** Host identity for revalidation only; never render or attach this absolute path. */
  repositoryRoot?: string | null;
  superseded?: number;
  repositoryError?: string | null;
}
export interface BriefRepository {
  load(): Promise<BriefSnapshot>;
  save(brief: ProjectBrief, expected: BriefSnapshot): Promise<BriefSnapshot>;
  setScope?(scope: MemoryScope, expected: BriefSnapshot): Promise<BriefSnapshot>;
}

export function projectBriefRepository(client: ProjectMemoryClient, cwd: string): BriefRepository {
  return ownedMemoryFile(
    client,
    cwd,
    "project-brief.json",
    BriefSchema,
    emptyBrief,
    BRIEF_MAX_BYTES,
  );
}
