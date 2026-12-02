import type { TaskContextScope } from "../../agent-session/task-context/index.js";
export type RetrievalChannel = "lexical" | "knowledge" | "semantic";
export interface WorkerAssignmentPacket {
  objective: string;
  ownedArea: string;
  knownFiles: string[];
  decisions: string[];
  evidenceNeeded: string[];
}
export interface WorkerRetrievalCitation {
  path: string;
  line: number;
  endLine?: number;
  revision: string;
  text: string;
}
export interface WorkerRetrievalResult extends WorkerRetrievalCitation {
  channel: RetrievalChannel;
}
export interface WorkerRetrievalReport {
  id: string;
  scope: TaskContextScope;
  packet: WorkerAssignmentPacket;
  rounds: { query: string; channels: RetrievalChannel[]; found: number }[];
  results: WorkerRetrievalResult[];
  missingDependencies: { requirement: string; reason: string }[];
  limitReached: boolean;
  limits: { rounds: number; results: number; bytes: number };
}
export interface WorkerRetrievalPort {
  authorize(scope: TaskContextScope): void | Promise<void>;
  /** These ports wrap existing current-authority search owners. Omit unavailable ports. */
  search: Partial<
    Record<
      RetrievalChannel,
      (
        scope: TaskContextScope,
        query: string,
        packet: WorkerAssignmentPacket,
      ) => Promise<WorkerRetrievalCitation[]>
    >
  >;
  /** Reread/resolve exact citations and revision through their original authorized owners. */
  validate(scope: TaskContextScope, results: readonly WorkerRetrievalResult[]): Promise<void>;
}
export class WorkerRetrievalDependencyError extends Error {
  readonly requirement: string;
  readonly reason: string;
  constructor(
    readonly code:
      | "memory_off"
      | "memory_unavailable"
      | "repository_unavailable"
      | "source_unavailable"
      | "semantic_unavailable",
    selectedPath?: string,
  ) {
    super("WORKER_RETRIEVAL_DEPENDENCY_UNAVAILABLE");
    const labels = {
      memory_off: [
        "Selected Memory and Knowledge",
        "Memory recall is off or blocked for this assignment. Review the current Memory scope and conversation setting.",
      ],
      memory_unavailable: [
        "Current Memory selection",
        "The Memory selection or local scope setting could not be read. Check current project access and reload it.",
      ],
      repository_unavailable: [
        "Canonical repository Memory owner",
        "Repository-scoped Knowledge requires the canonical repository owner. The current host cannot resolve it; worktree context was not substituted.",
      ],
      source_unavailable: [
        "Selected Knowledge source",
        "The selected source could not be read under current access. Restore that source or explicitly select another document in Knowledge.",
      ],
      semantic_unavailable: [
        "Enabled semantic search",
        "Semantic search is not available for this assignment. Use lexical discovery or enable indexing explicitly in its existing settings.",
      ],
    } as const;
    const path =
      selectedPath &&
      selectedPath.length <= 500 &&
      !/[\\:]/u.test(selectedPath) &&
      !Array.from(selectedPath).some((character) => {
        const codePoint = character.charCodeAt(0);
        return codePoint <= 31 || codePoint === 127;
      }) &&
      selectedPath.split("/").every((part) => part && part !== "." && part !== "..")
        ? selectedPath
        : null;
    this.requirement =
      code === "source_unavailable" && path
        ? `Selected Knowledge source: ${path}`
        : labels[code][0];
    this.reason = labels[code][1];
  }
}
