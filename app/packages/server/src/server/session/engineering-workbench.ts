import { createHash } from "node:crypto";
import { basename, join, resolve } from "node:path";
import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import { DEPENDENCY_ALERTS_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import { createDependencyAlertsSession } from "../../features/diagnostics/dependency-alerts/index.js";
import {
  createAgentEngineeringSession,
  type EngineeringWorkspaceAccess,
} from "../../features/agent-learning/agent-engineering-session/index.js";
import { createAgentEngineeringSources } from "../../features/agent-learning/agent-engineering-sources/index.js";
import {
  createAgentEngineeringRuntime,
  createEngineeringObservedSource,
} from "../../features/agent-learning/agent-engineering-runtime/index.js";
import {
  createAgentEngineeringLearning,
  createProjectSkillEffectivenessSession,
  type LearningProjectAccess,
} from "../../features/agent-learning/agent-engineering-learning/index.js";
import { createAgentEngineeringLearningSources } from "../../features/agent-learning/agent-engineering-learning-sources/index.js";
import { createToolDiagnosticsSessionHandler } from "../../features/diagnostics/tool-connection-diagnostics/index.js";
import type { ToolConnectionLaunch } from "../../features/diagnostics/tool-connection-diagnostics/index.js";
import type { NativeMcpBinding } from "../../features/diagnostics/tool-connection-diagnostics/index.js";
import { readProjectReviewSource } from "../../features/review/project-review/index.js";
import type { createProjectReviewSession } from "../../features/review/project-review-session/index.js";
import type { SemanticSearchToolPort } from "../../features/retrieval/semantic-search/index.js";
import { resolveCatalogProject } from "../orchestration-skills/index.js";
import { getCheckoutSnapshotFacts } from "../../utils/checkout-git.js";
import { getGitCommonDir } from "../../utils/worktree.js";
import { createGitHubDependencyAlertsReader } from "../../integrations/github/index.js";
import type { AgentManager, ManagedAgent } from "../agent/agent-manager.js";
import type { AgentStorage } from "../agent/agent-storage.js";
import type { DaemonConfigStore } from "../daemon-config-store.js";
import type { OrchestrationSkills } from "../orchestration-skills/index.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../workspace-registry.js";

export interface OwnerWorkspaceAccess {
  root: string;
  projectId: string;
  workspaceId: string;
  current(): boolean;
  writeCurrent(): boolean;
  authorize(write?: boolean): Promise<boolean>;
}

/**
 * Optional AgentManager hooks for saved-connection and native MCP diagnostics. They are not part of
 * every AgentManager build; without them tool diagnostics report the connection as unavailable.
 */
interface ToolConnectionHooks {
  getToolConnectionLaunch?(agentId: string, name: string): ToolConnectionLaunch | undefined;
  getNativeMcpConnection?(agentId: string, name: string): NativeMcpBinding | null | undefined;
}

export interface EngineeringWorkbenchContext {
  agentManager: AgentManager;
  agentStorage: AgentStorage;
  workspaceRegistry: WorkspaceRegistry;
  projectRegistry: ProjectRegistry;
  daemonConfigStore: DaemonConfigStore;
  serverId: string | undefined;
  orchestrationSkills: OrchestrationSkills | undefined;
  semantic: SemanticSearchToolPort | undefined;
  sourceObservation:
    | Pick<import("../file-observer/index.js").FileObserver, "subscribe">
    | undefined;
  requestSignal(): AbortSignal | undefined;
  currentSource(): object | undefined;
  isCleanedUp(): boolean;
  /** Owner authority for the session, rechecked at every boundary. */
  allowsOwner(): boolean;
  ownerWorkspaceAccess(input: {
    workspaceId: string;
    cwd: string;
  }): Promise<OwnerWorkspaceAccess | null>;
  engineeringProjectAccess(projectId: string): Promise<LearningProjectAccess | null>;
  projectReview(): ReturnType<typeof createProjectReviewSession> | undefined;
  emit(message: SessionOutboundMessage): void;
}

interface EngineeringError {
  type: string;
  requestId: string;
}

/** Engineering, dependency alerts, skill effectiveness and tool diagnostics for one session. */
export class EngineeringWorkbench {
  private toolDiagnosticsSession?: ReturnType<typeof createToolDiagnosticsSessionHandler>;
  private dependencyAlertsSession?: ReturnType<typeof createDependencyAlertsSession>;
  private agentEngineeringSession?: ReturnType<typeof createAgentEngineeringSession>;
  private skillEffectivenessSession?: ReturnType<typeof createProjectSkillEffectivenessSession>;
  private readonly engineeringRuntimes = new Map<
    string,
    { access: LearningProjectAccess; runtime: ReturnType<typeof createAgentEngineeringRuntime> }
  >();
  private readonly engineeringLearning = new WeakMap<
    LearningProjectAccess,
    ReturnType<typeof createAgentEngineeringLearning>
  >();
  private readonly engineeringLifetime = new AbortController();
  /** Replies awaiting their final authorization; a request settles only after they deliver. */
  private readonly pendingReplies = new Set<Promise<void>>();
  private readonly engineeringObservationSettlements = new Set<Promise<void>>();
  private engineeringDiagnosticSelection?: {
    agentId: string;
    serverName: string;
    session: object;
    registryRevision: string;
  };

  constructor(private readonly ctx: EngineeringWorkbenchContext) {}

  dispatch(msg: SessionInboundMessage, source?: object): Promise<void> | undefined {
    const handled =
      this.dispatchToolDiagnostics(msg, source) ??
      this.dispatchDependencyAlerts(msg) ??
      this.dispatchSkillEffectiveness(msg) ??
      this.dispatchAgentEngineering(msg);
    return handled?.then(async () => {
      await Promise.allSettled(this.pendingReplies);
      return undefined;
    });
  }

  /** Registry or scope changed: running diagnostics and the engineering selection are stale. */
  invalidate(): void {
    this.toolDiagnosticsSession?.invalidate();
    this.engineeringDiagnosticSelection = undefined;
  }

  async dispose(): Promise<void> {
    this.toolDiagnosticsSession?.dispose();
    this.dependencyAlertsSession?.dispose();
    this.agentEngineeringSession?.dispose();
    this.skillEffectivenessSession?.dispose();
    this.engineeringLifetime.abort();
    for (const item of this.engineeringRuntimes.values()) item.runtime.dispose();
    this.engineeringRuntimes.clear();
    await Promise.allSettled(this.engineeringObservationSettlements);
  }

  /** Non-null for tool diagnostics replies that must be filtered by the diagnostics session. */
  allowsOutput(message: SessionOutboundMessage): boolean {
    return !message.type.startsWith("tool.diagnostics.")
      ? true
      : (this.toolDiagnosticsSession?.allowsOutput(message) ?? false);
  }

  /** Final one-shot check immediately before delivery of a workbench reply. */
  /** A reply is consumed once; a session whose check reads the timeline answers asynchronously. */
  async consumeReply(message: SessionOutboundMessage): Promise<boolean> {
    if (message.type === "tool.diagnostics.native.response")
      return this.toolDiagnosticsSession?.consumeNativeReply(message) ?? false;
    if (message.type === "workspace.dependency_alerts.response")
      return this.dependencyAlertsSession?.consumeReply(message) ?? false;
    if (message.type === "workspace.engineering.response")
      return (await this.agentEngineeringSession?.consumeReply(message)) ?? false;
    if (message.type === "project.skill_effectiveness.response")
      return (await this.skillEffectivenessSession?.consumeReply(message)) ?? false;
    return true;
  }

  /** Emits a reply once its authority is re-verified; async authorize runs before consumption. */
  private emitGuarded(
    message: SessionOutboundMessage,
    authorize?: () => Promise<boolean> | undefined,
  ): void {
    if (!this.allowsOutput(message)) return;
    const check = authorize?.();
    if (!check) {
      void this.consumeReply(message).then((consumed) => {
        if (consumed && !this.ctx.isCleanedUp()) this.ctx.emit(message);
        return undefined;
      });
      return;
    }
    const delivery = check.then(
      async (allowed) => {
        if (allowed && !this.ctx.isCleanedUp() && (await this.consumeReply(message)))
          this.ctx.emit(message);
        return undefined;
      },
      () => undefined,
    );
    this.pendingReplies.add(delivery);
    void delivery.finally(() => this.pendingReplies.delete(delivery));
  }

  private engineeringError(msg: EngineeringError, error: unknown): void {
    const value = error instanceof Error ? error.message : "";
    const code =
      /^(?:AGENT_ENGINEERING|TASK_CONTEXT|WORKER_RETRIEVAL|PROJECT_LESSONS|SKILL_EFFECTIVENESS|CONFIGURATION_PREFLIGHT)_[A-Z_]{1,80}$/.test(
        value,
      )
        ? value
        : "AGENT_ENGINEERING_UNAVAILABLE";
    this.ctx.emit({
      type: "rpc_error",
      payload: { requestId: msg.requestId, requestType: msg.type, code, error: code },
    });
  }

  private async engineeringAgent(
    scope: { agentId: string; workspaceId: string; cwd: string },
    current: () => boolean,
  ): Promise<ManagedAgent | null> {
    const preloadCurrent = () =>
      !this.ctx.isCleanedUp() && !this.engineeringLifetime.signal.aborted && current();
    if (!preloadCurrent()) return null;
    let agent = this.ctx.agentManager.getAgent(scope.agentId);
    if (!agent) {
      const stored = await this.ctx.agentStorage.get(scope.agentId);
      if (
        !preloadCurrent() ||
        !stored ||
        stored.workspaceId !== scope.workspaceId ||
        stored.cwd !== scope.cwd
      )
        return null;
      // A cached transcript need not have registered metadata. This registers inert history
      // without provider discovery, connection or execution.
      agent = await this.ctx.agentManager.loadStoredAgentHistory(scope.agentId);
    }
    return preloadCurrent() &&
      agent.id === scope.agentId &&
      agent.workspaceId === scope.workspaceId &&
      agent.cwd === scope.cwd
      ? agent
      : null;
  }

  private dispatchAgentEngineering(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type !== "workspace.engineering.request") return undefined;
    const ctx = this.ctx;
    if (!ctx.orchestrationSkills) {
      ctx.emit({
        type: "rpc_error",
        payload: {
          requestId: msg.requestId,
          requestType: msg.type,
          code: "AGENT_ENGINEERING_UNAVAILABLE",
          error: "AGENT_ENGINEERING_UNAVAILABLE",
        },
      });
      return Promise.resolve();
    }
    if (!this.agentEngineeringSession) {
      const semantic = ctx.semantic;
      const sources = createAgentEngineeringSources({
        skills: ctx.orchestrationSkills,
        resolveProject: (projectId) => resolveCatalogProject(ctx.projectRegistry, projectId),
        canReadCatalog: (access) => access.current() && ctx.allowsOwner(),
        // The enclosing admission retains Owner authority. Narrower callers are not admitted.
        readPolicy: () => undefined,
        ...(semantic
          ? {
              semantic: {
                service: semantic.service,
                resolveAccess: async (access: EngineeringWorkspaceAccess) => {
                  if (!access.current() || !(await access.authorize())) return null;
                  const source = await semantic.resolveAccess(access.agentId);
                  return access.current() &&
                    source?.projectId === access.projectId &&
                    resolve(source.root) === resolve(access.root)
                    ? source
                    : null;
                },
              },
            }
          : {}),
      });
      this.agentEngineeringSession = createAgentEngineeringSession({
        ...sources,
        runtime: (access) => this.engineeringRuntime(access),
        lessons: (access, request) =>
          this.engineeringLearningService(access).lessons.execute(
            { projectId: access.projectId, actor: "owner", authorize: () => access.authorize() },
            request,
          ),
        assertLessonsCurrent: (access, result) =>
          this.engineeringLearningService(access).lessons.assertResponseCurrent(
            { projectId: access.projectId, actor: "owner", authorize: () => access.authorize() },
            result,
          ),
        selectedEvidence: async (access, request) => {
          const service = this.engineeringLearningService(access);
          const refs = await Promise.all(
            request.messageIds.map((id) =>
              service.selectedEvidence(access.projectId, {
                id,
                projectId: access.projectId,
                conversationId: request.conversationId,
                messageId: id,
                provider: null,
                revision: "selected",
                sourceRevision: null,
                resultRevision: null,
                kind: "assistant-message",
              }),
            ),
          );
          return refs.filter((row): row is NonNullable<typeof row> => !!row);
        },
        authorize: async (request) => {
          const requestSignal = ctx.requestSignal();
          const base = await ctx.ownerWorkspaceAccess(request);
          if (!base || base.projectId !== request.projectId) return null;
          const agent = await this.engineeringAgent(
            request,
            () => base.current() && !requestSignal?.aborted,
          );
          if (!agent) return null;
          const session = agent.session;
          const config = agent.config;
          const current = () => {
            const live = ctx.agentManager.getAgent(request.agentId);
            return (
              !ctx.isCleanedUp() &&
              base.current() &&
              !!live &&
              live.session === session &&
              live.config === config &&
              live.workspaceId === request.workspaceId &&
              live.cwd === request.cwd
            );
          };
          if (!current()) return null;
          return {
            ...base,
            agentId: request.agentId,
            current,
            authorize: async (write = false) =>
              current() && (await base.authorize(write)) && current(),
          };
        },
        emit: (response) =>
          this.emitGuarded(response, () => this.agentEngineeringSession?.authorizeReply(response)),
      });
    }
    return this.agentEngineeringSession
      .handle(msg, ctx.requestSignal())
      .catch((error: unknown) => this.engineeringError(msg, error));
  }

  private dispatchSkillEffectiveness(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type !== "project.skill_effectiveness.request") return undefined;
    this.skillEffectivenessSession ??= createProjectSkillEffectivenessSession({
      authorize: (request) => this.ctx.engineeringProjectAccess(request.projectId),
      service: (access) => this.engineeringLearningService(access).effectiveness,
      emit: (response) =>
        this.emitGuarded(response, () => this.skillEffectivenessSession?.authorizeReply(response)),
    });
    return this.skillEffectivenessSession
      .handle(msg, this.ctx.requestSignal())
      .catch((error: unknown) => this.engineeringError(msg, error));
  }

  private dispatchDependencyAlerts(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type !== "workspace.dependency_alerts.request") return undefined;
    this.dependencyAlertsSession ??= createDependencyAlertsSession({
      reader: createGitHubDependencyAlertsReader(),
      authorize: async (request) => {
        const access = await this.ctx.ownerWorkspaceAccess(request);
        return (
          access && {
            cwd: request.cwd,
            current: access.current,
            authorize: () => access.authorize(false),
          }
        );
      },
      emit: (message) => this.emitGuarded(message),
    });
    return this.dependencyAlertsSession
      .handle(msg, this.ctx.requestSignal())
      .catch((error: unknown) => {
        const value = error instanceof Error ? error.message : "";
        const code =
          Object.values(DEPENDENCY_ALERTS_DIAGNOSTIC_CODES).find((entry) => entry === value) ??
          "DEPENDENCY_ALERTS_UNAVAILABLE";
        this.ctx.emit({
          type: "rpc_error",
          payload: { requestId: msg.requestId, requestType: msg.type, code, error: code },
        });
      });
  }

  private registryRevision(): string {
    return createHash("sha256")
      .update(JSON.stringify(this.ctx.daemonConfigStore.get().mcp?.servers ?? {}))
      .digest("hex");
  }

  private hooks(): ToolConnectionHooks {
    return this.ctx.agentManager as unknown as ToolConnectionHooks;
  }

  private dispatchToolDiagnostics(
    msg: SessionInboundMessage,
    source?: object,
  ): Promise<void> | undefined {
    if (!msg.type.startsWith("tool.diagnostics.")) return undefined;
    const ctx = this.ctx;
    if (
      ctx.allowsOwner() &&
      (msg.type === "tool.diagnostics.review.request" ||
        msg.type === "tool.diagnostics.native.request") &&
      msg.agentId
    ) {
      const agent = ctx.agentManager.getAgent(msg.agentId);
      if (agent?.session)
        this.engineeringDiagnosticSelection = {
          agentId: agent.id,
          serverName: msg.serverName,
          session: agent.session,
          registryRevision: this.registryRevision(),
        };
    }
    this.toolDiagnosticsSession ??= createToolDiagnosticsSessionHandler({
      allowed: () => ctx.allowsOwner(),
      server: (name) => {
        const servers = ctx.daemonConfigStore.get().mcp?.servers;
        return servers && Object.hasOwn(servers, name) ? servers[name] : undefined;
      },
      launch: (agentId, name) => this.hooks().getToolConnectionLaunch?.(agentId, name),
      native: (agentId, name) => this.hooks().getNativeMcpConnection?.(agentId, name) ?? null,
      emit: (message) => this.emitGuarded(message),
    });
    return this.toolDiagnosticsSession.handle(
      msg,
      source ?? ctx.currentSource(),
      ctx.requestSignal(),
    );
  }

  private async engineeringAgentScope(projectId: string, agentId: string, current: () => boolean) {
    const metadata =
      this.ctx.agentManager.getAgent(agentId) ?? (await this.ctx.agentStorage.get(agentId));
    if (!current() || metadata?.id !== agentId || !metadata.workspaceId) return null;
    if (!this.ctx.workspaceRegistry.capturePlacement) return null;
    const placement = await this.ctx.workspaceRegistry.capturePlacement(metadata.workspaceId);
    placement.assertCurrent();
    if (placement.record.projectId !== projectId || placement.record.cwd !== metadata.cwd)
      return null;
    return {
      agentId,
      workspaceId: metadata.workspaceId,
      cwd: metadata.cwd,
      current: () => {
        placement.assertCurrent();
        return current();
      },
    };
  }

  private async engineeringAgentAllowed(access: LearningProjectAccess, agentId: string) {
    const requestSignal = this.ctx.requestSignal();
    const current = () =>
      !this.ctx.isCleanedUp() &&
      !this.engineeringLifetime.signal.aborted &&
      !requestSignal?.aborted &&
      !access.signal?.aborted &&
      access.current();
    if (!current() || !(await access.authorize()) || !current()) return false;
    try {
      const scope = await this.engineeringAgentScope(access.projectId, agentId, current);
      if (!scope) return false;
      const agent = await this.engineeringAgent(scope, scope.current);
      return !!agent && scope.current();
    } catch {
      return false;
    }
  }

  private engineeringLearningService(bound: LearningProjectAccess) {
    const retained = this.engineeringLearning.get(bound);
    if (retained) return retained;
    const ctx = this.ctx;
    if (!ctx.orchestrationSkills) throw new Error("SKILL_EFFECTIVENESS_UNAVAILABLE");
    const source = createAgentEngineeringLearningSources({
      agents: ctx.agentManager,
      // Song learning and harness evaluation are not composed in this host; the sources report
      // no published versions or delivery metadata.
      skills: ctx.orchestrationSkills,
      songAccess: async () => null,
      authorizeAgent: (access, agentId) => this.engineeringAgentAllowed(access, agentId),
      agentIds: async (access) => {
        const workspaces = await ctx.workspaceRegistry.listAll();
        const eligible = new Set(
          workspaces
            .filter((row) => row.projectId === access.projectId && !row.archivedAt)
            .map((row) => row.workspaceId),
        );
        return ctx.agentManager
          .listAgents()
          .filter((agent) => !!agent.workspaceId && eligible.has(agent.workspaceId))
          .map((agent) => agent.id);
      },
      catalogProject: async (access) => {
        const project = await resolveCatalogProject(ctx.projectRegistry, access.projectId);
        if (!project || !access.current()) throw new Error("AGENT_ENGINEERING_DENIED");
        return project;
      },
      run: async (access, runId) => {
        for (const entry of this.engineeringRuntimes.values()) {
          if (entry.access.projectId !== access.projectId || !entry.access.current()) continue;
          const value = await entry.runtime.readRun(runId);
          if (value) return value;
        }
        return null;
      },
      check: async (access, receiptId) => {
        const review = ctx.projectReview();
        if (!review || !access.current()) return null;
        const workspaces = await ctx.workspaceRegistry.listAll();
        const workspace = workspaces.find(
          (row) => row.projectId === access.projectId && row.cwd === access.root && !row.archivedAt,
        );
        if (!workspace) return null;
        try {
          const result = await review.readReceipt(
            { workspaceId: workspace.workspaceId, cwd: access.root },
            receiptId,
          );
          const receipt = result.receipt;
          if (
            !receipt ||
            receipt.freshness !== "current" ||
            !receipt.before ||
            !receipt.after ||
            !access.current()
          )
            return null;
          const { checkedAt: _checkedAt, ...facts } = receipt;
          return {
            id: receipt.runId,
            revision: createHash("sha256").update(JSON.stringify(facts)).digest("hex"),
            sourceRevision: `${receipt.before.revision}:${receipt.before.content}`,
            resultRevision: `${receipt.after.revision}:${receipt.after.content}`,
          };
        } catch {
          return null;
        }
      },
    });
    const service = createAgentEngineeringLearning({
      ...source,
      resolveProject: async (projectId) => {
        if (bound.projectId === projectId && bound.current()) return bound;
        return null;
      },
      resolveRepository: async (access) => {
        if (!access.current() || !(await access.authorize()))
          throw new Error("PROJECT_LESSONS_DENIED");
        const facts = await getCheckoutSnapshotFacts(access.root);
        if (!facts.isGit || !facts.mainRepoRoot || !access.current())
          throw new Error("PROJECT_LESSONS_MEMORY_UNAVAILABLE");
        const root = facts.mainRepoRoot;
        const main = await getCheckoutSnapshotFacts(root);
        if (!main.isGit || main.mainRepoRoot !== root || !access.current())
          throw new Error("PROJECT_LESSONS_MEMORY_UNAVAILABLE");
        return { access: { ...access, root }, worktreeLabel: basename(access.root) };
      },
    });
    this.engineeringLearning.set(bound, service);
    return service;
  }

  private engineeringRuntime(access: EngineeringWorkspaceAccess) {
    const ctx = this.ctx;
    const serverId = ctx.serverId;
    if (!serverId) throw new Error("AGENT_ENGINEERING_UNAVAILABLE");
    const observation = ctx.sourceObservation;
    const sourceAccess = { ...access, writeCurrent: () => false };
    const observedSource = observation
      ? createEngineeringObservedSource(sourceAccess, {
          subscribe: async (root, callback, options) => {
            if (!access.current() || !(await access.authorize()))
              throw new Error("AGENT_ENGINEERING_DENIED");
            const files = await observation.subscribe(root, callback, options);
            try {
              const commonDir = await getGitCommonDir(root);
              if (!access.current() || !(await access.authorize()))
                throw new Error("AGENT_ENGINEERING_DENIED");
              const metadata = await observation.subscribe(commonDir, callback, {
                ignore: [
                  join(commonDir, "objects"),
                  join(commonDir, "logs"),
                  join(commonDir, "hooks"),
                ],
              });
              return {
                updateIgnore: (paths) => files.updateIgnore(paths),
                unsubscribe: async () => {
                  await Promise.allSettled([files.unsubscribe(), metadata.unsubscribe()]);
                },
              };
            } catch (error) {
              await files.unsubscribe();
              throw error;
            }
          },
        })
      : null;
    const nativeConnection = (serverName: string) =>
      this.hooks().getNativeMcpConnection?.(access.agentId, serverName) ?? null;
    const selectedDiagnostic = () => {
      const selection = this.engineeringDiagnosticSelection;
      if (
        !selection ||
        selection.agentId !== access.agentId ||
        !access.current() ||
        ctx.agentManager.getAgent(access.agentId)?.session !== selection.session ||
        this.registryRevision() !== selection.registryRevision
      )
        return null;
      return nativeConnection(selection.serverName)?.current() ? selection : null;
    };
    const runtime = createAgentEngineeringRuntime({
      ...access,
      computerId: serverId,
      manager: ctx.agentManager,
      source: observedSource ? observedSource.read : () => readProjectReviewSource(sourceAccess),
      ...(observedSource
        ? {
            refreshSource: observedSource.refresh,
            observedSource: observedSource.observed,
            sourceCurrent: observedSource.current,
            sourceGeneration: observedSource.generation,
          }
        : {}),
      sourceAtRun: (runId, binding) =>
        binding
          ? ctx.agentManager.readRunEvidenceAdmission(
              {
                computerId: serverId,
                projectId: access.projectId,
                workspaceId: access.workspaceId,
                agentId: access.agentId,
                runId,
              },
              binding,
            )
          : null,
      diagnostic: {
        capabilities: () => {
          const selection = selectedDiagnostic();
          const connection = selection ? nativeConnection(selection.serverName) : null;
          return {
            capabilities: selection ? ["tools"] : [],
            current: () =>
              access.current() &&
              selection === selectedDiagnostic() &&
              (!selection || !!connection?.current()),
          };
        },
        read: async (scope, capability, identity, assertCurrent, signal) => {
          const selection = selectedDiagnostic();
          const connection = selection ? nativeConnection(selection.serverName) : null;
          if (
            !selection ||
            capability !== "tools" ||
            !this.toolDiagnosticsSession ||
            !(await access.authorize())
          )
            throw new Error("AGENT_ENGINEERING_DIAGNOSTIC_UNAVAILABLE");
          assertCurrent();
          const source = await readProjectReviewSource(sourceAccess, signal);
          const native = await this.toolDiagnosticsSession.inspectNative(selection, signal);
          native.assertCurrent();
          assertCurrent();
          if (selection !== selectedDiagnostic() || !(await access.authorize()))
            throw new Error("AGENT_ENGINEERING_DIAGNOSTIC_CHANGED");
          return {
            evidence: [
              {
                scope,
                source,
                runtime: identity,
                capability,
                stage: "delivered",
                status: native.report.status === "connected" ? "supported" : "unknown",
                referenceId: `native-connection:${createHash("sha256").update(selection.serverName).digest("hex")}`,
                observedAt: native.report.observedAt,
                origin: "installed-diagnostic",
                diagnostic: "PROVIDER_CONFORMANCE_NATIVE_CONNECTION_ONLY",
              },
            ],
            current: () => {
              try {
                native.assertCurrent();
                return (
                  access.current() && selection === selectedDiagnostic() && !!connection?.current()
                );
              } catch {
                return false;
              }
            },
          };
        },
      },
    });
    const owned = {
      ...runtime,
      dispose: () => {
        runtime.dispose();
        if (observedSource) {
          observedSource.dispose();
          const closing = observedSource.settled();
          this.engineeringObservationSettlements.add(closing);
          void closing.finally(() => this.engineeringObservationSettlements.delete(closing));
        }
      },
    };
    this.engineeringRuntimes.set(
      JSON.stringify([access.projectId, access.workspaceId, access.agentId, access.root]),
      { access, runtime: owned },
    );
    return owned;
  }
}
