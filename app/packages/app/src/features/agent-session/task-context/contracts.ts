export interface TaskContextScope {
  projectId: string;
  workspaceId: string;
  agentId: string;
}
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
  mode: "manual" | "suggested";
  selected: {
    id: string;
    kind: "skill" | "decision";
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
export interface TaskContextClient {
  prepareTaskContext(
    scope: TaskContextScope,
    request: TaskContextRequest,
  ): Promise<TaskContextPlan>;
  useTaskContext(
    scope: TaskContextScope,
    planId: string,
  ): Promise<{ planId: string; text: string; estimatedBytes: number }>;
}
