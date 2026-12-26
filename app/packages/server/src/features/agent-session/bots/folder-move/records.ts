// Points a Bot's saved records at its folder's new place, or back again. Every change is the same
// path mapping, so running it twice or in reverse is safe after an interruption.
import { createHash } from "node:crypto";
import path from "node:path";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";
import type { StoredAgentRecord } from "../../../../server/agent/agent-storage.js";
import { captureRestartPlacement } from "../../../../server/agent/restart-recovery/placement.js";
import type {
  PersistedProjectRecord,
  PersistedWorkspaceRecord,
} from "../../../../server/workspace-registry.js";
import { areEquivalentPaths } from "../../../../utils/path.js";
import type { BotsResponsibilityPersistence } from "../responsibilities/contracts.js";
import { BotsResponsibilityStateSchema } from "../responsibilities/contracts.js";

export interface RecordPorts {
  workspaces: {
    list(): Promise<PersistedWorkspaceRecord[]>;
    upsert(record: PersistedWorkspaceRecord): Promise<void>;
  };
  projects: { get(projectId: string): Promise<PersistedProjectRecord | null> };
  agents: {
    list(): Promise<StoredAgentRecord[]>;
    upsert(record: StoredAgentRecord): Promise<void>;
  };
  schedules: {
    list(): Promise<StoredSchedule[]>;
    update(id: string, change: (schedule: StoredSchedule) => StoredSchedule): Promise<unknown>;
  };
  responsibilities: Pick<BotsResponsibilityPersistence, "load" | "save">;
}

/** The folder relative path of `target`, or null when it is not the folder or inside it. */
export function relativeTo(folder: string, target: string): string | null {
  if (areEquivalentPaths(folder, target)) return "";
  const relative = path.relative(folder, target);
  return relative && !relative.startsWith("..") && !path.isAbsolute(relative) ? relative : null;
}

export function mapPath(from: string, to: string, target: string): string {
  const relative = relativeTo(from, target);
  if (relative === null) return target;
  return relative === "" ? to : path.join(to, relative);
}

const mapHandle = <T extends { metadata?: Record<string, unknown> } | null | undefined>(
  handle: T,
  move: (value: string) => string,
): T => {
  const cwd = handle?.metadata?.cwd;
  if (!handle || typeof cwd !== "string" || move(cwd) === cwd) return handle;
  return { ...handle, metadata: { ...handle.metadata, cwd: move(cwd) } };
};

/** An agent record with every folder it names mapped; the same object when it names none. */
export function mapAgentRecord(
  record: StoredAgentRecord,
  from: string,
  to: string,
): StoredAgentRecord {
  const move = (value: string) => mapPath(from, to, value);
  const persistence = mapHandle(record.persistence, move);
  const managerContext = record.managerContext && {
    ...record.managerContext,
    ordinary: mapHandle(record.managerContext.ordinary, move),
    predecessors: record.managerContext.predecessors.map((handle) => mapHandle(handle, move)),
  };
  const cwd = move(record.cwd);
  const unchanged =
    cwd === record.cwd &&
    persistence === record.persistence &&
    (!record.managerContext ||
      JSON.stringify(managerContext) === JSON.stringify(record.managerContext));
  if (unchanged) return record;
  return {
    ...record,
    cwd,
    ...(record.persistence !== undefined ? { persistence } : {}),
    ...(managerContext ? { managerContext } : {}),
  };
}

/** The same digest the responsibility approval saved: exact placement plus the agent's owner. */
export function placementDigest(input: {
  workspace: PersistedWorkspaceRecord;
  project: PersistedProjectRecord;
  workspaceCwd: string;
  record: Pick<StoredAgentRecord, "owner">;
  executionCwd: string;
}): string {
  const { placement } = captureRestartPlacement({
    workspaceId: input.workspace.workspaceId,
    projectId: input.project.projectId,
    workspaceCwd: input.workspaceCwd,
    projectRoot: input.project.rootPath,
    executionCwd: input.executionCwd,
  });
  return createHash("sha256")
    .update(JSON.stringify({ placement, owner: input.record.owner ?? null }))
    .digest("hex");
}

/**
 * Responsibilities are saved per creator: the Owner's under "owner", a Bot's own under
 * `agent:<id>`, and those a Bot creates only ever target itself. So only the Owner's store and
 * those of the agents working in this folder can name them; another Bot's store is never read.
 */
const creatorsFor = (agentIds: Iterable<string>) => [
  "owner",
  ...[...agentIds].map((id) => `agent:${id}`),
];

/** Agents whose record or workspace is in one of these folders. */
export async function agentsIn(
  ports: Pick<RecordPorts, "agents" | "workspaces">,
  ...folders: string[]
): Promise<StoredAgentRecord[]> {
  const within = (target: string) => folders.some((folder) => relativeTo(folder, target) !== null);
  const workspaces = new Set(
    (await ports.workspaces.list())
      .filter((workspace) => within(workspace.cwd))
      .map((workspace) => workspace.workspaceId),
  );
  return (await ports.agents.list()).filter(
    (record) =>
      within(record.cwd) ||
      (record.workspaceId !== undefined && workspaces.has(record.workspaceId)),
  );
}

/** Reads every approval store a switch would need, so a damaged one is found before it starts. */
export async function assertApprovalsReadable(
  ports: RecordPorts,
  records: readonly StoredAgentRecord[],
): Promise<void> {
  for (const creator of creatorsFor(records.map((record) => record.id))) {
    const loaded = await ports.responsibilities.load(creator);
    if (loaded !== null) BotsResponsibilityStateSchema.parse(loaded);
  }
}

export interface Rebinding {
  creator: string;
  responsibilityId: string;
  agentId: string;
  fromPlacement: string;
  toPlacement: string;
}

/**
 * Carries an approval to the moved folder only when it was an exact, valid approval of the folder
 * being left. Nothing else in it changes: status, scope, sources, budget, expiry, principal and
 * grant stay as they were, and an approval that did not match before still does not match after.
 * Both folders must exist, which they do because the original is kept.
 */
async function rebindResponsibilities(
  ports: RecordPorts,
  from: string,
  to: string,
  audit: (rebinding: Rebinding) => Promise<void>,
): Promise<void> {
  const agents = new Map((await ports.agents.list()).map((record) => [record.id, record]));
  const workspaces = new Map(
    (await ports.workspaces.list()).map((workspace) => [workspace.workspaceId, workspace]),
  );
  const concerned = (await agentsIn(ports, from, to)).map((record) => record.id);
  for (const creator of creatorsFor(concerned))
    await rebindCreator(ports, creator, agents, workspaces, from, to, audit);
}

async function rebindCreator(
  ports: RecordPorts,
  creator: string,
  agents: ReadonlyMap<string, StoredAgentRecord>,
  workspaces: ReadonlyMap<string, PersistedWorkspaceRecord>,
  from: string,
  to: string,
  audit: (rebinding: Rebinding) => Promise<void>,
): Promise<void> {
  const loaded = await ports.responsibilities.load(creator);
  if (loaded === null) return;
  const state = BotsResponsibilityStateSchema.parse(loaded);
  const rebound: Rebinding[] = [];
  for (const responsibility of state.records) {
    const { target } = responsibility.authority;
    const record = agents.get(target.agentId);
    if (!record?.workspaceId || record.workspaceId !== target.workspaceId) continue;
    const workspace = workspaces.get(record.workspaceId);
    if (!workspace?.projectId) continue;
    // A switch that was interrupted may have changed either record already.
    const leaving = (value: string) => mapPath(to, from, value);
    const arriving = (value: string) => mapPath(from, to, leaving(value));
    if (arriving(record.cwd) === leaving(record.cwd)) continue;
    const project = await ports.projects.get(workspace.projectId);
    if (!project) continue;
    const digestOf = (move: (value: string) => string) =>
      placementDigest({
        workspace,
        project,
        record,
        workspaceCwd: move(workspace.cwd),
        executionCwd: move(record.cwd),
      });
    const fromPlacement = digestOf(leaving);
    if (responsibility.authority.executionPlacement !== fromPlacement) continue;
    const toPlacement = digestOf(arriving);
    responsibility.authority = { ...responsibility.authority, executionPlacement: toPlacement };
    rebound.push({
      creator,
      responsibilityId: responsibility.id,
      agentId: record.id,
      fromPlacement,
      toPlacement,
    });
  }
  if (rebound.length === 0) return;
  // The audit line is written first: a rebinding can never happen without its record.
  for (const rebinding of rebound) await audit(rebinding);
  await ports.responsibilities.save(creator, state, () => {});
}

/** Changes every saved record from `from` to `to`. Both folders must exist. */
export async function switchRecords(
  ports: RecordPorts,
  from: string,
  to: string,
  audit: (rebinding: Rebinding) => Promise<void>,
): Promise<void> {
  // Approvals first, while a record's folder still says which way it is going.
  await rebindResponsibilities(ports, from, to, audit);
  for (const workspace of await ports.workspaces.list()) {
    const cwd = mapPath(from, to, workspace.cwd);
    if (cwd !== workspace.cwd)
      await ports.workspaces.upsert({ ...workspace, cwd, updatedAt: new Date().toISOString() });
  }
  for (const record of await ports.agents.list()) {
    const mapped = mapAgentRecord(record, from, to);
    if (mapped !== record) await ports.agents.upsert(mapped);
  }
  for (const schedule of await ports.schedules.list()) {
    if (schedule.target.type !== "new-agent") continue;
    if (mapPath(from, to, schedule.target.config.cwd) === schedule.target.config.cwd) continue;
    await ports.schedules.update(schedule.id, (current) =>
      current.target.type === "new-agent"
        ? {
            ...current,
            target: {
              ...current.target,
              config: {
                ...current.target.config,
                cwd: mapPath(from, to, current.target.config.cwd),
              },
            },
          }
        : current,
    );
  }
}
