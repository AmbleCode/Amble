import type {
  ManagerIdentity,
  ManagerPlacement,
  ManagerProjectContext,
  ManagerProposal,
  ManagerResourceSelection,
  ManagerScope,
  ManagerSourceEvidence,
  ManagerSupport,
} from "@getpaseo/protocol/manager";
import {
  ManagerStore,
  ManagerService,
  ManagerError,
  managerDigest,
  type ManagerAuthority,
  type ManagerExecutionPorts,
  type ManagerPlacementInspection,
  type ManagerStageInput,
  type ManagerServicePorts,
} from "../manager/index.js";
import { restoreManagerAuthority, type ManagerAuthorityPorts } from "./authority.js";
import { createManagerHostControl } from "./control.js";
import { managerSourceEvidenceDigest } from "../manager-knowledge/index.js";

export interface ManagerHostAgent {
  id: string;
  provider: string;
  model?: string | null;
  workspaceId?: string;
  parentAgentId: string | null;
  principalId?: string;
  nativeId?: string;
  archived: boolean;
  remote: boolean;
}
export interface ManagerHostWorkspace {
  hostId: string;
  projectId: string;
  workspaceId: string;
  name: string;
  hostName?: string;
  root: string;
  archived: boolean;
}
export interface ManagerRuntimePorts {
  hostId: string;
  metadataPath: string;
  authority: ManagerAuthorityPorts;
  readAgent(agentId: string): Promise<ManagerHostAgent | undefined>;
  readWorkspace(workspaceId: string): Promise<ManagerHostWorkspace | undefined>;
  listWorkspaces(): Promise<ManagerHostWorkspace[]>;
  resources(
    scope: ManagerScope,
    authority: ManagerAuthority,
    eligibleProviders?: readonly string[],
  ): Promise<{
    resources: ManagerResourceSelection[];
    limits: {
      maxConcurrentWorkers: number | null;
      runningSeconds: number | null;
      reportedCostUsd: number | null;
    };
    incomplete: boolean;
  }>;
  authorizeResource(
    resource: ManagerResourceSelection,
    scope: ManagerScope,
    authority: ManagerAuthority,
  ): Promise<void>;
  createAnchor(
    resource: ManagerResourceSelection,
    onCreated: (anchor: { agentId: string; workspaceId: string }) => Promise<void>,
    authority: ManagerAuthority,
  ): Promise<{ agentId: string; workspaceId: string }>;
  stage(input: ManagerStageInput, authority: ManagerAuthority): Promise<ManagerPlacementInspection>;
  selectedKnowledge(
    manager: ManagerIdentity,
    sourceIds: string[],
    authority: ManagerAuthority,
    proposal?: ManagerProposal,
  ): Promise<ManagerSourceEvidence[]>;
  execution: Pick<
    ManagerExecutionPorts,
    | "queue"
    | "interrupt"
    | "inspectResult"
    | "qualifyReview"
    | "verifyOutcome"
    | "prepareReviewObjective"
    | "prepareExecutionReviewObjective"
    | "qualifyExecutionReview"
    | "getActualLimits"
    | "readReportedCost"
    | "assertOutcomeCurrent"
    | "assertInspectionCurrent"
  >;
  support(): ManagerSupport;
  filterTaskForDelivery: ManagerServicePorts["filterTaskForDelivery"];
  assertDeliveryCurrent: ManagerServicePorts["assertDeliveryCurrent"];
  capturePlacement(workspace: ManagerHostWorkspace, authority: ManagerAuthority): Promise<void>;
  peers?: ManagerRuntimePeers;
  projects?: {
    ports: NonNullable<ManagerServicePorts["projects"]>;
    authorizeProspective(
      manager: ManagerIdentity,
      proposal: ManagerProposal,
      authority: ManagerAuthority,
      task?: import("@getpaseo/protocol/manager").ManagerTask,
    ): Promise<void>;
  };
  adaptation?: ManagerExecutionPorts["adaptation"];
}
export interface ManagerRuntimePeers {
  catalog(scope: ManagerScope, authority: ManagerAuthority): Promise<ManagerProjectContext[]>;
  inspect(
    placement: ManagerPlacement,
    authority: ManagerAuthority,
  ): Promise<ManagerPlacementInspection>;
  authorize(
    manager: ManagerIdentity,
    proposal: ManagerProposal,
    authority: ManagerAuthority,
    purpose: "propose" | "approve" | "execute" | "deliver",
    task?: import("@getpaseo/protocol/manager").ManagerTask,
  ): Promise<void>;
  execution: Pick<
    ManagerExecutionPorts,
    "remote" | "delegated" | "dependencies" | "executionDependencies"
  >;
}

/** Composes metadata and approved operations; AgentManager and the existing queue own execution. */
export function createManagerHostRuntime(ports: ManagerRuntimePorts) {
  const store = new ManagerStore(ports.metadataPath, ports.hostId);
  const current = async (authority: ManagerAuthority) => {
    authority.assertCurrent();
    await authority.recheck();
    authority.assertCurrent();
  };
  const placement = async (
    workspaceId: string,
    projectId: string | undefined,
    authority: ManagerAuthority,
  ) => {
    await current(authority);
    const workspace = await ports.readWorkspace(workspaceId);
    await current(authority);
    if (
      !workspace ||
      workspace.archived ||
      workspace.hostId !== ports.hostId ||
      (projectId && workspace.projectId !== projectId)
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    authority.assertScope({
      kind: "project",
      projectId: workspace.projectId,
      workspaceId,
      agentId: "placement-check",
    });
    await ports.capturePlacement(workspace, authority);
    await current(authority);
    return workspace;
  };
  const inspect = async (
    expected: ManagerPlacement,
    authority: ManagerAuthority,
  ): Promise<ManagerPlacementInspection> => {
    if (expected.hostId !== ports.hostId) {
      if (!ports.peers) throw new ManagerError("MANAGER_UNAVAILABLE");
      return ports.peers.inspect(expected, authority);
    }
    authority.assertScope({
      kind: "project",
      projectId: expected.projectId,
      workspaceId: expected.workspaceId,
      agentId: expected.agentId,
    });
    const workspace = await ports.readWorkspace(expected.workspaceId);
    await current(authority);
    if (!workspace) return { placement: expected, availability: "missing" };
    if (workspace.archived) return { placement: expected, availability: "archived" };
    if (workspace.hostId !== expected.hostId || workspace.projectId !== expected.projectId)
      return { placement: expected, availability: "changed" };
    try {
      await ports.capturePlacement(workspace, authority);
    } catch (error) {
      authority.assertCurrent();
      if (error instanceof ManagerError && error.code === "MANAGER_SCOPE_INVALID")
        return { placement: expected, availability: "missing" };
      throw error;
    }
    const record = await ports.readAgent(expected.agentId);
    await current(authority);
    if (!record) return { placement: expected, availability: "missing" };
    if (record.archived) return { placement: expected, availability: "archived" };
    if (
      record.workspaceId !== expected.workspaceId ||
      record.parentAgentId !== expected.parentAgentId ||
      record.remote
    )
      return { placement: expected, availability: "changed" };
    if (
      authority.principalKey !== "owner" &&
      authority.durablePrincipal?.principalId &&
      record.principalId !== authority.durablePrincipal.principalId
    )
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    return {
      placement: expected,
      availability: "available",
      ...(record.nativeId
        ? { conversation: { provider: record.provider, nativeId: record.nativeId } }
        : {}),
    };
  };
  const catalog = async (
    scope: ManagerScope,
    authority: ManagerAuthority,
  ): Promise<ManagerProjectContext[]> => {
    await current(authority);
    const workspaces = await ports.listWorkspaces();
    await current(authority);
    const result: ManagerProjectContext[] = [];
    for (const workspace of workspaces) {
      if (
        workspace.archived ||
        workspace.hostId !== ports.hostId ||
        (scope.kind === "project" && scope.projectId !== workspace.projectId)
      )
        continue;
      try {
        authority.assertScope({
          kind: "project",
          projectId: workspace.projectId,
          workspaceId: workspace.workspaceId,
          agentId: "catalog-check",
        });
      } catch {
        continue;
      }
      await placement(workspace.workspaceId, workspace.projectId, authority);
      result.push({
        hostId: workspace.hostId,
        projectId: workspace.projectId,
        workspaceId: workspace.workspaceId,
        name: workspace.name,
        hostName: workspace.hostName,
        description: "",
        sources: [],
        revision: 0,
      });
    }
    const remote = (await ports.peers?.catalog(scope, authority)) ?? [];
    await current(authority);
    return [...result, ...remote];
  };
  const admitTarget = async (
    target: { hostId: string; projectId: string; workspaceId: string },
    manager: ManagerIdentity,
    proposal: ManagerProposal,
    authority: ManagerAuthority,
    prospective: boolean,
  ) => {
    if (target.hostId !== ports.hostId) {
      if (!ports.peers || manager.scope.kind !== "host")
        throw new ManagerError("MANAGER_UNAVAILABLE");
      return;
    }
    if (manager.scope.kind === "project" && target.projectId !== manager.scope.projectId)
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    if (
      prospective &&
      target.projectId === proposal.output.projectId &&
      target.workspaceId === proposal.output.workspaceId
    )
      return;
    await placement(target.workspaceId, target.projectId, authority);
  };
  const authorizeData: ManagerExecutionPorts["authorizeData"] = async ({
    manager,
    proposal,
    task,
    authority,
    purpose,
  }) => {
    authority.assertScope(manager.scope);
    await current(authority);
    // Retained metadata is readable independently of current execution readiness.
    // The delivery adapter and final fence own current source/output disclosure.
    if (purpose === "deliver") {
      for (const target of [
        ...proposal.projects,
        ...proposal.sources,
        ...(task?.deliverables ?? []),
      ])
        authority.assertScope({
          kind: "project",
          projectId: target.projectId,
          workspaceId: target.workspaceId,
          agentId: manager.agentId,
        });
      return;
    }
    const prospective = Boolean(
      proposal.newProject && (purpose === "propose" || purpose === "approve"),
    );
    if (prospective) {
      if (!ports.projects) throw new ManagerError("MANAGER_UNAVAILABLE");
      await ports.projects.authorizeProspective(manager, proposal, authority, task);
    }
    for (const target of [
      ...proposal.projects,
      ...proposal.steps,
      proposal.reviewer,
      proposal.output,
      ...proposal.sources,
      ...(task?.deliverables ?? []),
    ]) {
      await admitTarget(target, manager, proposal, authority, prospective);
    }
    for (const allocation of [...proposal.steps, proposal.reviewer]) {
      if (allocation.hostId !== ports.hostId) continue;
      await ports.authorizeResource(allocation.resource, manager.scope, authority);
      await current(authority);
    }
    await ports.peers?.authorize(manager, proposal, authority, purpose, task);
    if (purpose === "approve" || purpose === "execute") {
      const actual = await ports.selectedKnowledge(
        manager,
        proposal.sources.map((source) => source.id),
        authority,
        proposal,
      );
      await current(authority);
      if (
        actual.length !== proposal.sourceEvidence.length ||
        proposal.sourceEvidence.some(
          (previous) =>
            !actual.some(
              (fresh) =>
                fresh.availability === "available" &&
                managerSourceEvidenceDigest(fresh) === managerSourceEvidenceDigest(previous),
            ),
        )
      )
        throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
    }
  };
  const service = new ManagerService({
    store,
    projects: ports.projects?.ports,
    support: ports.support,
    filterTaskForDelivery: ports.filterTaskForDelivery,
    assertDeliveryCurrent: ports.assertDeliveryCurrent,
    resolveProject: async (scope, authority) => {
      const agent = await ports.readAgent(scope.agentId);
      await current(authority);
      return inspect(
        {
          hostId: ports.hostId,
          projectId: scope.projectId,
          workspaceId: scope.workspaceId,
          agentId: scope.agentId,
          parentAgentId: agent?.parentAgentId ?? null,
        },
        authority,
      );
    },
    allocateHost: async (input, authority) => {
      const discovered = await ports.resources(
        { kind: "host" },
        authority,
        authority.origin === "delegated" ? undefined : ports.support().supportedProviders,
      );
      const selected =
        discovered.resources.find((resource) =>
          ports.support().supportedProviders.includes(resource.provider),
        ) ?? (authority.origin === "delegated" ? discovered.resources[0] : undefined);
      if (!selected) throw new ManagerError("MANAGER_PROVIDER_UNSUPPORTED");
      await current(authority);
      return ports.createAnchor(selected, input.onCreated, authority);
    },
    inspectManager: async (identity, authority) => {
      const workspace = await placement(
        identity.workspaceId,
        identity.scope.kind === "project" ? identity.scope.projectId : undefined,
        authority,
      );
      const record = await ports.readAgent(identity.agentId);
      await current(authority);
      const inspected = await inspect(
        {
          hostId: ports.hostId,
          projectId: workspace.projectId,
          workspaceId: identity.workspaceId,
          agentId: identity.agentId,
          parentAgentId: record?.parentAgentId ?? null,
        },
        authority,
      );
      return {
        agentId: identity.agentId,
        workspaceId: identity.workspaceId,
        availability: inspected.availability,
      };
    },
    inspectPlacement: inspect,
    projectCatalog: catalog,
    authorizeProjectContext: async (context, scope, authority) => {
      authority.assertScope(scope);
      if (context.hostId !== ports.hostId) {
        const remote = (await ports.peers?.catalog(scope, authority)) ?? [];
        if (
          !remote.some(
            (item) =>
              item.hostId === context.hostId &&
              item.projectId === context.projectId &&
              item.workspaceId === context.workspaceId &&
              managerDigest(item.sources) === managerDigest(context.sources) &&
              item.description === context.description,
          )
        )
          throw new ManagerError("MANAGER_SCOPE_INVALID");
        authority.assertCurrent();
        return;
      }
      if (scope.kind === "project" && scope.projectId !== context.projectId)
        throw new ManagerError("MANAGER_SCOPE_INVALID");
      await placement(context.workspaceId, context.projectId, authority);
      for (const source of context.sources) {
        if (
          source.hostId !== context.hostId ||
          source.projectId !== context.projectId ||
          source.workspaceId !== context.workspaceId
        )
          throw new ManagerError("MANAGER_SCOPE_INVALID");
      }
    },
    discoverResources: ports.resources,
    readSelectedKnowledge: (manager, sourceIds, authority) =>
      ports.selectedKnowledge(manager, sourceIds, authority),
    prepareProposal: async (manager, proposal, authority) => {
      const evidence = await ports.selectedKnowledge(
        manager,
        proposal.sources.map((source) => source.id),
        authority,
        proposal,
      );
      await current(authority);
      if (
        evidence.length !== proposal.sources.length ||
        evidence.some((item) => item.availability !== "available")
      )
        throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
      const revisions = new Set(evidence.map((item) => item.manifestRevision));
      return {
        ...proposal,
        manifestRevision: Math.max(0, ...revisions),
        sourceEvidence: evidence,
      };
    },
    execution: {
      ...ports.execution,
      adaptation: ports.adaptation,
      ...ports.peers?.execution,
      authorizeData,
      restoreAuthority: async (principal, manager, proposal) => {
        const authority = restoreManagerAuthority(
          ports.authority,
          principal,
          `manager:${manager.id}:continuation`,
        );
        await authorizeData({ manager, proposal, authority, purpose: "execute" });
        return authority;
      },
      stageSpecialist: async (input, authority) => {
        await placement(input.workspaceId, input.projectId, authority);
        const result = await ports.stage(input, authority);
        await current(authority);
        return result;
      },
    },
  });
  const control = createManagerHostControl({
    service,
    authority: ports.authority,
    support: ports.support,
  });
  return { store, service, control, inspect, placement, authorizeData };
}
