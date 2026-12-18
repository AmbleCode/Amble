import path from "node:path";
import type { CheckpointRestoreAuthority } from "../cloud-workspace-checkpoints/index.js";
import type { HostDirectoryOffer } from "@getpaseo/protocol/host-directory";
import type { OwnerInvitation } from "@getpaseo/protocol/remote-access";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";
import type { CloudRuntimeAssemblyHost } from "./assembly.js";
import type { CloudRuntimeAdmission } from "./admission.js";

interface TerminalLike {
  id: string;
  getExitInfo(): unknown;
}

/** The host primitives the in-VM runtime needs; bootstrap passes the real owners. */
export interface CloudRuntimeHostDeps {
  paseoHome: string;
  computerId: string;
  projects: Pick<ProjectRegistry, "get"> & {
    subscribeToMutations?: (
      listener: (m: { projectId: string }) => void | Promise<void>,
    ) => () => void;
  };
  workspaces: Pick<WorkspaceRegistry, "get" | "listAll"> & {
    subscribeToMutations?: (
      listener: (m: { workspaceId: string }) => void | Promise<void>,
    ) => () => void;
  };
  agentManager: {
    getCloudRuntimeActiveWorkCount(): number;
    flushCloudRuntimePersistence(): Promise<void>;
    listAgents(options: { includeInternal: boolean }): Array<{
      id: string;
      lifecycle: string;
      pendingReplacement: boolean;
    }>;
    cancelAgentRun(agentId: string): Promise<{ status: string }>;
  };
  terminalManager: {
    listDirectories(): string[];
    getTerminals(cwd: string): Promise<TerminalLike[]>;
    killTerminalAndWait(id: string): Promise<unknown>;
  };
  scriptRuntimeStore: {
    listForWorkspace(workspaceId: string): Array<{ lifecycle: string; terminalId: string }>;
  };
  privatePreview: { activeSessionCount(): number; stopActiveSessions(): Promise<void> };
  flushStorage(): Promise<void>;
  /** This host's schedules; only status and due time are read. */
  schedules?: {
    list(): Promise<ReadonlyArray<{ status: string; nextRunAt: string | null }>>;
  };
  connectionOffer(): HostDirectoryOffer;
  createInvitation(signal: AbortSignal): Promise<OwnerInvitation>;
  now?: () => number;
}

/**
 * Observes the actual project and workspace registries so a mutation to the materialized
 * target retires the restore authority before any final read can be trusted.
 */
function materializationScope(
  deps: CloudRuntimeHostDeps,
  target: Parameters<NonNullable<CloudRuntimeAssemblyHost["acquireMaterializationScope"]>>[0],
  admissionAuthority: CheckpointRestoreAuthority,
): Promise<CheckpointRestoreAuthority | null> {
  const { projects, workspaces } = deps;
  const root = path.join(deps.paseoHome, "cloud-project");
  return (async () => {
    if (
      typeof workspaces.subscribeToMutations !== "function" ||
      typeof projects.subscribeToMutations !== "function" ||
      target.computerId !== deps.computerId ||
      target.scope.cloudComputerId !== target.computerId ||
      target.scope.projectId !== target.projectId ||
      target.workspaceId !== `cloud-${target.computerId}` ||
      target.root !== root
    )
      return null;
    const retired = new AbortController();
    const signal = AbortSignal.any([admissionAuthority.signal, retired.signal]);
    const observers: Array<() => void> = [];
    let disposed = false;
    let transferred = false;
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      signal.removeEventListener("abort", dispose);
      retired.abort();
      for (const stop of observers.splice(0)) {
        try {
          stop();
        } catch {
          /* Continue observer cleanup. */
        }
      }
    };
    const invalidate = () => {
      retired.abort();
      admissionAuthority.dispose();
    };
    const observe = (stop: () => void) => {
      if (disposed) {
        try {
          stop();
        } catch {
          /* Already retired during subscription. */
        }
      } else observers.push(stop);
    };
    signal.addEventListener("abort", dispose, { once: true });
    try {
      if (signal.aborted || !admissionAuthority.current()) return null;
      observe(
        projects.subscribeToMutations((mutation) => {
          if (mutation.projectId === target.projectId) invalidate();
        }),
      );
      observe(
        workspaces.subscribeToMutations((mutation) => {
          if (mutation.workspaceId === target.workspaceId) invalidate();
        }),
      );
      const project = await projects.get(target.projectId);
      const workspace = await workspaces.get(target.workspaceId);
      const current = () =>
        !disposed &&
        !signal.aborted &&
        admissionAuthority.current() &&
        project?.projectId === target.projectId &&
        !project.archivedAt &&
        project.rootPath === target.root &&
        workspace?.workspaceId === target.workspaceId &&
        !workspace.archivedAt &&
        workspace.projectId === target.projectId &&
        workspace.cwd === target.root;
      if (!current()) return null;
      transferred = true;
      return { signal, current, dispose };
    } finally {
      if (!transferred) dispose();
    }
  })();
}

/** The earliest due time among active schedules. An unreadable store reports nothing. */
export async function nextScheduledWake(
  schedules: CloudRuntimeHostDeps["schedules"],
): Promise<string | null> {
  if (!schedules) return null;
  let earliest = Infinity;
  try {
    for (const schedule of await schedules.list()) {
      if (schedule.status !== "active" || !schedule.nextRunAt) continue;
      const due = Date.parse(schedule.nextRunAt);
      if (Number.isFinite(due) && due < earliest) earliest = due;
    }
  } catch {
    return null;
  }
  return earliest === Infinity ? null : new Date(earliest).toISOString();
}

export function createCloudRuntimeHost(
  deps: CloudRuntimeHostDeps,
  _admission?: CloudRuntimeAdmission,
): CloudRuntimeAssemblyHost {
  const now = deps.now ?? Date.now;
  let lastActivityAt = now();
  const liveTerminals = async () => {
    const terminals = new Map<string, TerminalLike>();
    for (const cwd of deps.terminalManager.listDirectories()) {
      for (const terminal of await deps.terminalManager.getTerminals(cwd))
        if (!terminal.getExitInfo()) terminals.set(terminal.id, terminal);
    }
    return terminals;
  };
  return {
    acquireMaterializationScope: (target, authority) =>
      materializationScope(deps, target, authority),
    workload: async () => {
      const terminals = await liveTerminals();
      const scriptIds = new Set<string>();
      for (const workspace of await deps.workspaces.listAll()) {
        for (const script of deps.scriptRuntimeStore.listForWorkspace(workspace.workspaceId)) {
          if (script.lifecycle === "running" && terminals.has(script.terminalId))
            scriptIds.add(script.terminalId);
        }
      }
      const activeAgents = deps.agentManager.getCloudRuntimeActiveWorkCount();
      const activePreviews = deps.privatePreview.activeSessionCount();
      if (activeAgents || terminals.size || activePreviews) lastActivityAt = now();
      return {
        activeAgents,
        activeTerminals: terminals.size - scriptIds.size,
        activeScripts: scriptIds.size,
        activePreviews,
        lastActivityAt: new Date(lastActivityAt).toISOString(),
        trustworthy: true,
      };
    },
    stopActive: async (signal) => {
      for (const agent of deps.agentManager.listAgents({ includeInternal: true })) {
        if (signal.aborted) throw new Error("CLOUD_RUNTIME_CANCELED");
        if (
          agent.lifecycle === "running" ||
          agent.lifecycle === "initializing" ||
          agent.pendingReplacement
        ) {
          const result = await deps.agentManager.cancelAgentRun(agent.id);
          if (result.status === "refused") throw new Error("CLOUD_RUNTIME_STOP_REFUSED");
        }
      }
      for (const terminal of (await liveTerminals()).values()) {
        if (signal.aborted) throw new Error("CLOUD_RUNTIME_CANCELED");
        await deps.terminalManager.killTerminalAndWait(terminal.id);
      }
      await deps.privatePreview.stopActiveSessions();
      await deps.agentManager.flushCloudRuntimePersistence();
    },
    flush: async () => {
      await deps.agentManager.flushCloudRuntimePersistence();
      await deps.flushStorage();
    },
    nextWakeAt: () => nextScheduledWake(deps.schedules),
    connectionOffer: deps.connectionOffer,
    createInvitation: deps.createInvitation,
  };
}
