import type { ProjectReviewInput, ProjectReviewResult } from "@getpaseo/protocol/project-review";
export interface ProjectReviewScript {
  name: string;
  type: "script" | "service";
  revision: string;
  running: boolean;
}
export interface ProjectReviewExecution {
  executionId: string;
  terminalId: string | null;
  lifecycle: "running" | "stopped";
  startedAt: number;
  endedAt: number | null;
  exitCode: number | null;
}
/** Inject the existing Session authorization and workspace script owner. No process is constructed here. */
export interface ProjectReviewAccess {
  root: string;
  projectId: string;
  workspaceId: string;
  authorize(write: boolean): Promise<boolean>;
  current(): boolean;
  writeCurrent(): boolean;
  scripts(): Promise<readonly ProjectReviewScript[]>;
  /** Recheck exact definition revision and admission immediately before existing launch. Refuse a running script. */
  startScript(
    name: string,
    expectedRevision: string,
    assertCurrent: () => void,
  ): Promise<ProjectReviewExecution>;
  execution(name: string, executionId: string): Promise<ProjectReviewExecution | null>;
}
export class ProjectReviewError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = "ProjectReviewError";
  }
}
export interface ProjectReviewService {
  execute(
    access: ProjectReviewAccess | null,
    input: ProjectReviewInput,
    signal?: AbortSignal,
  ): Promise<ProjectReviewResult>;
  assertResponseCurrent(
    access: ProjectReviewAccess,
    result: ProjectReviewResult,
    signal?: AbortSignal,
  ): Promise<void>;
  dispose(): void;
}
