import {
  AgentEngineeringResultSchema,
  type AgentEngineeringRequest,
  type AgentEngineeringResponse,
  type AgentEngineeringResult,
} from "@getpaseo/protocol/agent-engineering";
import {
  createTaskContextService,
  type TaskContextCandidate,
  type TaskContextMetadata,
  type TaskContextScope,
} from "../../agent-session/task-context/index.js";
import {
  createWorkerRetrievalService,
  type RetrievalChannel,
  type WorkerAssignmentPacket,
  type WorkerRetrievalCitation,
  type WorkerRetrievalResult,
} from "../../retrieval/worker-retrieval/index.js";
import type {
  EngineeringRuntimeInput,
  EngineeringRuntimeResult,
} from "../agent-engineering-runtime/index.js";
import type { LessonEvidence } from "../../knowledge-and-memory/project-lessons/index.js";

export interface AgentEngineeringRuntimePort {
  execute(input: EngineeringRuntimeInput): Promise<EngineeringRuntimeResult>;
  assertResponseCurrent(result: EngineeringRuntimeResult): Promise<void>;
  responseCurrent(result: EngineeringRuntimeResult): Promise<boolean>;
  dispose(): void;
}
const isRuntimeResult = (
  result: AgentEngineeringResult | EngineeringRuntimeResult,
): result is EngineeringRuntimeResult =>
  ["run.inspect", "provider.inspect", "provider.diagnose", "progress.inspect"].includes(
    result.action,
  );

export interface EngineeringWorkspaceAccess {
  root: string;
  projectId: string;
  workspaceId: string;
  agentId: string;
  /** Captured original principal, registered placement and retained agent identity. */
  current(): boolean;
  authorize(): Promise<boolean>;
}
export interface AgentEngineeringSessionPorts {
  authorize(request: AgentEngineeringRequest): Promise<EngineeringWorkspaceAccess | null>;
  catalog?(access: EngineeringWorkspaceAccess): Promise<TaskContextCandidate[]>;
  metadata?(access: EngineeringWorkspaceAccess): Promise<TaskContextMetadata[]>;
  readSelected?(access: EngineeringWorkspaceAccess, ids: string[]): Promise<TaskContextCandidate[]>;
  search: Partial<
    Record<
      RetrievalChannel,
      (
        access: EngineeringWorkspaceAccess,
        query: string,
        packet: WorkerAssignmentPacket,
      ) => Promise<WorkerRetrievalCitation[]>
    >
  >;
  validate(
    access: EngineeringWorkspaceAccess,
    results: readonly WorkerRetrievalResult[],
  ): Promise<void>;
  lessons?(
    access: EngineeringWorkspaceAccess,
    request: Extract<AgentEngineeringRequest["input"], { action: "project.lessons" }>["request"],
  ): Promise<Extract<AgentEngineeringResult, { action: "project.lessons" }>["result"]>;
  assertLessonsCurrent?(
    access: EngineeringWorkspaceAccess,
    result: Extract<AgentEngineeringResult, { action: "project.lessons" }>["result"],
  ): Promise<void>;
  selectedEvidence?(
    access: EngineeringWorkspaceAccess,
    selection: { conversationId: string; messageIds: string[] },
  ): Promise<LessonEvidence[]>;
  runtime?(access: EngineeringWorkspaceAccess): AgentEngineeringRuntimePort;
  emit(response: AgentEngineeringResponse): void;
}
const key = (scope: TaskContextScope) =>
  JSON.stringify([scope.projectId, scope.workspaceId, scope.agentId]);

/** Session-owned composition. Authorization is supplied by existing host owners. */
export function createAgentEngineeringSession(ports: AgentEngineeringSessionPorts) {
  const lifetime = new AbortController();
  let pending = 0;
  function createGroup(access: EngineeringWorkspaceAccess) {
    const authorize = async (scope: TaskContextScope) => {
      if (
        lifetime.signal.aborted ||
        key(scope) !== key(access) ||
        !access.current() ||
        !(await access.authorize()) ||
        lifetime.signal.aborted ||
        !access.current()
      )
        throw new Error("AGENT_ENGINEERING_DENIED");
    };
    const context = createTaskContextService({
      authorize,
      ...(ports.catalog ? { catalog: () => ports.catalog!(access) } : {}),
      ...(ports.metadata ? { metadata: () => ports.metadata!(access) } : {}),
      ...(ports.readSelected
        ? { readSelected: (_scope, ids) => ports.readSelected!(access, ids) }
        : {}),
    });
    const search = Object.fromEntries(
      Object.entries(ports.search).map(([channel, operation]) => [
        channel,
        (_scope: TaskContextScope, query: string, packet: WorkerAssignmentPacket) =>
          operation!(access, query, packet),
      ]),
    );
    const retrieval = createWorkerRetrievalService({
      authorize,
      search,
      validate: (_scope, results) => ports.validate(access, results),
    });
    const runtime = ports.runtime?.(access);
    return {
      access,
      authorize,
      context,
      retrieval,
      runtime,
      close() {
        context.close();
        retrieval.close();
        runtime?.dispose();
      },
    };
  }
  type Group = ReturnType<typeof createGroup>;
  const groups = new Map<string, Group>();
  const proofs = new WeakMap<
    AgentEngineeringResponse,
    {
      group: Group;
      signal: AbortSignal;
      validate(): Promise<void>;
      admitted: boolean;
      checking: boolean;
      fingerprint: string;
      responseCurrent(): Promise<boolean>;
    }
  >();
  const fingerprint = (response: AgentEngineeringResponse) => {
    try {
      return JSON.stringify(response);
    } catch {
      return null;
    }
  };
  async function selectedEvidence(
    access: EngineeringWorkspaceAccess,
    selection: { conversationId: string; messageIds: string[] },
  ) {
    if (!ports.selectedEvidence) throw new Error("PROJECT_LESSONS_EVIDENCE_UNAVAILABLE");
    const evidence = await ports.selectedEvidence(access, {
      conversationId: selection.conversationId,
      messageIds: [...selection.messageIds],
    });
    if (
      evidence.length !== selection.messageIds.length ||
      new Set(selection.messageIds).size !== selection.messageIds.length ||
      new Set(evidence.map((item) => item.messageId)).size !== evidence.length ||
      evidence.some(
        (item) =>
          item.projectId !== access.projectId ||
          item.conversationId !== selection.conversationId ||
          !item.messageId ||
          !selection.messageIds.includes(item.messageId),
      )
    )
      throw new Error("PROJECT_LESSONS_EVIDENCE_CHANGED");
    return evidence;
  }
  async function execute(
    group: Group,
    request: AgentEngineeringRequest,
  ): Promise<AgentEngineeringResult | EngineeringRuntimeResult> {
    const scope = {
      projectId: request.projectId,
      workspaceId: request.workspaceId,
      agentId: request.agentId,
    };
    const input = request.input;
    switch (input.action) {
      case "run.inspect":
      case "provider.inspect":
      case "provider.diagnose":
      case "progress.inspect":
        if (!group.runtime) throw new Error("AGENT_ENGINEERING_RUNTIME_UNAVAILABLE");
        return group.runtime.execute(input);
      case "project.evidence":
        return { action: input.action, evidence: await selectedEvidence(group.access, input) };
      case "project.lessons":
        if (!ports.lessons || !ports.assertLessonsCurrent)
          throw new Error("PROJECT_LESSONS_UNAVAILABLE");
        return { action: input.action, result: await ports.lessons(group.access, input.request) };
      case "context.prepare":
        return { action: input.action, plan: await group.context.prepare(scope, input.request) };
      case "context.use":
        return { action: input.action, ...(await group.context.use(scope, input.planId)) };
      case "retrieval.start":
        return { action: input.action, report: await group.retrieval.start(scope, input.packet) };
      case "retrieval.round":
        return {
          action: input.action,
          report: await group.retrieval.round(scope, input.id, input.query, input.channels),
        };
      case "retrieval.finish":
        return {
          action: input.action,
          report: await group.retrieval.finish(scope, input.id, input.unresolved),
        };
    }
  }
  return {
    async handle(request: AgentEngineeringRequest, requestSignal?: AbortSignal) {
      if (lifetime.signal.aborted) throw new Error("AGENT_ENGINEERING_UNAVAILABLE");
      if (pending >= 4) throw new Error("AGENT_ENGINEERING_BUSY");
      const signal = AbortSignal.any([lifetime.signal, ...(requestSignal ? [requestSignal] : [])]);
      pending++;
      try {
        const access = await ports.authorize(request);
        if (
          !access ||
          signal.aborted ||
          !access.current() ||
          !(await access.authorize()) ||
          signal.aborted ||
          !access.current()
        )
          throw new Error("AGENT_ENGINEERING_DENIED");
        const scopeKey = key(request);
        let group = groups.get(scopeKey);
        if (group && !group.access.current()) {
          group.close();
          groups.delete(scopeKey);
          group = undefined;
        }
        if (group && group.access.root !== access.root)
          throw new Error("AGENT_ENGINEERING_SCOPE_CHANGED");
        if (!group) {
          if (groups.size >= 32) throw new Error("AGENT_ENGINEERING_CAPACITY");
          group = createGroup(access);
          groups.set(scopeKey, group);
        }
        await group.authorize(request);
        const produced = await execute(group, request);
        const result = AgentEngineeringResultSchema.parse(produced);
        const runtimeResult = isRuntimeResult(produced) ? produced : null;
        const evidenceSelection =
          request.input.action === "project.evidence"
            ? {
                conversationId: request.input.conversationId,
                messageIds: [...request.input.messageIds],
              }
            : null;
        if (signal.aborted) throw new Error("AGENT_ENGINEERING_DENIED");
        await group.authorize(request);
        const response: AgentEngineeringResponse = {
          type: "workspace.engineering.response",
          payload: {
            requestId: request.requestId,
            projectId: request.projectId,
            workspaceId: request.workspaceId,
            agentId: request.agentId,
            cwd: request.cwd,
            result,
          },
        };
        const bound = group;
        const scope = {
          projectId: request.projectId,
          workspaceId: request.workspaceId,
          agentId: request.agentId,
        };
        const validate = async () => {
          await bound.authorize(scope);
          if (result.action === "context.prepare")
            await bound.context.assertPlanCurrent(scope, result.plan.id);
          else if (result.action === "context.use")
            await bound.context.assertPlanCurrent(scope, result.planId);
          else if (
            result.action === "retrieval.start" ||
            result.action === "retrieval.round" ||
            result.action === "retrieval.finish"
          ) {
            await ports.validate(bound.access, result.report.results);
          } else if (result.action === "project.lessons") {
            if (!ports.assertLessonsCurrent) throw new Error("PROJECT_LESSONS_UNAVAILABLE");
            await ports.assertLessonsCurrent(bound.access, result.result);
          } else if (result.action === "project.evidence") {
            if (
              !evidenceSelection ||
              JSON.stringify(await selectedEvidence(bound.access, evidenceSelection)) !==
                JSON.stringify(result.evidence)
            )
              throw new Error("PROJECT_LESSONS_EVIDENCE_CHANGED");
          } else if (runtimeResult) {
            if (!bound.runtime) throw new Error("AGENT_ENGINEERING_RUNTIME_UNAVAILABLE");
            await bound.runtime.assertResponseCurrent(runtimeResult);
          }
          await bound.authorize(scope);
        };
        proofs.set(response, {
          group,
          signal,
          validate,
          admitted: false,
          checking: false,
          fingerprint: JSON.stringify(response),
          responseCurrent: async () => {
            try {
              return (
                !runtimeResult || (await bound.runtime?.responseCurrent(runtimeResult)) === true
              );
            } catch {
              return false;
            }
          },
        });
        ports.emit(response);
      } finally {
        pending--;
      }
    },
    async authorizeReply(response: AgentEngineeringResponse) {
      const proof = proofs.get(response);
      if (
        !proof ||
        proof.admitted ||
        proof.checking ||
        proof.signal.aborted ||
        !proof.group.access.current()
      )
        return false;
      if (fingerprint(response) !== proof.fingerprint) {
        proofs.delete(response);
        return false;
      }
      proof.checking = true;
      try {
        await proof.validate();
        if (
          proofs.get(response) !== proof ||
          proof.signal.aborted ||
          !proof.group.access.current() ||
          !(await proof.responseCurrent()) ||
          fingerprint(response) !== proof.fingerprint
        ) {
          proofs.delete(response);
          return false;
        }
        proof.admitted = true;
        return true;
      } catch {
        proofs.delete(response);
        return false;
      } finally {
        proof.checking = false;
      }
    },
    async consumeReply(response: AgentEngineeringResponse) {
      const proof = proofs.get(response);
      proofs.delete(response);
      return (
        !!proof?.admitted &&
        !proof.signal.aborted &&
        proof.group.access.current() &&
        (await proof.responseCurrent()) &&
        fingerprint(response) === proof.fingerprint
      );
    },
    /** Native tool output guards may check the same exact result more than once. */
    async responseCurrent(response: AgentEngineeringResponse) {
      const proof = proofs.get(response);
      return (
        !!proof?.admitted &&
        !proof.signal.aborted &&
        proof.group.access.current() &&
        (await proof.responseCurrent()) &&
        fingerprint(response) === proof.fingerprint
      );
    },
    dispose() {
      lifetime.abort();
      for (const group of groups.values()) group.close();
      groups.clear();
    },
  };
}
