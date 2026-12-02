export interface TaskContextScope {
  projectId: string;
  workspaceId: string;
  agentId: string;
}
export interface TaskContextCandidate {
  id: string;
  kind: "skill" | "decision";
  title: string;
  description: string;
  revision: string;
  scope: string;
  content: string;
  manualOnly?: boolean;
  unavailable?: string;
}
export type TaskContextMetadata = Omit<TaskContextCandidate, "content">;
export interface TaskContextRequest {
  objective: string;
  selectedIds: string[];
  excludedIds: string[];
  mode: "manual" | "suggested";
  maxBytes?: number;
}
export interface TaskContextPlan {
  id: string;
  scope: TaskContextScope;
  objective: string;
  mode: TaskContextRequest["mode"];
  selected: {
    id: string;
    kind: TaskContextCandidate["kind"];
    title: string;
    revision: string;
    scope: string;
    reason: string;
    bytes: number;
  }[];
  excluded: { id: string; reason: string }[];
  available: { id: string; title: string; revision: string; scope: string; reason: string }[];
  maxBytes: number;
  estimatedBytes: number;
  createdAt: string;
}
export interface TaskContextPort {
  /** Must resolve live retained agent/project and current principal on every call. */
  authorize(scope: TaskContextScope): void | Promise<void>;
  /** Only existing authorized catalog/Memory owners supply candidates; never client text. */
  catalog?(scope: TaskContextScope): Promise<TaskContextCandidate[]>;
  /** Production catalogs list metadata first and resolve only the chosen bodies. */
  metadata?(scope: TaskContextScope): Promise<TaskContextMetadata[]>;
  readSelected?(scope: TaskContextScope, ids: string[]): Promise<TaskContextCandidate[]>;
  now?: () => Date;
}
