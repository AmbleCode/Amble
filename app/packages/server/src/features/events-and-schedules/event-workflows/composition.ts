import { createHash } from "node:crypto";
import { resolve } from "node:path";
import type { Logger } from "pino";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import type { AgentStorage } from "../../../server/agent/agent-storage.js";
import type { AgentRunOptions } from "../../../server/agent/agent-sdk-types.js";
import { startCreatedAgentInitialPrompt } from "../../../server/agent/agent-prompt.js";
import type { WorkspaceRegistry } from "../../../server/workspace-registry.js";
import type { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import type { SessionDelivery } from "../../../server/session/owned-subscriptions/index.js";
import type { SessionInboundMessage, AgentSnapshotPayload } from "@amble/protocol/messages";
import {
  discoverProjectScripts,
  selectDefaultProjectScripts,
} from "../../knowledge-and-memory/project-scripts/index.js";
import type { ResponsibilityScope } from "../event-responsibilities/index.js";
import { getScriptConfigs, readAmbleConfig } from "../../../utils/worktree.js";
import { createWorkflowPersistence } from "./persistence.js";
import { reviewedConversationConfiguration } from "./configuration.js";
import { WorkflowError, type WorkflowPorts } from "./service.js";
type CreateAgentRequestMessage = Extract<SessionInboundMessage, { type: "create_agent_request" }>;
export interface WorkflowCompositionPorts {
  actorId: string;
  scope: ResponsibilityScope;
  delivery: Pick<SessionDelivery, "currentSource" | "requestSignal" | "request">;
  eventResponsibilityGrant(scope: ResponsibilityScope): boolean;
  admitLockedHostPrompt(): boolean;
  agentManager: AgentManager;
  agentStorage: Pick<AgentStorage, "get">;
  workspaceRegistry: Pick<WorkspaceRegistry, "get">;
  daemonConfigStore: Pick<DaemonConfigStore, "get">;
  assertRemoteCreateAdmission(provider: string, workspaceId: string): Promise<void>;
  ambleHome: string;
  sessionLogger: Logger;
  createSessionAgent(
    request: CreateAgentRequestMessage,
    agentId?: string,
    onReady?: (agent: AgentSnapshotPayload) => Promise<void>,
    unattended?: boolean,
    admissionFence?: { assertCurrent(): Promise<void>; assertLive(): void },
  ): Promise<AgentSnapshotPayload>;
  createSessionAgentAuthority(provider: string, workspaceId: string): AgentRunOptions;
}
export function createEventWorkflowPorts(options: WorkflowCompositionPorts): Omit<
  WorkflowPorts,
  "actorId" | "scope" | "claim" | "assertCurrent"
> & {
  assertAdmission(): Promise<void>;
} {
  const { actorId, scope } = options;
  const source = options.delivery.currentSource;
  const sourceSignal = options.delivery.requestSignal;
  if (!source) throw new WorkflowError("unavailable");
  const assertAdmission = async () => {
    if (sourceSignal.aborted || !options.eventResponsibilityGrant(scope))
      throw new WorkflowError("denied");
    options.admitLockedHostPrompt();
    if (approvedCwd) await refreshScriptConfig(approvedCwd);
    if (sourceSignal.aborted || !options.eventResponsibilityGrant(scope))
      throw new WorkflowError("denied");
  };
  let approvedCwd: string | undefined;
  // Project config is read asynchronously. Every admission refreshes this snapshot, so the
  // synchronous run-time checks compare against the latest admitted script configuration.
  let scriptConfig: Awaited<ReturnType<typeof readAmbleConfig>> | undefined;
  const refreshScriptConfig = async (cwd: string) => {
    const saved = await readAmbleConfig(cwd);
    if (!saved.ok) {
      scriptConfig = saved;
      return;
    }
    const allowPreview = !Object.values(saved.config?.scripts ?? {}).some(
      (entry) => entry.type === "service",
    );
    const discovered = selectDefaultProjectScripts(discoverProjectScripts(cwd, { allowPreview }));
    scriptConfig =
      Object.keys(discovered).length === 0
        ? saved
        : {
            ok: true,
            config: { ...saved.config, scripts: { ...discovered, ...saved.config?.scripts } },
          };
  };
  const liveConfiguration = (conversationId: string) => {
    const agent = options.agentManager.getAgent(conversationId);
    if (
      !agent ||
      agent.workspaceId !== scope.workspaceId ||
      !approvedCwd ||
      resolve(agent.cwd) !== approvedCwd
    )
      throw new WorkflowError("denied");
    const scriptSource = scriptConfig;
    if (!scriptSource?.ok) throw new WorkflowError("unavailable");
    const script = getScriptConfigs(scriptSource.config).get(scope.scriptName);
    if (!script) throw new WorkflowError("unavailable");
    return reviewedConversationConfiguration(
      agent.config,
      options.daemonConfigStore.get().providers?.[agent.provider],
      script,
    );
  };
  const configuration = async (conversationId: string) => {
    await assertAdmission();
    await assertAdmission();
    const agent = options.agentManager.getAgent(conversationId);
    if (!agent || agent.workspaceId !== scope.workspaceId) throw new WorkflowError("unavailable");
    const workspace = await options.workspaceRegistry.get(scope.workspaceId);
    await assertAdmission();
    if (
      !workspace ||
      workspace.projectId !== scope.projectId ||
      resolve(workspace.cwd) !== resolve(agent.cwd)
    )
      throw new WorkflowError("denied");
    approvedCwd = resolve(workspace.cwd);
    await options.assertRemoteCreateAdmission(agent.provider, scope.workspaceId);
    await assertAdmission();
    const current = options.agentManager.getAgent(conversationId);
    if (!current || current.workspaceId !== scope.workspaceId || current.config !== agent.config)
      throw new WorkflowError("denied");
    return liveConfiguration(conversationId);
  };
  const key = createHash("sha256")
    .update(JSON.stringify([actorId, scope.projectId, scope.workspaceId, scope.scriptName]))
    .digest("hex");
  return {
    assertAdmission,
    configuration,
    persistence: createWorkflowPersistence(
      resolve(options.ambleHome, "event-workflows", `${key}.json`),
    ),
    create: async (reviewed, result, assertCurrent, assertLive) => {
      const current = await configuration(reviewed.conversationId);
      if (current.hash !== reviewed.configHash) throw new WorkflowError("review_required");
      const reference = options.agentManager.getAgent(reviewed.conversationId);
      if (!reference) throw new WorkflowError("unavailable");
      if (
        options.agentManager.getAgent(result.agentId) ||
        (await options.agentStorage.get(result.agentId))
      )
        throw new WorkflowError("unknown");
      await assertAdmission();
      const request: CreateAgentRequestMessage = {
        type: "create_agent_request",
        requestId: result.requestIdentity,
        workspaceId: scope.workspaceId,
        config: {
          provider: reference.config.provider,
          cwd: reference.config.cwd,
          model: reference.config.model,
          modeId: reference.config.modeId,
          thinkingOptionId: reference.config.thinkingOptionId,
          providerOptions: reference.config.providerOptions,
          toolPolicy: reference.config.toolPolicy,
          systemPrompt: reference.config.systemPrompt,
          title: "Review script failure",
        },
        labels: {
          "amble.eventWorkflow": result.requestIdentity,
          "amble.eventProposal": result.proposalId,
        },
      };
      await assertAdmission();
      await options.delivery.request(source, request, async () => {
        await assertAdmission();
        await options.createSessionAgent(
          request,
          result.agentId,
          async () => {
            await assertCurrent();
          },
          options.admitLockedHostPrompt(),
          {
            assertCurrent,
            assertLive: () => {
              assertLive();
              if (
                sourceSignal.aborted ||
                liveConfiguration(reviewed.conversationId).hash !== reviewed.configHash
              )
                throw new WorkflowError("denied");
            },
          },
        );
      });
    },
    find: async (result) => {
      await assertAdmission();
      const agent =
        options.agentManager.getAgent(result.agentId) ??
        (await options.agentStorage.get(result.agentId));
      await assertAdmission();
      if (!agent) return "absent";
      if (
        agent.workspaceId !== scope.workspaceId ||
        agent.labels?.["amble.eventWorkflow"] !== result.requestIdentity ||
        agent.labels?.["amble.eventProposal"] !== result.proposalId
      )
        throw new WorkflowError("denied");
      await assertAdmission();
      const live = options.agentManager.getAgent(result.agentId);
      if (!live) return "admitted";
      const started = (await options.agentManager.getTimeline(result.agentId)).some(
        (item) => item.type === "user_message" && item.clientMessageId === result.requestIdentity,
      );
      return started ? "started" : "admitted";
    },
    persistLimits: async (agentId, limits, assertCurrent) => {
      await assertCurrent();
      await options.agentManager.setTaskBudget(agentId, limits, assertCurrent);
      await assertCurrent();
    },
    start: async (agentId, prompt, requestIdentity, assertCurrent, assertLive) => {
      await assertCurrent();
      const journal = createWorkflowPersistence(
        resolve(options.ambleHome, "event-workflows", `${key}.json`),
      ).load();
      const reviewed = journal?.reviewed;
      if (!reviewed) throw new WorkflowError("review_required");
      const agent = options.agentManager.getAgent(agentId);
      if (
        !agent ||
        agent.workspaceId !== scope.workspaceId ||
        agent.labels["amble.eventWorkflow"] !== requestIdentity
      )
        throw new WorkflowError("denied");
      await startCreatedAgentInitialPrompt({
        agentStorage: options.agentStorage,
        agentManager: options.agentManager,
        agentId,
        prompt,
        logger: options.sessionLogger,
        runOptions: {
          ...options.createSessionAgentAuthority(agent.provider, scope.workspaceId),
          clientMessageId: requestIdentity,
          assertAdmissionCurrent: assertCurrent,
          assertCanRun: () => {
            assertLive();
            if (sourceSignal.aborted) throw new WorkflowError("denied");
            if (liveConfiguration(reviewed.conversationId).hash !== reviewed.configHash)
              throw new WorkflowError("review_required");
            if (!options.eventResponsibilityGrant(scope)) throw new WorkflowError("denied");
            options.admitLockedHostPrompt();
          },
          assertRemoteExecutionAuthority: async () => {
            await assertCurrent();
            await options.assertRemoteCreateAdmission(agent.provider, scope.workspaceId);
            await assertCurrent();
          },
        },
      });
      await assertCurrent();
    },
  };
}
