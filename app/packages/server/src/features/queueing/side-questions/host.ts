import type { AgentManager, ManagedAgent } from "../../../server/agent/agent-manager.js";
import type { AgentRunOptions } from "../../../server/agent/agent-sdk-types.js";
import {
  judgeGoal,
  type GoalAdmission,
  type GoalJudgeRequest,
  type GoalJudgeSettings,
} from "../../agent-session/agent-goals/index.js";
import type { SourceWorkerDependencies } from "../../models/remote-models/index.js";
import { SideQuestions } from "./service.js";
import { SuggestedReplies } from "../suggested-replies/index.js";
import { DraftGuesses } from "../draft-guesses/index.js";
import { PromptSuggestions } from "../prompt-suggestions/index.js";
import type { BusyBehaviorStore } from "./preferences.js";

export interface AgentAssistsOptions {
  source?: (principalId?: string) => SourceWorkerDependencies;
  preferences?: BusyBehaviorStore;
  authorizeGoal?: (agent: ManagedAgent, principalId?: string) => Promise<GoalAdmission>;
}

/** Composition over existing agents; never starts or alters the selected reviewer conversation. */
export function createAgentAssists(
  manager: Pick<AgentManager, "getAgent" | "fetchTimeline" | "authorizeAgentMessage">,
  options: AgentAssistsOptions,
) {
  const source = (principalId?: string) => {
    if (!options.source) throw new Error("SIDE_QUESTION_UNAVAILABLE");
    return options.source(principalId);
  };
  const readAssistAgent = (id: string) => {
    const agent = manager.getAgent(id);
    return agent &&
      (agent.lifecycle === "running" || agent.lifecycle === "idle") &&
      !agent.internal &&
      !agent.config.remoteInference &&
      agent.config.model &&
      agent.workspaceId
      ? {
          identity: agent.session,
          provider: agent.provider,
          model: agent.config.model,
          cwd: agent.cwd,
          workspaceId: agent.workspaceId,
        }
      : null;
  };
  const recentAssistRows = async (id: string) =>
    (await manager.fetchTimeline(id, { direction: "tail", limit: 80 })).rows.map((row) => row.item);
  const sideQuestions = new SideQuestions({
    source,
    read: readAssistAgent,
    recent: recentAssistRows,
  });
  const suggestedReplies = new SuggestedReplies({
    source,
    read: readAssistAgent,
    recent: recentAssistRows,
  });
  const draftGuesses = new DraftGuesses({
    source,
    read: readAssistAgent,
    recent: recentAssistRows,
  });
  const promptSuggestions = new PromptSuggestions({
    source,
    read: readAssistAgent,
    // Tool-heavy turns bury messages; read further back so the last exchange is always present.
    recent: async (id) =>
      (await manager.fetchTimeline(id, { direction: "tail", limit: 400 })).rows.map(
        (row) => row.item,
      ),
  });
  const principalId = (callerAgentId?: string, explicit?: string) => {
    if (explicit) return explicit;
    if (!callerAgentId) return undefined;
    const caller = manager.getAgent(callerAgentId);
    if (!caller) throw new Error("SIDE_QUESTION_DENIED");
    if (caller.owner?.kind === "daemon") throw new Error("SIDE_QUESTION_UNAVAILABLE");
    return caller.owner?.kind === "device" ? caller.owner.principalId : undefined;
  };
  const userId = (callerAgentId?: string, explicit?: string) =>
    principalId(callerAgentId, explicit) ?? "local-owner";
  const authority =
    (id: string, callerAgentId?: string, admission?: AgentRunOptions) => async () => {
      admission?.assertCanRun?.();
      await admission?.assertAdmissionCurrent?.();
      if (callerAgentId) await manager.authorizeAgentMessage(callerAgentId, id);
      admission?.assertCanRun?.();
    };
  const sameRuntime = (expected: ManagedAgent, actual: ManagedAgent | null) =>
    actual &&
    actual.session === expected.session &&
    actual.config === expected.config &&
    actual.cwd === expected.cwd &&
    actual.workspaceId === expected.workspaceId &&
    actual.provider === expected.provider;
  const captureJudge = async (
    workerId: string,
    settings: GoalJudgeSettings,
    admission?: AgentRunOptions,
  ) => {
    if (!options.source || !options.authorizeGoal) throw new Error("AGENT_GOAL_JUDGE_UNAVAILABLE");
    const worker = manager.getAgent(workerId),
      reviewer = manager.getAgent(settings.agentId);
    const nativeKey = (agent: typeof worker) =>
      agent?.persistence?.provider && agent.persistence.sessionId
        ? JSON.stringify([agent.persistence.provider, agent.persistence.sessionId])
        : undefined;
    if (
      !worker ||
      !reviewer ||
      worker === reviewer ||
      reviewer.internal ||
      reviewer.config.remoteInference ||
      !worker.workspaceId ||
      reviewer.workspaceId !== worker.workspaceId ||
      reviewer.cwd !== worker.cwd ||
      reviewer.config.model !== settings.model ||
      !nativeKey(worker) ||
      !nativeKey(reviewer) ||
      nativeKey(worker) === nativeKey(reviewer)
    )
      throw new Error("AGENT_GOAL_JUDGE_NOT_INDEPENDENT");
    const workerKey = nativeKey(worker),
      reviewerKey = nativeKey(reviewer);
    const pid =
      admission?.restartPrincipalId ??
      (worker.owner?.kind === "device" ? worker.owner.principalId : undefined);
    const guard = await options.authorizeGoal(reviewer, pid);
    const assertSync = () => {
      admission?.assertCanRun?.();
      guard.assertCanRun?.();
      const currentWorker = manager.getAgent(workerId),
        currentReviewer = manager.getAgent(settings.agentId);
      if (
        !sameRuntime(worker, currentWorker) ||
        !sameRuntime(reviewer, currentReviewer) ||
        currentReviewer?.config.model !== settings.model ||
        nativeKey(currentWorker) !== workerKey ||
        nativeKey(currentReviewer) !== reviewerKey
      )
        throw new Error("AGENT_GOAL_JUDGE_CHANGED");
    };
    const assertCurrent = async () => {
      await admission?.assertAdmissionCurrent?.();
      await guard.assertAdmissionCurrent?.();
      assertSync();
    };
    await assertCurrent();
    return { worker, reviewer, pid, assertSync, assertCurrent };
  };
  return {
    hasBusyPreferences: Boolean(options.preferences),
    close: () => {
      sideQuestions.close();
      suggestedReplies.close();
      draftGuesses.close();
      promptSuggestions.close();
    },
    async suggestReplies(
      agentId: string,
      admission?: AgentRunOptions,
      callerAgentId?: string,
      signal?: AbortSignal,
    ) {
      const pid = principalId(callerAgentId, admission?.restartPrincipalId);
      const target = manager.getAgent(agentId);
      if (!target || !options.authorizeGoal) throw new Error("SUGGESTED_REPLIES_UNAVAILABLE");
      const guard = await options.authorizeGoal(target, pid);
      const original = authority(agentId, callerAgentId, admission);
      const assertCurrent = async () => {
        await original();
        await guard.assertAdmissionCurrent?.();
        guard.assertCanRun?.();
      };
      return suggestedReplies.ask({
        agentId,
        principalId: pid,
        assertCurrent,
        assertCurrentSync: () => {
          admission?.assertCanRun?.();
          guard.assertCanRun?.();
        },
        signal,
      });
    },
    async guessDraft(
      agentId: string,
      draft: string,
      admission?: AgentRunOptions,
      callerAgentId?: string,
      signal?: AbortSignal,
    ) {
      const pid = principalId(callerAgentId, admission?.restartPrincipalId);
      const target = manager.getAgent(agentId);
      if (!target || !options.authorizeGoal) throw new Error("DRAFT_GUESSES_UNAVAILABLE");
      const guard = await options.authorizeGoal(target, pid);
      const original = authority(agentId, callerAgentId, admission);
      const assertCurrent = async () => {
        await original();
        await guard.assertAdmissionCurrent?.();
        guard.assertCanRun?.();
      };
      return draftGuesses.guess({
        agentId,
        draft,
        principalId: pid,
        assertCurrent,
        assertCurrentSync: () => {
          admission?.assertCanRun?.();
          guard.assertCanRun?.();
        },
        signal,
      });
    },
    async suggestPrompt(
      agentId: string,
      admission?: AgentRunOptions,
      callerAgentId?: string,
      signal?: AbortSignal,
    ) {
      const pid = principalId(callerAgentId, admission?.restartPrincipalId);
      const target = manager.getAgent(agentId);
      if (!target || !options.authorizeGoal) throw new Error("PROMPT_SUGGESTIONS_UNAVAILABLE");
      const guard = await options.authorizeGoal(target, pid);
      const original = authority(agentId, callerAgentId, admission);
      const assertCurrent = async () => {
        await original();
        await guard.assertAdmissionCurrent?.();
        guard.assertCanRun?.();
      };
      return promptSuggestions.suggest({
        agentId,
        principalId: pid,
        assertCurrent,
        assertCurrentSync: () => {
          admission?.assertCanRun?.();
          guard.assertCanRun?.();
        },
        signal,
      });
    },
    async ask(
      agentId: string,
      question: string,
      admission?: AgentRunOptions,
      callerAgentId?: string,
      signal?: AbortSignal,
    ) {
      const pid = principalId(callerAgentId, admission?.restartPrincipalId);
      const target = manager.getAgent(agentId);
      if (!target || !options.authorizeGoal) throw new Error("SIDE_QUESTION_UNAVAILABLE");
      const guard = await options.authorizeGoal(target, pid);
      const original = authority(agentId, callerAgentId, admission);
      const assertCurrent = async () => {
        await original();
        await guard.assertAdmissionCurrent?.();
        guard.assertCanRun?.();
      };
      return sideQuestions.ask({
        agentId,
        question,
        principalId: pid,
        assertCurrent,
        assertCurrentSync: () => {
          admission?.assertCanRun?.();
          guard.assertCanRun?.();
        },
        signal,
      });
    },
    async busyDefault(callerAgentId?: string, admission?: AgentRunOptions) {
      return options.preferences?.get(userId(callerAgentId, admission?.restartPrincipalId));
    },
    async setBusy(
      agentId: string,
      behavior: Parameters<BusyBehaviorStore["set"]>[1],
      admission?: AgentRunOptions,
      callerAgentId?: string,
    ) {
      if (!options.preferences) throw new Error("BUSY_BEHAVIOR_UNAVAILABLE");
      await options.preferences.set(
        userId(callerAgentId, admission?.restartPrincipalId),
        behavior,
        authority(agentId, callerAgentId, admission),
      );
    },
    async validateJudge(agentId: string, settings: GoalJudgeSettings, admission?: AgentRunOptions) {
      await captureJudge(agentId, settings, admission);
    },
    async judge(request: GoalJudgeRequest) {
      const captured = await captureJudge(
        request.agentId,
        request.state.independentJudge!,
        request.admission,
      );
      const configured = source(captured.pid);
      const selectedClient = configured.getClient(captured.reviewer.provider);
      const assertSync = () => {
        request.assertCurrent();
        captured.assertSync();
        configured.assertAuthorized();
        if (!selectedClient || configured.getClient(captured.reviewer.provider) !== selectedClient)
          throw new Error("AGENT_GOAL_JUDGE_CHANGED");
      };
      const verdict = await judgeGoal({
        objective: request.state.goal.objective,
        evidence: request.evidence,
        files: request.files,
        cwd: captured.worker.cwd,
        provider: captured.reviewer.provider,
        model: request.state.independentJudge!.model,
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(90_000)]),
        source: configured,
        assertCurrent: async () => {
          await captured.assertCurrent();
          assertSync();
        },
        assertCurrentSync: assertSync,
      });
      return { ...verdict, assertCurrent: assertSync };
    },
  };
}
export type AgentAssists = ReturnType<typeof createAgentAssists>;
