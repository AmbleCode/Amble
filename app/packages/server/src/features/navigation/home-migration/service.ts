import { promises as fs } from "node:fs";
import path from "node:path";

import type { Logger } from "pino";
import { z } from "zod";
import { WorkspaceLabelDefinitionSchema } from "@getpaseo/protocol/messages";
import {
  workspaceLabelKey,
  type WorkspaceLabelDefinition,
} from "@getpaseo/protocol/workspace-labels";

import { writeJsonFileAtomic } from "../../../server/atomic-file.js";
import { AgentStorage, type StoredAgentRecord } from "../../../server/agent/agent-storage.js";
import {
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
  createPersistedProjectRecord,
  createPersistedWorkspaceRecord,
  type PersistedProjectRecord,
  type PersistedWorkspaceRecord,
} from "../../../server/workspace-registry.js";
import {
  generateProjectId,
  generateWorkspaceId,
} from "../../../server/workspace-registry-model.js";
import { areEquivalentPaths } from "../../../utils/path.js";

export class HomeMigrationError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "HomeMigrationError";
  }
}

export interface HomeMigrationFailure {
  kind: "workspace";
  id: string;
  message: string;
}

export interface HomeMigrationWarning {
  id: string;
  message: string;
}

export interface HomeMigrationCounts {
  imported: number;
  reused: number;
}

export interface HomeMigrationAgentCounts {
  imported: number;
  alreadyPresent: number;
  skippedInternal: number;
}

export interface HomeMigrationReport {
  sourceHome: string;
  targetHome: string;
  dryRun: boolean;
  projects: HomeMigrationCounts;
  workspaces: HomeMigrationCounts;
  workspaceLabels: HomeMigrationCounts;
  agents: HomeMigrationAgentCounts;
  failures: HomeMigrationFailure[];
  warnings: HomeMigrationWarning[];
}

export interface MigrateHomeInput {
  sourceHome: string;
  targetHome: string;
  logger: Logger;
  dryRun?: boolean;
}

/**
 * Copies agent records, projects and workspaces from another coding-agent
 * app's home into the target home. Only additive: existing target records are
 * reused by path (projects, workspaces) or by agent id and provider session
 * handle (agents), never overwritten.
 *
 * Runs against a stopped daemon. The caller owns that guarantee.
 */
export async function migrateHome(input: MigrateHomeInput): Promise<HomeMigrationReport> {
  const dryRun = input.dryRun === true;
  const sourceHome = path.resolve(input.sourceHome);
  const targetHome = path.resolve(input.targetHome);

  if (sourceHome === targetHome) {
    throw new HomeMigrationError("same_home", "Source and target home are the same directory");
  }
  await assertSourceHome(sourceHome);

  const sourceAgents = await loadSourceAgents(sourceHome, input.logger);
  const sourceProjects = await loadSourceProjects(sourceHome, input.logger);
  const sourceWorkspaces = await loadSourceWorkspaces(sourceHome, input.logger);

  const targetAgentStorage = new AgentStorage(path.join(targetHome, "agents"), input.logger);
  const targetProjectRegistry = new FileBackedProjectRegistry(
    path.join(targetHome, "projects", "projects.json"),
    input.logger,
  );
  const targetWorkspaceRegistry = new FileBackedWorkspaceRegistry(
    path.join(targetHome, "projects", "workspaces.json"),
    input.logger,
  );
  await targetAgentStorage.initialize();
  await targetProjectRegistry.initialize();
  await targetWorkspaceRegistry.initialize();

  const warnings: HomeMigrationWarning[] = [];
  const failures: HomeMigrationFailure[] = [];

  const projects = await migrateProjects({
    sourceProjects,
    targetRegistry: targetProjectRegistry,
    dryRun,
  });
  const workspaces = await migrateWorkspaces({
    sourceWorkspaces,
    targetRegistry: targetWorkspaceRegistry,
    projectIdMap: projects.projectIdMap,
    dryRun,
    failures,
  });
  const workspaceLabels = await migrateWorkspaceLabels({
    sourceHome,
    targetHome,
    dryRun,
    warnings,
  });
  const agents = await migrateAgents({
    sourceAgents,
    targetStorage: targetAgentStorage,
    workspaceIdMap: workspaces.workspaceIdMap,
    dryRun,
    warnings,
  });

  return {
    sourceHome,
    targetHome,
    dryRun,
    projects: projects.counts,
    workspaces: workspaces.counts,
    workspaceLabels,
    agents,
    failures,
    warnings,
  };
}

async function assertSourceHome(sourceHome: string): Promise<void> {
  const stats = await fs.stat(sourceHome).catch(() => null);
  if (!stats?.isDirectory()) {
    throw new HomeMigrationError("source_missing", `Source home does not exist: ${sourceHome}`);
  }
  const hasAgents = await isDirectory(path.join(sourceHome, "agents"));
  const hasProjects = await isFile(path.join(sourceHome, "projects", "projects.json"));
  if (!hasAgents && !hasProjects) {
    throw new HomeMigrationError(
      "source_empty",
      `Source home has no agents or projects to migrate: ${sourceHome}`,
    );
  }
}

async function loadSourceAgents(sourceHome: string, logger: Logger): Promise<StoredAgentRecord[]> {
  const storage = new AgentStorage(path.join(sourceHome, "agents"), logger);
  await storage.initialize();
  return storage.listAll();
}

async function loadSourceProjects(
  sourceHome: string,
  logger: Logger,
): Promise<PersistedProjectRecord[]> {
  const registry = new FileBackedProjectRegistry(
    path.join(sourceHome, "projects", "projects.json"),
    logger,
  );
  await registry.initialize();
  return registry.list();
}

async function loadSourceWorkspaces(
  sourceHome: string,
  logger: Logger,
): Promise<PersistedWorkspaceRecord[]> {
  const registry = new FileBackedWorkspaceRegistry(
    path.join(sourceHome, "projects", "workspaces.json"),
    logger,
  );
  await registry.initialize();
  return registry.listAll();
}

async function migrateProjects(input: {
  sourceProjects: ReadonlyArray<PersistedProjectRecord>;
  targetRegistry: FileBackedProjectRegistry;
  dryRun: boolean;
}): Promise<{ counts: HomeMigrationCounts; projectIdMap: Map<string, string> }> {
  const targetProjects = await input.targetRegistry.list();
  const projectIdMap = new Map<string, string>();
  let imported = 0;
  let reused = 0;

  for (const source of input.sourceProjects) {
    const existing = findProjectByRoot(targetProjects, source.rootPath);
    if (existing) {
      projectIdMap.set(source.projectId, existing.projectId);
      reused += 1;
      continue;
    }

    const projectId = input.dryRun ? source.projectId : allocateProjectId(targetProjects);
    const record = createPersistedProjectRecord({
      projectId,
      rootPath: source.rootPath,
      kind: source.kind,
      displayName: source.displayName,
      customName: source.customName,
      projectKey: source.projectKey,
      customIconRevision: source.customIconRevision,
      createdAt: source.createdAt,
      updatedAt: source.updatedAt,
      archivedAt: source.archivedAt,
    });
    if (!input.dryRun) {
      await input.targetRegistry.upsert(record);
    }
    targetProjects.push(record);
    projectIdMap.set(source.projectId, projectId);
    imported += 1;
  }

  return { counts: { imported, reused }, projectIdMap };
}

async function migrateWorkspaces(input: {
  sourceWorkspaces: ReadonlyArray<PersistedWorkspaceRecord>;
  targetRegistry: FileBackedWorkspaceRegistry;
  projectIdMap: ReadonlyMap<string, string>;
  dryRun: boolean;
  failures: HomeMigrationFailure[];
}): Promise<{ counts: HomeMigrationCounts; workspaceIdMap: Map<string, string> }> {
  const targetWorkspaces = await input.targetRegistry.listAll();
  const workspaceIdMap = new Map<string, string>();
  let imported = 0;
  let reused = 0;

  for (const source of input.sourceWorkspaces) {
    const existing = findWorkspaceByCwd(targetWorkspaces, source.cwd);
    if (existing) {
      workspaceIdMap.set(source.workspaceId, existing.workspaceId);
      reused += 1;
      continue;
    }

    const projectId = source.projectId === null ? null : input.projectIdMap.get(source.projectId);
    if (projectId === undefined) {
      input.failures.push({
        kind: "workspace",
        id: source.workspaceId,
        message: `Project ${source.projectId} is missing from the source home`,
      });
      continue;
    }

    const workspaceId = input.dryRun ? source.workspaceId : allocateWorkspaceId(targetWorkspaces);
    const record = createPersistedWorkspaceRecord({
      workspaceId,
      projectId,
      cwd: source.cwd,
      kind: source.kind,
      displayName: source.displayName,
      title: source.title,
      branch: source.branch,
      worktreeRoot: source.worktreeRoot,
      baseBranch: source.baseBranch,
      isPaseoOwnedWorktree: source.isPaseoOwnedWorktree,
      mainRepoRoot: source.mainRepoRoot,
      createdAt: source.createdAt,
      updatedAt: source.updatedAt,
      archivedAt: source.archivedAt,
      autoArchivedChangeRequestUrl: source.autoArchivedChangeRequestUrl,
      pinnedAt: source.pinnedAt,
      labels: source.labels,
      ...(source.untrustedSource ? { untrustedSource: source.untrustedSource } : {}),
    });
    if (!input.dryRun) {
      await input.targetRegistry.upsert(record);
    }
    targetWorkspaces.push(record);
    workspaceIdMap.set(source.workspaceId, workspaceId);
    imported += 1;
  }

  return { counts: { imported, reused }, workspaceIdMap };
}

async function migrateWorkspaceLabels(input: {
  sourceHome: string;
  targetHome: string;
  dryRun: boolean;
  warnings: HomeMigrationWarning[];
}): Promise<HomeMigrationCounts> {
  const sourceLabels = await readWorkspaceLabelCatalog(
    path.join(input.sourceHome, "projects", "workspace-labels.json"),
  );
  if (sourceLabels.length === 0) {
    return { imported: 0, reused: 0 };
  }

  const targetCatalogPath = path.join(input.targetHome, "projects", "workspace-labels.json");
  if (await isFile(path.join(input.targetHome, "projects", "workspace-labels.transaction.json"))) {
    input.warnings.push({
      id: "workspace-labels",
      message:
        "Target home has a pending workspace-label transaction; start the daemon once before migrating labels",
    });
    return { imported: 0, reused: 0 };
  }

  const targetLabels = await readWorkspaceLabelCatalog(targetCatalogPath);
  const knownKeys = new Set(targetLabels.map((label) => workspaceLabelKey(label.name)));
  const merged = [...targetLabels];
  let imported = 0;
  let reused = 0;
  for (const label of sourceLabels) {
    const key = workspaceLabelKey(label.name);
    if (knownKeys.has(key)) {
      reused += 1;
      continue;
    }
    knownKeys.add(key);
    merged.push(label);
    imported += 1;
  }

  if (!input.dryRun && imported > 0) {
    await writeJsonFileAtomic(targetCatalogPath, merged);
  }
  return { imported, reused };
}

async function readWorkspaceLabelCatalog(filePath: string): Promise<WorkspaceLabelDefinition[]> {
  let raw: string;
  try {
    raw = await fs.readFile(filePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }

  try {
    return z.array(WorkspaceLabelDefinitionSchema).parse(JSON.parse(raw));
  } catch {
    throw new HomeMigrationError(
      "workspace_labels_invalid",
      `Workspace label catalog is unreadable: ${filePath}`,
    );
  }
}

async function migrateAgents(input: {
  sourceAgents: ReadonlyArray<StoredAgentRecord>;
  targetStorage: AgentStorage;
  workspaceIdMap: ReadonlyMap<string, string>;
  dryRun: boolean;
  warnings: HomeMigrationWarning[];
}): Promise<HomeMigrationAgentCounts> {
  const targetAgents = await input.targetStorage.listAll();
  const targetIds = new Set(targetAgents.map((record) => record.id));
  const importedHandles = collectImportedSessionHandles(targetAgents);
  let imported = 0;
  let alreadyPresent = 0;
  let skippedInternal = 0;

  for (const source of input.sourceAgents) {
    if (source.internal) {
      skippedInternal += 1;
      continue;
    }
    if (targetIds.has(source.id) || isSessionAlreadyImported(source, importedHandles)) {
      alreadyPresent += 1;
      continue;
    }

    const record: StoredAgentRecord = { ...source };
    if (source.workspaceId) {
      const mappedWorkspaceId = input.workspaceIdMap.get(source.workspaceId);
      if (mappedWorkspaceId) {
        record.workspaceId = mappedWorkspaceId;
      } else {
        delete record.workspaceId;
        input.warnings.push({
          id: source.id,
          message: `Workspace ${source.workspaceId} was not migrated; the daemon will re-attribute this agent from its working directory`,
        });
      }
    }
    if (!(await isDirectory(record.cwd))) {
      input.warnings.push({
        id: source.id,
        message: `Working directory does not exist on this machine: ${record.cwd}`,
      });
    }

    if (!input.dryRun) {
      await input.targetStorage.upsert(record);
    }
    targetIds.add(record.id);
    for (const key of sessionHandleKeys(record.provider, record.persistence)) {
      importedHandles.add(key);
    }
    imported += 1;
  }

  return { imported, alreadyPresent, skippedInternal };
}

function findProjectByRoot(
  projects: ReadonlyArray<PersistedProjectRecord>,
  rootPath: string,
): PersistedProjectRecord | null {
  const matches = projects.filter((project) => areEquivalentPaths(project.rootPath, rootPath));
  return matches.find((project) => !project.archivedAt) ?? matches[0] ?? null;
}

function findWorkspaceByCwd(
  workspaces: ReadonlyArray<PersistedWorkspaceRecord>,
  cwd: string,
): PersistedWorkspaceRecord | null {
  const matches = workspaces.filter((workspace) => areEquivalentPaths(workspace.cwd, cwd));
  return matches.find((workspace) => !workspace.archivedAt) ?? matches[0] ?? null;
}

function allocateProjectId(projects: ReadonlyArray<PersistedProjectRecord>): string {
  for (;;) {
    const projectId = generateProjectId();
    if (!projects.some((project) => project.projectId === projectId)) {
      return projectId;
    }
  }
}

function allocateWorkspaceId(workspaces: ReadonlyArray<PersistedWorkspaceRecord>): string {
  for (;;) {
    const workspaceId = generateWorkspaceId();
    if (!workspaces.some((workspace) => workspace.workspaceId === workspaceId)) {
      return workspaceId;
    }
  }
}

function collectImportedSessionHandles(records: ReadonlyArray<StoredAgentRecord>): Set<string> {
  const handles = new Set<string>();
  for (const record of records) {
    for (const key of sessionHandleKeys(record.provider, record.persistence)) {
      handles.add(key);
    }
  }
  return handles;
}

function isSessionAlreadyImported(
  source: StoredAgentRecord,
  importedHandles: ReadonlySet<string>,
): boolean {
  return sessionHandleKeys(source.provider, source.persistence).some((key) =>
    importedHandles.has(key),
  );
}

function sessionHandleKeys(
  provider: string,
  persistence: StoredAgentRecord["persistence"],
): string[] {
  if (!persistence) {
    return [];
  }
  const keys = [providerSessionKey(provider, persistence.sessionId)];
  if (typeof persistence.nativeHandle === "string" && persistence.nativeHandle) {
    keys.push(providerSessionKey(provider, persistence.nativeHandle));
  }
  return keys;
}

function providerSessionKey(provider: string, handle: string): string {
  return `${provider}\0${handle}`;
}

async function isDirectory(targetPath: string): Promise<boolean> {
  const stats = await fs.stat(targetPath).catch(() => null);
  return stats?.isDirectory() ?? false;
}

async function isFile(targetPath: string): Promise<boolean> {
  const stats = await fs.stat(targetPath).catch(() => null);
  return stats?.isFile() ?? false;
}
