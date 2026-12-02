import type {
  ProjectReviewRequest,
  ProjectReviewResponse,
} from "@getpaseo/protocol/project-review";
import {
  createProjectReviewService,
  type ProjectReviewAccess,
  type ProjectReviewExecution,
  type ProjectReviewScript,
} from "../project-review/index.js";

interface WorkspaceAccess {
  root: string;
  projectId: string;
  workspaceId: string;
  authorize(write?: boolean): Promise<boolean>;
  current(): boolean;
  writeCurrent(): boolean;
}
export interface ProjectReviewScriptPorts {
  declared(workspaceId: string): Promise<readonly ProjectReviewScript[]>;
  launch(input: {
    workspaceId: string;
    scriptName: string;
    admission: { expectedRevision: string; assertCurrent(): void };
  }): Promise<{ executionId?: string }>;
  getExecution(input: {
    workspaceId: string;
    scriptName: string;
    executionId: string;
  }): Promise<ProjectReviewExecution>;
}
export function createProjectReviewSession(deps: {
  authorize(request: ProjectReviewRequest): Promise<WorkspaceAccess | null>;
  scripts: ProjectReviewScriptPorts;
  emit(message: ProjectReviewResponse): void;
}) {
  const service = createProjectReviewService(),
    lifetime = new AbortController();
  const replies = new WeakMap<
    ProjectReviewResponse,
    { access: ProjectReviewAccess; signal: AbortSignal; admitted: boolean }
  >();
  let pending = 0;
  function access(base: WorkspaceAccess): ProjectReviewAccess {
    const current = () => !lifetime.signal.aborted && base.current();
    const check = () => {
      if (!current()) throw new Error("PROJECT_REVIEW_DENIED");
    };
    const execution = (name: string, executionId: string) =>
      deps.scripts.getExecution({ workspaceId: base.workspaceId, scriptName: name, executionId });
    return {
      ...base,
      current,
      scripts: () => deps.scripts.declared(base.workspaceId),
      startScript: async (name, expectedRevision, assertCurrent) => {
        if (!(await base.authorize(true))) throw new Error("PROJECT_REVIEW_DENIED");
        const declared = (await deps.scripts.declared(base.workspaceId)).find(
          (entry) => entry.name === name,
        );
        check();
        assertCurrent();
        if (
          !declared ||
          declared.type !== "script" ||
          declared.revision !== expectedRevision ||
          declared.running
        )
          throw new Error("PROJECT_REVIEW_CHECK_CHANGED");
        const launched = await deps.scripts.launch({
          workspaceId: base.workspaceId,
          scriptName: name,
          admission: {
            expectedRevision,
            assertCurrent: () => {
              check();
              assertCurrent();
              if (!base.writeCurrent()) throw new Error("PROJECT_REVIEW_DENIED");
            },
          },
        });
        check();
        assertCurrent();
        if (!launched.executionId) throw new Error("PROJECT_REVIEW_CHECK_UNAVAILABLE");
        return execution(name, launched.executionId);
      },
      execution: async (name, executionId) => {
        try {
          return await execution(name, executionId);
        } catch (error) {
          if (error instanceof Error && error.message === "WORKSPACE_SCRIPT_EXECUTION_NOT_FOUND")
            return null;
          throw error;
        }
      },
    };
  }
  return {
    async readReceipt(request: Pick<ProjectReviewRequest, "workspaceId" | "cwd">, runId: string) {
      const base = await deps.authorize({
        ...request,
        type: "workspace.project_review.request",
        requestId: "engineering-selected-receipt",
        input: { action: "checkRead", runId },
      });
      if (!base || lifetime.signal.aborted || !base.current())
        throw new Error("PROJECT_REVIEW_DENIED");
      return service.execute(access(base), { action: "checkRead", runId }, lifetime.signal);
    },
    async handle(request: ProjectReviewRequest, requestSignal?: AbortSignal) {
      if (pending >= 4) throw new Error("PROJECT_REVIEW_BUSY");
      const signal = AbortSignal.any([lifetime.signal, ...(requestSignal ? [requestSignal] : [])]);
      pending++;
      try {
        const base = await deps.authorize(request);
        if (!base || signal.aborted || !base.current()) throw new Error("PROJECT_REVIEW_DENIED");
        const bound = access(base);
        const result = await service.execute(bound, request.input, signal);
        const response: ProjectReviewResponse = {
          type: "workspace.project_review.response",
          payload: {
            requestId: request.requestId,
            workspaceId: request.workspaceId,
            cwd: request.cwd,
            result,
          },
        };
        replies.set(response, { access: bound, signal, admitted: false });
        deps.emit(response);
      } finally {
        pending--;
      }
    },
    async authorizeReply(response: ProjectReviewResponse) {
      const proof = replies.get(response);
      if (!proof || proof.admitted || proof.signal.aborted || !proof.access.current()) return false;
      try {
        await service.assertResponseCurrent(proof.access, response.payload.result, proof.signal);
        proof.admitted = !proof.signal.aborted && proof.access.current();
        return proof.admitted;
      } catch {
        replies.delete(response);
        return false;
      }
    },
    consumeReply(response: ProjectReviewResponse) {
      const proof = replies.get(response);
      replies.delete(response);
      return !!proof?.admitted && !proof.signal.aborted && proof.access.current();
    },
    dispose() {
      lifetime.abort();
      service.dispose();
    },
  };
}
