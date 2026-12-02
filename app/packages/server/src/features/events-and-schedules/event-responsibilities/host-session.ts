import type {
  ProjectRegistry,
  WorkspaceRegistry,
  PersistedWorkspaceRecord,
} from "../../../server/workspace-registry.js";
import { assertWorkspaceAutomationAllowed } from "../../../server/workspace-automation-gate.js";
import {
  EventWorkflowService,
  WorkflowError,
  type WorkflowPorts,
} from "../event-workflows/index.js";
import type { EventWorkflowAction } from "@getpaseo/protocol/event-responsibilities";
import type { WorkspaceScriptRuntimeStore } from "../../../server/workspace-script-runtime-store.js";
import {
  EventResponsibilityService,
  ResponsibilityError,
  type ResponsibilityScope,
  type ResponsibilityPorts,
} from "./service.js";

export interface EventResponsibilityHostSessionOptions {
  /** Trusted authenticated session identity, never request body fields. */
  actor: { id: string; role: "owner" | "developer" | "app_only" };
  source: WorkspaceScriptRuntimeStore | null;
  projects: Pick<ProjectRegistry, "get" | "subscribeToMutations">;
  workspaces: Pick<WorkspaceRegistry, "get" | "subscribeToMutations">;
  currentGrant(scope: ResponsibilityScope): boolean;
  subscribeAuthority(listener: () => void): () => void;
  configuredSource(workspace: PersistedWorkspaceRecord, scriptName: string): Promise<boolean>;
  subscribeSourceConfiguration(listener: () => void): () => void;
  persistenceForScope(
    actorId: string,
    scope: ResponsibilityScope,
  ): ResponsibilityPorts["persistence"];
  workflowPorts?(scope: ResponsibilityScope): Omit<
    WorkflowPorts,
    "actorId" | "scope" | "claim" | "assertCurrent"
  > & {
    assertAdmission(): Promise<void>;
  };
}

/** Own for the authenticated connection lifetime, not a mounted renderer panel. */
export class EventResponsibilityHostSession {
  private readonly instances = new Map<string, Promise<EventResponsibilityService>>();
  private readonly owned = new Set<EventResponsibilityService>();
  private readonly workflows = new Map<EventResponsibilityService, EventWorkflowService>();
  private readonly workflowFactories = new Map<
    EventResponsibilityService,
    () => EventWorkflowService
  >();
  private readonly subscriptions: Array<() => void> = [];
  private epoch = 0;
  private disposed = false;

  constructor(private readonly options: EventResponsibilityHostSessionOptions) {
    if (options.actor.role === "app_only" || !options.actor.id)
      throw new ResponsibilityError("denied");
    if (!options.projects.subscribeToMutations || !options.workspaces.subscribeToMutations)
      throw new ResponsibilityError("unavailable");
    // All changes fence pending metadata reads and stop listeners immediately.
    this.subscriptions.push(options.subscribeAuthority(() => this.invalidate()));
    this.subscriptions.push(options.projects.subscribeToMutations(() => this.invalidate()));
    this.subscriptions.push(options.workspaces.subscribeToMutations(() => this.invalidate()));
    this.subscriptions.push(options.subscribeSourceConfiguration(() => this.invalidate()));
  }

  private invalidate(): void {
    this.epoch++;
    for (const instance of this.owned) instance.dispose();
    for (const workflow of this.workflows.values()) workflow.dispose();
    this.workflows.clear();
    this.workflowFactories.clear();
    this.owned.clear();
    this.instances.clear();
  }

  private authorize(scope: ResponsibilityScope): void {
    if (this.disposed || !this.options.currentGrant(scope)) throw new ResponsibilityError("denied");
    if (
      [scope.projectId, scope.workspaceId].some(
        (id) => typeof id !== "string" || !id.length || id.length > 256,
      ) ||
      typeof scope.scriptName !== "string" ||
      !scope.scriptName.length ||
      scope.scriptName.length > 120
    )
      throw new ResponsibilityError("unavailable");
  }

  private async get(scope: ResponsibilityScope): Promise<EventResponsibilityService> {
    this.authorize(scope);
    const key = JSON.stringify([scope.projectId, scope.workspaceId, scope.scriptName]);
    let pending = this.instances.get(key);
    if (!pending) {
      const epoch = this.epoch;
      pending = this.create(scope, epoch);
      this.instances.set(key, pending);
      void pending.catch(() => {
        if (this.instances.get(key) === pending) this.instances.delete(key);
      });
    }
    const service = await pending;
    this.authorize(scope);
    return service;
  }

  private async create(
    requested: ResponsibilityScope,
    epoch: number,
  ): Promise<EventResponsibilityService> {
    const [project, workspace] = await Promise.all([
      this.options.projects.get(requested.projectId),
      this.options.workspaces.get(requested.workspaceId),
    ]);
    this.authorize(requested);
    if (epoch !== this.epoch) throw new ResponsibilityError("denied");
    if (
      !project ||
      project.archivedAt ||
      !workspace ||
      workspace.archivedAt ||
      project.projectId !== requested.projectId ||
      workspace.workspaceId !== requested.workspaceId ||
      workspace.projectId !== project.projectId
    )
      throw new ResponsibilityError("denied");
    if (!this.options.source) throw new ResponsibilityError("unavailable");
    try {
      assertWorkspaceAutomationAllowed(workspace.untrustedSource);
    } catch {
      throw new ResponsibilityError("unavailable");
    }
    const configured = await this.options.configuredSource(workspace, requested.scriptName);
    this.authorize(requested);
    if (epoch !== this.epoch) throw new ResponsibilityError("denied");
    if (!configured) throw new ResponsibilityError("unavailable");
    const scope = {
      projectId: project.projectId,
      workspaceId: workspace.workspaceId,
      scriptName: requested.scriptName,
    };
    const source = this.options.source;
    const service = new EventResponsibilityService({
      actorId: this.options.actor.id,
      scope,
      // The store notifies without a key; the service re-reads this scope and dedupes by execution.
      source: {
        onChanged: (listener) => source.subscribe(() => listener(scope)),
        get: (key) => source.get(key),
      },
      registered: () => !this.disposed && this.epoch === epoch,
      authorized: () => this.options.currentGrant(scope),
      eligible: () => configured && this.epoch === epoch,
      onAuthorityChanged: this.options.subscribeAuthority,
      persistence: this.options.persistenceForScope(this.options.actor.id, scope),
      observed: (proposal) => {
        void this.workflows
          .get(service)
          ?.observe(proposal)
          .catch(() => undefined);
      },
    });
    const ports = this.options.workflowPorts?.(scope);
    if (ports) {
      this.workflowFactories.set(service, () => {
        const workflow = new EventWorkflowService({
          ...ports,
          actorId: this.options.actor.id,
          scope,
          assertLive: () => {
            this.authorize(scope);
            if (epoch !== this.epoch) throw new ResponsibilityError("denied");
          },
          claim: (id) => service.claimForIntake(id),
          assertCurrent: async () => {
            this.authorize(scope);
            if (epoch !== this.epoch) throw new ResponsibilityError("denied");
            const currentWorkspace = await this.options.workspaces.get(scope.workspaceId);
            this.authorize(scope);
            if (
              epoch !== this.epoch ||
              !currentWorkspace ||
              currentWorkspace.archivedAt ||
              currentWorkspace.projectId !== scope.projectId
            )
              throw new ResponsibilityError("denied");
            assertWorkspaceAutomationAllowed(currentWorkspace.untrustedSource);
            if (!(await this.options.configuredSource(currentWorkspace, scope.scriptName)))
              throw new ResponsibilityError("unavailable");
            this.authorize(scope);
            if (epoch !== this.epoch) throw new ResponsibilityError("denied");
            await ports.assertAdmission();
            this.authorize(scope);
            if (epoch !== this.epoch) throw new ResponsibilityError("denied");
          },
        });
        this.workflows.set(service, workflow);
        return workflow;
      });
    }
    this.owned.add(service);
    return service;
  }

  private workflowFor(service: EventResponsibilityService) {
    return this.workflows.get(service) ?? this.workflowFactories.get(service)?.();
  }

  async snapshot(scope: ResponsibilityScope, includeWorkflow = true) {
    const service = await this.get(scope);
    this.authorize(scope);
    const snapshot = service.snapshot();
    let workflow;
    let workflowUnavailable = false;
    if (includeWorkflow) {
      try {
        workflow = await this.workflowFor(service)?.snapshot();
      } catch (error) {
        if (
          !(error instanceof WorkflowError) ||
          !["storage_failed", "unavailable"].includes(error.code)
        )
          throw error;
        workflowUnavailable = true;
      }
    }
    this.authorize(scope);
    service.snapshot(); // Recheck disposal/epoch after async workflow metadata reads.
    const reviewed = workflow?.reviewed;
    return {
      scope: snapshot.scope,
      enabled: snapshot.enabled,
      availability: snapshot.availability,
      proposals: snapshot.proposals,
      ...(workflowUnavailable ? { workflowUnavailable: true } : {}),
      ...(workflow
        ? {
            workflow: {
              ...workflow,
              reviewed: reviewed
                ? {
                    conversationId: reviewed.conversationId,
                    prompt: reviewed.prompt,
                    runningSeconds: reviewed.runningSeconds,
                    reportedCostUsd: reviewed.reportedCostUsd,
                    reviewHash: reviewed.reviewHash,
                    provider: reviewed.provider,
                    model: reviewed.model,
                    mode: reviewed.mode,
                  }
                : null,
            },
          }
        : {}),
      monitoring: "connected_session" as const,
      offlinePolicy:
        "Monitoring starts when this control is opened for a connected session. Reopen after reconnecting or changing project/script settings. Disconnected runs are unknown and are not replayed.",
    };
  }

  async setEnabled(scope: ResponsibilityScope, enabled: boolean, includeWorkflow = true) {
    const service = await this.get(scope);
    this.authorize(scope);
    service.setEnabled(enabled);
    return this.snapshot(scope, includeWorkflow);
  }

  async configureWorkflow(scope: ResponsibilityScope, action: EventWorkflowAction) {
    const service = await this.get(scope);
    this.authorize(scope);
    const workflow = this.workflowFor(service);
    if (!workflow) throw new ResponsibilityError("unavailable");
    if (action.action === "review") await workflow.review(action.input);
    else if (action.action === "enable") {
      await workflow.enable(action.enabled, action.reviewHash);
      if (action.enabled) service.setEnabled(true);
    } else await workflow.reconcile(action.proposalId);
    this.authorize(scope);
    return this.snapshot(scope);
  }

  async claim(scope: ResponsibilityScope, proposalId: string) {
    const service = await this.get(scope);
    this.authorize(scope);
    if (!/^[a-f0-9]{64}$/.test(proposalId)) throw new ResponsibilityError("unknown");
    return service.claimForIntake(proposalId);
  }

  dispose(): void {
    this.disposed = true;
    this.invalidate();
    for (const unsubscribe of this.subscriptions) unsubscribe();
    this.subscriptions.length = 0;
  }
}
