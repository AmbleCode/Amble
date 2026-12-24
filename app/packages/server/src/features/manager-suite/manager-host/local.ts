import type {
  ManagerResourceSelection,
  ManagerSelectedSource,
  ManagerSourceEvidence,
  ManagerSupport,
} from "@getpaseo/protocol/manager";
import {
  INTERNAL_ACTOR,
  OWNER_CONNECTION_ACTOR,
  type ModeChangeActor,
} from "../../agent-session/agent-mode-guard/index.js";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import type { AgentStorage } from "../../../server/agent/agent-storage.js";
import type {
  ProjectRegistry,
  WorkspaceRegistry,
  PersistedWorkspaceRecord,
} from "../../../server/workspace-registry.js";
import type { CreateAgentFromMcpInput } from "../../../server/agent/create-agent/index.js";
import type { TaskQueueService } from "../../../server/agent/multitask-team/index.js";
import {
  ManagerError,
  managerConversationBinding,
  managerDigest,
  type ManagerAuthority,
  type ManagerToolPorts,
  type ManagerServicePorts,
  type ManagerAdaptationAdmission,
} from "../manager/index.js";
import type { IntegrationContextService } from "../../connections/integration-context/index.js";
import { createManagerHostRuntime, type ManagerRuntimePorts } from "./runtime.js";
import { createManagerFileAccess } from "./files.js";
import { readManagerSelectedKnowledge } from "./knowledge.js";
import { createManagerEvidence } from "./evidence.js";
import { createManagerTurnBindings } from "./turns.js";
import { createManagerHostControl } from "./control.js";
import type { ManagerAuthorityPorts } from "./authority.js";

export interface LocalManagerPorts {
  hostId: string;
  hostName(): string;
  metadataPath: string;
  authority: ManagerAuthorityPorts;
  agents: AgentManager;
  storage: AgentStorage;
  projects: ProjectRegistry;
  workspaces: WorkspaceRegistry;
  queue: TaskQueueService;
  stage(input: CreateAgentFromMcpInput): Promise<{ id: string; workspaceId?: string }>;
  createChat(): Promise<PersistedWorkspaceRecord>;
  resources: ManagerRuntimePorts["resources"];
  authorizeResource: ManagerRuntimePorts["authorizeResource"];
  support(): ManagerSupport;
  connectors: IntegrationContextService;
  connectionGeneration(provider: string): string | undefined;
  checkOutcome: Parameters<typeof createManagerEvidence>[0]["checkOutcome"];
  assertOutcome: Parameters<typeof createManagerEvidence>[0]["assertOutcome"];
  projectCreation?: ManagerRuntimePorts["projects"];
  adaptation?: ManagerRuntimePorts["adaptation"];
  peers?: {
    captureExecutionCurrent?(
      task: import("@getpaseo/protocol/manager").ManagerTask,
      authority: ManagerAuthority,
      plan: import("../manager/execution-plan/index.js").ManagerExecutionPlan,
    ): Promise<{ assertCurrent(): void }>;
    captureAdaptation?(
      task: import("@getpaseo/protocol/manager").ManagerTask,
      authority: ManagerAuthority,
      plan: import("../manager/execution-plan/index.js").ManagerExecutionPlan,
      admission?: ManagerAdaptationAdmission,
    ): Promise<{ assertCurrent(): void; assertAppliedCurrent(): void }>;
    runtime: NonNullable<ManagerRuntimePorts["peers"]>;
    sources(
      manager: import("@getpaseo/protocol/manager").ManagerIdentity,
      sourceIds: string[],
      authority: ManagerAuthority,
      proposal?: import("@getpaseo/protocol/manager").ManagerProposal,
    ): Promise<ManagerSourceEvidence[]>;
    readFile: Parameters<typeof createManagerEvidence>[0]["readFile"];
    snapshotFile: Parameters<typeof createManagerEvidence>[0]["snapshotFile"];
    assertSourceCurrent(
      source: ManagerSelectedSource,
      evidence: ManagerSourceEvidence,
      authority: ManagerAuthority,
      task: import("@getpaseo/protocol/manager").ManagerTask,
    ): void;
    filterTaskForDelivery: NonNullable<ManagerServicePorts["filterTaskForDelivery"]>;
    assertDeliveryCurrent: NonNullable<ManagerServicePorts["assertDeliveryCurrent"]>;
    assertRemoteReviewCurrent: NonNullable<
      Parameters<typeof createManagerEvidence>[0]["assertRemoteReviewCurrent"]
    >;
  };
}

/** Catalogue entry for one live workspace placement. Registry facts only, never caller authority. */
interface CatalogueCandidate {
  hostId: string;
  projectId: string;
  workspaceId: string;
  name: string;
  hostName: string;
  root: string;
}

const CATALOGUE_PROJECT_LIMIT = 100;

/** Stale records often repeat one folder; compare folders the way the platform does. */
function catalogueFolderKey(cwd: string): string {
  const folder = cwd.replace(/\\/g, "/").replace(/\/+$/, "");
  return process.platform === "win32" || /^[a-zA-Z]:\//.test(folder)
    ? folder.toLowerCase()
    : folder;
}

/** Composes existing conversation, filesystem, connector, provider and queue owners. */
export function createLocalManagerHost(ports: LocalManagerPorts) {
  const files = createManagerFileAccess(ports);
  let runtime: ReturnType<typeof createManagerHostRuntime>;
  const readAgent = async (agentId: string) =>
    ports.agents.getAgent(agentId) ?? (await ports.storage.get(agentId));
  const nativeKnowledgeIdentities = new WeakMap<
    import("@getpaseo/protocol/manager").ManagerIdentity,
    { hostId: string; projectId: string; workspaceId: string }[]
  >();
  const sourceSnapshots = new Map<string, { evidence: string; source: string; maxBytes: number }>();
  const sourceKey = (source: ManagerSelectedSource) =>
    JSON.stringify([
      source.hostId,
      source.projectId,
      source.workspaceId,
      source.id,
      source.selectionRevision,
    ]);
  const localSelectedKnowledge: ManagerRuntimePorts["selectedKnowledge"] = (
    manager,
    sourceIds,
    authority,
    proposal,
  ) =>
    readManagerSelectedKnowledge(
      {
        manifest: async (identity, captured, ids) => {
          const nativePlacements = nativeKnowledgeIdentities.get(identity);
          const selected = () =>
            (nativePlacements
              ? nativePlacements.flatMap((placement) => {
                  const context = runtime.store.getExistingProjectContext(
                    placement,
                    captured.principalKey,
                  );
                  return context ? [context] : [];
                })
              : runtime.store.listProjectContexts(identity.id, captured.principalKey)
            )
              .flatMap((context) => context.sources)
              .filter((source) => !ids || ids.includes(source.id));
          const sources = selected();
          const key = managerDigest(sources);
          const assertCurrent = () => {
            captured.assertCurrent();
            for (const placement of nativePlacements ?? [])
              files.assertPlacement({ ...placement, path: "." }, captured);
            for (const source of sources)
              captured.assertScope({
                kind: "project",
                projectId: source.projectId,
                workspaceId: source.workspaceId,
                agentId: identity.agentId,
              });
            if (managerDigest(selected()) !== key)
              throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
          };
          assertCurrent();
          return {
            sources,
            revision: Math.max(0, ...sources.map((source) => source.selectionRevision)),
            assertCurrent,
            recheck: async () => {
              assertCurrent();
            },
          };
        },
        authorizeLocal: (source, captured) => files.authorizeFile(source, captured),
        readLocal: async (source, options) => {
          const file = await files.readFile(source, authority, options.maxBytes);
          sourceSnapshots.set(sourceKey(source), {
            evidence: file.revision,
            source: managerDigest(source),
            maxBytes: options.maxBytes,
          });
          return file;
        },
        readLocalSnapshot: (source, maxBytes) => files.snapshotFile(source, authority, maxBytes),
        readConnector: async (source, options) => {
          authority.assertCurrent();
          if (authority.principalKey !== "owner") throw new ManagerError("MANAGER_ACCESS_DENIED");
          const resolved = await ports.connectors.resolve(source.url, options);
          authority.assertCurrent();
          if (
            resolved.status !== "resolved" ||
            resolved.document.provider !== source.provider ||
            resolved.document.url !== source.url
          )
            throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
          sourceSnapshots.set(sourceKey(source), {
            evidence: ports.connectionGeneration(source.provider) ?? "",
            source: managerDigest(source),
            maxBytes: 0,
          });
          return resolved.document;
        },
        connectorGeneration: ports.connectionGeneration,
      },
      manager,
      sourceIds,
      authority,
      proposal,
    );
  const selectedKnowledge: ManagerRuntimePorts["selectedKnowledge"] = async (
    manager,
    sourceIds,
    authority,
    proposal,
  ) => {
    if (!ports.peers) return localSelectedKnowledge(manager, sourceIds, authority, proposal);
    const localIds = proposal
      ? proposal.sources
          .filter((source) => source.hostId === ports.hostId)
          .map((source) => source.id)
      : runtime.store
          .listProjectContexts(manager.id, authority.principalKey)
          .flatMap((context) => context.sources)
          .filter((source) => source.hostId === ports.hostId && sourceIds.includes(source.id))
          .map((source) => source.id);
    const localProposal = proposal
      ? {
          ...proposal,
          sources: proposal.sources.filter((source) => source.hostId === ports.hostId),
          sourceEvidence: proposal.sourceEvidence.filter((item) => item.hostId === ports.hostId),
        }
      : undefined;
    const local = localIds.length
      ? await localSelectedKnowledge(manager, localIds, authority, localProposal)
      : [];
    const remote = await ports.peers.sources(manager, sourceIds, authority, proposal);
    authority.assertCurrent();
    return [...local, ...remote];
  };
  const assertNativeSourceCurrent = (
    source: ManagerSelectedSource,
    evidence: ManagerSourceEvidence,
    authority: ManagerAuthority,
  ) => {
    authority.assertScope({
      kind: "project",
      projectId: source.projectId,
      workspaceId: source.workspaceId,
      agentId: "manager-source",
    });
    const current = sourceSnapshots.get(sourceKey(source));
    const context = runtime.store.getExistingProjectContext(source, authority.principalKey);
    if (
      !context?.sources.some((selected) => managerDigest(selected) === managerDigest(source)) ||
      !current ||
      current.source !== managerDigest(source)
    )
      throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
    if (source.kind === "local")
      files.assertFile(source, authority, evidence.revision!, evidence.digest!, current.maxBytes);
    else if (
      authority.principalKey !== "owner" ||
      ports.connectionGeneration(source.provider) !== evidence.connectionGeneration
    )
      throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
  };
  const assertSourceCurrent = (
    source: ManagerSelectedSource,
    evidence: ManagerSourceEvidence,
    authority: ManagerAuthority,
    task: import("@getpaseo/protocol/manager").ManagerTask,
  ) => {
    if (source.hostId !== ports.hostId) {
      if (!ports.peers) throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
      ports.peers.assertSourceCurrent(source, evidence, authority, task);
      return;
    }
    authority.assertScope({
      kind: "project",
      projectId: source.projectId,
      workspaceId: source.workspaceId,
      agentId: "manager-source",
    });
    const context = runtime.store.getProjectContext(task.managerId, source, authority.principalKey);
    if (!context?.sources.some((selected) => managerDigest(selected) === managerDigest(source)))
      throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
    assertNativeSourceCurrent(source, evidence, authority);
  };
  const evidence = createManagerEvidence({
    delegated: ports.peers?.runtime.execution.delegated,
    runtime: () => runtime,
    readFile: (ref, authority, maxBytes) => {
      if (ref.hostId === ports.hostId) return files.readFile(ref, authority, maxBytes);
      if (ports.peers) return ports.peers.readFile(ref, authority, maxBytes);
      return Promise.reject(new ManagerError("MANAGER_UNAVAILABLE"));
    },
    snapshotFile: (ref, authority, maxBytes) => {
      if (ref.hostId === ports.hostId) return files.snapshotFile(ref, authority, maxBytes);
      if (!ports.peers) throw new ManagerError("MANAGER_UNAVAILABLE");
      return ports.peers.snapshotFile(ref, authority, maxBytes);
    },
    readSources: selectedKnowledge,
    assertSourceCurrent,
    canonical: (agentId) => ports.agents.readCommittedTimeline(agentId),
    assertCanonicalCurrent: async (agentId, epoch, sequence, nativeId) => {
      // Queued read: every write called before this fence has settled, and the head reflects it.
      await ports.agents.awaitTimelineSettled(agentId);
      const actual = ports.agents.getAgent(agentId);
      const head = await ports.agents.getTimelineHead(agentId);
      if (
        !head ||
        head.epoch !== epoch ||
        head.seq !== sequence ||
        managerConversationBinding(actual?.persistence)?.nativeId !== nativeId
      )
        throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    },
    checkOutcome: ports.checkOutcome,
    assertOutcome: ports.assertOutcome,
    assertRemoteReviewCurrent: ports.peers?.assertRemoteReviewCurrent,
  });
  const normalizedWorkspace = async (workspaceId: string) => {
    const workspace = await ports.workspaces.get(workspaceId);
    const project = workspace?.projectId ? await ports.projects.get(workspace.projectId) : null;
    if (!workspace || !project) return undefined;
    return {
      hostId: ports.hostId,
      projectId: project.projectId,
      workspaceId,
      name: project.displayName,
      hostName: ports.hostName(),
      root: workspace.cwd,
      archived: !!workspace.archivedAt || !!project.archivedAt,
    };
  };
  // Registry-level catalogue facts are cached per registry mutation generation. Callers still run
  // their own authority checks and placement captures on every request.
  let registryGeneration = 0;
  let catalogueCache:
    | { generation: number; hostName: string; groups: Promise<CatalogueCandidate[][]> }
    | undefined;
  const bumpRegistryGeneration = () => {
    registryGeneration += 1;
    catalogueCache = undefined;
  };
  const stopProjectMutations = ports.projects.subscribeToMutations?.(bumpRegistryGeneration);
  const stopWorkspaceMutations = ports.workspaces.subscribeToMutations?.(bumpRegistryGeneration);
  const buildCatalogueGroups = async (): Promise<CatalogueCandidate[][]> => {
    // Archived records and repeated folders are dropped here, once per generation, instead of on
    // every poll. Members of one folder stay ordered newest first so the canonical record leads.
    const records = (await ports.workspaces.listAll()).filter((record) => !record.archivedAt);
    const folders = new Map<string, PersistedWorkspaceRecord[]>();
    for (const record of records) {
      const key = JSON.stringify([record.projectId, catalogueFolderKey(record.cwd)]);
      const members = folders.get(key);
      if (members) members.push(record);
      else folders.set(key, [record]);
    }
    const groups: CatalogueCandidate[][] = [];
    for (const members of folders.values()) {
      const ordered = members
        .map((record, index) => ({ record, index }))
        .sort((a, b) => {
          if (a.record.updatedAt === b.record.updatedAt) return a.index - b.index;
          return a.record.updatedAt < b.record.updatedAt ? 1 : -1;
        });
      const group: CatalogueCandidate[] = [];
      for (const { record } of ordered) {
        const actual = await normalizedWorkspace(record.workspaceId);
        if (!actual || actual.archived) continue;
        group.push({
          hostId: actual.hostId,
          projectId: actual.projectId,
          workspaceId: actual.workspaceId,
          name: actual.name,
          hostName: actual.hostName,
          root: actual.root,
        });
      }
      if (group.length) groups.push(group);
    }
    return groups;
  };
  const catalogueGroups = (): Promise<CatalogueCandidate[][]> => {
    if (!stopProjectMutations || !stopWorkspaceMutations) return buildCatalogueGroups();
    const hostName = ports.hostName();
    if (catalogueCache?.generation === registryGeneration && catalogueCache.hostName === hostName)
      return catalogueCache.groups;
    const generation = registryGeneration;
    const groups = buildCatalogueGroups();
    const entry = { generation, hostName, groups };
    catalogueCache = entry;
    // A failed build, or a mutation that lands while building, must not be served again.
    const settle = async () => {
      try {
        await groups;
        if (registryGeneration !== generation && catalogueCache === entry)
          catalogueCache = undefined;
      } catch {
        if (catalogueCache === entry) catalogueCache = undefined;
      }
    };
    void settle();
    return groups;
  };
  /**
   * Builds the catalogue entries for this caller. Each entry is rechecked against the live registry
   * (a mutation can commit just before its listener runs), then captured for the caller's authority.
   */
  const collectCataloguePlacements = async (authority: ManagerAuthority, lenient: boolean) => {
    const projects: import("@getpaseo/protocol/manager").ManagerProjectContext[] = [];
    const groups = await catalogueGroups();
    authority.assertCurrent();
    let stale = false;
    for (const group of groups) {
      // Prefer the duplicate that already carries this caller's project context.
      const choice =
        group.find((candidate) =>
          runtime.store.getExistingProjectContext(candidate, authority.principalKey),
        ) ?? group[0]!;
      const actual = await normalizedWorkspace(choice.workspaceId);
      authority.assertCurrent();
      const live = !!actual && !actual.archived;
      const same =
        live &&
        actual.projectId === choice.projectId &&
        actual.name === choice.name &&
        actual.hostName === choice.hostName &&
        actual.root === choice.root;
      if (!same) {
        stale = true;
        if (!lenient) break;
      }
      if (!live) continue;
      await files.capturePlacement({ ...actual, path: "." }, authority);
      const context = runtime.store.getExistingProjectContext(actual, authority.principalKey);
      projects.push({
        hostId: actual.hostId,
        projectId: actual.projectId,
        workspaceId: actual.workspaceId,
        name: actual.name,
        hostName: actual.hostName,
        revision: context?.revision ?? 0,
        description: context?.description ?? "",
        sources: context?.sources ?? [],
      });
      if (projects.length === CATALOGUE_PROJECT_LIMIT) break;
    }
    return { projects, stale: stale && !lenient };
  };
  const stage = async (
    resource: ManagerResourceSelection,
    workspace: PersistedWorkspaceRecord,
    title: string,
    authority: ManagerAuthority,
    options: {
      parentAgentId?: string;
      coordinator?: boolean;
      onCreated(agentId: string): Promise<void>;
    },
  ) => {
    authority.assertCurrent();
    const parent = options.parentAgentId && (await readAgent(options.parentAgentId));
    if (options.parentAgentId && !parent) throw new ManagerError("MANAGER_PLACEMENT_CHANGED");
    authority.assertCurrent();
    if (options.parentAgentId && !ports.agents.getAgent(options.parentAgentId)) {
      await ports.agents.loadStoredAgentHistory(options.parentAgentId);
      authority.assertCurrent();
    }
    // Execution restores the exact approving principal from the immutable approval record.
    // A coordinator's user-turn binding is not approval of its proposed worker mode.
    const approvedConnection =
      (authority.origin === "user" || authority.origin === "continuation") &&
      authority.durablePrincipal?.principalKey === authority.principalKey;
    let modeActor: ModeChangeActor = INTERNAL_ACTOR;
    if (approvedConnection) modeActor = OWNER_CONNECTION_ACTOR;
    else if (options.parentAgentId)
      modeActor = { kind: "agent", callerAgentId: options.parentAgentId };
    return ports.stage({
      kind: "mcp",
      provider: `${resource.provider}/${resource.model}`,
      title,
      workspaceId: workspace.workspaceId,
      cwd: workspace.cwd,
      mode: resource.modeId,
      thinking: resource.thinkingOptionId,
      subscribe: false,
      owner: parent ? parent.owner : undefined,
      callerAgentId: options.parentAgentId,
      modeActor,
      labels: options.parentAgentId ? { "paseo.parent-agent-id": options.parentAgentId } : {},
      config: { managerCoordinator: options.coordinator === true },
      assertCanRun: authority.assertCurrent,
      onCreated: async (created) => {
        await options.onCreated(created.agentId);
        authority.assertCurrent();
      },
    });
  };
  runtime = createManagerHostRuntime({
    hostId: ports.hostId,
    metadataPath: ports.metadataPath,
    authority: ports.authority,
    resources: ports.resources,
    authorizeResource: ports.authorizeResource,
    support: ports.support,
    readAgent: async (agentId) => {
      const record = await readAgent(agentId);
      if (!record) return undefined;
      return {
        id: record.id,
        provider: record.provider,
        model: record.config?.model,
        workspaceId: record.workspaceId,
        parentAgentId: record.labels?.["paseo.parent-agent-id"] ?? null,
        principalId: record.owner?.kind === "device" ? record.owner.principalId : undefined,
        nativeId: managerConversationBinding(record.persistence)?.nativeId,
        archived: "archivedAt" in record && !!record.archivedAt,
        remote:
          ports.agents.isRemoteModelProvider(record.provider) ||
          record.crossHostLocalWorker === true,
      };
    },
    readWorkspace: normalizedWorkspace,
    listWorkspaces: async () => {
      const result = await Promise.all(
        (await ports.workspaces.listAll()).map((workspace) =>
          normalizedWorkspace(workspace.workspaceId),
        ),
      );
      return result.filter((workspace): workspace is NonNullable<typeof workspace> => !!workspace);
    },
    createAnchor: async (resource, onCreated, authority) => {
      authority.assertScope({ kind: "host" });
      const workspace = await ports.createChat();
      authority.assertCurrent();
      const record = await stage(resource, workspace, "Manager", authority, {
        coordinator: authority.origin !== "delegated",
        onCreated: (agentId) => onCreated({ agentId, workspaceId: workspace.workspaceId }),
      });
      return { agentId: record.id, workspaceId: workspace.workspaceId };
    },
    stage: async (input, authority) => {
      const workspace = await ports.workspaces.get(input.workspaceId);
      if (!workspace || workspace.projectId !== input.projectId || workspace.archivedAt)
        throw new ManagerError("MANAGER_SCOPE_INVALID");
      const record = await stage(input.resource, workspace, input.title, authority, {
        parentAgentId: input.parentAgentId,
        onCreated: (agentId) =>
          input.onCreated({
            availability: "available",
            placement: {
              hostId: input.hostId,
              projectId: input.projectId,
              workspaceId: input.workspaceId,
              agentId,
              parentAgentId: input.parentAgentId,
            },
          }),
      });
      return runtime.inspect(
        {
          hostId: input.hostId,
          projectId: input.projectId,
          workspaceId: input.workspaceId,
          agentId: record.id,
          parentAgentId: input.parentAgentId,
        },
        authority,
      );
    },
    selectedKnowledge,
    capturePlacement: (workspace, authority) =>
      files.capturePlacement({ ...workspace, path: "." }, authority),
    peers: ports.peers?.runtime,
    projects: ports.projectCreation,
    adaptation: ports.adaptation,
    filterTaskForDelivery: async (task, manager, authority) => {
      const filtered = structuredClone(task);
      for (const item of filtered.proposal.sourceEvidence) {
        if (item.hostId !== ports.hostId) continue;
        const source = task.proposal.sources.find((candidate) => candidate.id === item.sourceId);
        try {
          if (!source) throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
          const context = runtime.store.getProjectContext(
            manager.id,
            source,
            authority.principalKey,
          );
          if (
            !context?.sources.some((selected) => managerDigest(selected) === managerDigest(source))
          )
            throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
          authority.assertScope({
            kind: "project",
            projectId: source.projectId,
            workspaceId: source.workspaceId,
            agentId: manager.agentId,
          });
          if (source.kind === "local") {
            const file = await files.readFile(source, authority, 32 * 1024 * 1024);
            authority.assertCurrent();
            if (file.revision !== item.revision)
              throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
            sourceSnapshots.set(sourceKey(source), {
              evidence: file.revision,
              source: managerDigest(source),
              maxBytes: 32 * 1024 * 1024,
            });
            files.assertFile(source, authority, item.revision!, item.digest!, 32 * 1024 * 1024);
          } else if (
            authority.principalKey !== "owner" ||
            !item.connectionGeneration ||
            ports.connectionGeneration(source.provider) !== item.connectionGeneration
          )
            throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
        } catch {
          authority.assertCurrent();
          item.availability = "stale";
          item.passages = [];
          item.limited = true;
        }
      }
      for (const output of filtered.deliverables) {
        if (output.hostId !== ports.hostId) continue;
        try {
          const file = await files.readFile(output, authority, 16 * 1024 * 1024);
          authority.assertCurrent();
          files.assertFile(
            output,
            authority,
            output.revision,
            output.digest,
            Math.max(file.bytes.length, 1),
          );
        } catch {
          authority.assertCurrent();
          output.availability = "stale";
        }
      }
      if (
        filtered.review?.status === "passed" &&
        (filtered.proposal.sourceEvidence.some((source) => source.availability !== "available") ||
          filtered.deliverables.some((output) => output.availability !== "available"))
      ) {
        filtered.review = {
          ...filtered.review,
          status: "stale",
          summary: "Selected sources or output changed. Review again.",
        };
      }
      return ports.peers
        ? ports.peers.filterTaskForDelivery(filtered, manager, authority)
        : filtered;
    },
    assertDeliveryCurrent: (manager, tasks, authority, projects) => {
      authority.assertScope(manager.scope);
      for (const project of projects)
        if (project.hostId === ports.hostId)
          files.assertPlacement({ ...project, path: "." }, authority);
      for (const task of tasks) {
        for (const item of task.proposal.sourceEvidence) {
          if (item.hostId !== ports.hostId) continue;
          if (item.availability !== "available") {
            if (item.passages.length) throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
            continue;
          }
          const source = task.proposal.sources.find((candidate) => candidate.id === item.sourceId);
          if (!source) throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
          if (source.kind === "local") assertSourceCurrent(source, item, authority, task);
          else {
            const context = runtime.store.getProjectContext(
              manager.id,
              source,
              authority.principalKey,
            );
            if (
              authority.principalKey !== "owner" ||
              ports.connectionGeneration(source.provider) !== item.connectionGeneration ||
              !context?.sources.some(
                (selected) => managerDigest(selected) === managerDigest(source),
              )
            )
              throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
          }
        }
        for (const output of task.deliverables)
          if (output.availability === "available" && output.hostId === ports.hostId)
            files.assertFile(
              output,
              authority,
              output.revision,
              output.digest,
              Math.max(output.sizeBytes, 1),
            );
      }
      ports.peers?.assertDeliveryCurrent(manager, tasks, authority, projects);
    },
    execution: {
      queue: ports.queue,
      ...evidence,
      interrupt: async (input, authority) => {
        const canonical = await ports.agents.readCommittedTimeline(input.agentId);
        const record = ports.agents.getAgent(input.agentId);
        authority.assertCurrent();
        if (
          !record?.activeForegroundTurnId ||
          !canonical.rows.some(
            (row) =>
              row.turnId === record.activeForegroundTurnId &&
              row.item.type === "user_message" &&
              row.item.clientMessageId === input.clientMessageId,
          )
        )
          throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
        await ports.agents.cancelAgentRun(input.agentId);
      },
      getActualLimits: async () => ({ reportedCost: false }),
    },
  });
  const turns = createManagerTurnBindings({
    authority: ports.authority,
    isCoordinator: (agentId) => ports.agents.isManagerCoordinator(agentId),
    activeTurnId: (agentId) => ports.agents.getAgent(agentId)?.activeForegroundTurnId ?? undefined,
    scope: async (agentId) => {
      const existing = runtime.store.findManagerForAgent(agentId, "owner");
      if (existing?.scope.kind === "host") return existing.scope;
      const record = await readAgent(agentId);
      const workspace = record?.workspaceId && (await normalizedWorkspace(record.workspaceId));
      if (!workspace || workspace.archived) throw new ManagerError("MANAGER_SCOPE_INVALID");
      return {
        kind: "project",
        projectId: workspace.projectId,
        workspaceId: workspace.workspaceId,
        agentId,
      };
    },
    resolve: async (agentId, authority) => {
      const existing = runtime.store.findManagerForAgent(agentId, authority.principalKey);
      if (existing) return existing;
      const record = await readAgent(agentId);
      const workspace = record?.workspaceId && (await normalizedWorkspace(record.workspaceId));
      if (!workspace || workspace.archived) throw new ManagerError("MANAGER_SCOPE_INVALID");
      return runtime.service.resolve(
        {
          kind: "project",
          projectId: workspace.projectId,
          workspaceId: workspace.workspaceId,
          agentId,
        },
        authority,
      );
    },
    setRole: async (agentId, enabled, assertCurrent, contextKey) => {
      await ports.agents.setManagerCoordinatorRole(
        agentId,
        enabled,
        {
          assertCurrent,
          recheck: async () => {
            assertCurrent();
          },
        },
        contextKey,
      );
    },
    currentTurn: async (agentId) => {
      const record = ports.agents.getAgent(agentId);
      if (!record?.activeForegroundTurnId) return undefined;
      const turnId = record.activeForegroundTurnId;
      const canonical = await ports.agents.readCommittedTimeline(agentId);
      const actual = ports.agents.getAgent(agentId);
      const nativeId = managerConversationBinding(actual?.persistence)?.nativeId;
      if (actual?.activeForegroundTurnId !== turnId || !nativeId) return undefined;
      return {
        turnId,
        nativeId,
        principalId: actual.restartRecovery?.principalId,
        messageIds: canonical.rows.flatMap((row) =>
          row.turnId === turnId && row.item.type === "user_message" && row.item.clientMessageId
            ? [row.item.clientMessageId]
            : [],
        ),
      };
    },
  });
  const control = createManagerHostControl({
    service: runtime.service,
    authority: ports.authority,
    support: ports.support,
    prepareTurn: turns.prepare,
  });
  const tools: ManagerToolPorts = {
    service: runtime.service,
    resolveCaller: turns.resolveCaller,
    assertCallerCurrent: turns.assertCallerCurrent,
  };
  ports.queue.setManagerHooks(runtime.service.getQueueHooks());
  let disposal: Promise<void> | undefined;
  return {
    ...runtime,
    files,
    evidence,
    selectedKnowledge,
    assertSourceCurrent,
    assertNativeSourceCurrent,
    async nativeCatalogue(publicPin: string, authority: ManagerAuthority) {
      authority.assertScope({ kind: "host" });
      let collected = await collectCataloguePlacements(authority, false);
      if (collected.stale) {
        // Something changed between the cached walk and now: rebuild once from the registry.
        catalogueCache = undefined;
        collected = await collectCataloguePlacements(authority, true);
      }
      const projects = collected.projects;
      const resources = await ports.resources({ kind: "host" }, authority);
      authority.assertCurrent();
      for (const project of projects) files.assertPlacement({ ...project, path: "." }, authority);
      return {
        hostId: ports.hostId,
        publicPin,
        projects,
        resources: resources.resources,
        limits: resources.limits,
        incomplete: resources.incomplete || projects.length === CATALOGUE_PROJECT_LIMIT,
        readAt: new Date().toISOString(),
      };
    },
    async nativeSelectedKnowledge(sourceIds: string[], authority: ManagerAuthority) {
      authority.assertScope({ kind: "host" });
      const placements: { hostId: string; projectId: string; workspaceId: string }[] = [];
      for (const workspace of await ports.workspaces.listAll()) {
        const actual = await normalizedWorkspace(workspace.workspaceId);
        authority.assertCurrent();
        if (!actual || actual.archived) continue;
        const context = runtime.store.getExistingProjectContext(actual, authority.principalKey);
        if (!context?.sources.some((source) => sourceIds.includes(source.id))) continue;
        await files.capturePlacement({ ...actual, path: "." }, authority);
        placements.push(actual);
      }
      const identity: import("@getpaseo/protocol/manager").ManagerIdentity = {
        id: "native-selected-knowledge",
        hostId: ports.hostId,
        agentId: "native-selected-knowledge",
        workspaceId: "native-selected-knowledge",
        scope: { kind: "host" },
      };
      nativeKnowledgeIdentities.set(identity, placements);
      try {
        return await localSelectedKnowledge(identity, sourceIds, authority);
      } finally {
        nativeKnowledgeIdentities.delete(identity);
      }
    },
    control,
    tools,
    async restore() {
      await runtime.service.restore();
    },
    dispose() {
      disposal ??= (async () => {
        turns.dispose();
        runtime.service.dispose();
        await evidence.dispose();
        await runtime.service.settled();
        files.dispose();
        stopProjectMutations?.();
        stopWorkspaceMutations?.();
        catalogueCache = undefined;
        runtime.store.close();
      })();
      return disposal;
    },
  };
}
