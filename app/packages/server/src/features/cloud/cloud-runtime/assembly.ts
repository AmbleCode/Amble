import { open } from "node:fs/promises";
import {
  CloudRuntimeHeartbeatSchema,
  type CloudRuntimeHeartbeat,
} from "@getpaseo/protocol/cloud-runtime";
import type { CheckpointRestoreAuthority } from "../cloud-workspace-checkpoints/index.js";
import type { HostDirectoryOffer } from "@getpaseo/protocol/host-directory";
import type { OwnerInvitation } from "@getpaseo/protocol/remote-access";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";
import { CloudRuntimeAdmission } from "./admission.js";
import { createCloudRuntimeReporter, type CloudRuntimeConfiguration } from "./reporter.js";
import {
  createCloudRuntimeHttp,
  createCloudRuntimeWorkspace,
  type CloudRuntimeMaterializationTarget,
} from "./workspace.js";

export interface CloudRuntimeAssemblyHost {
  /** Actual approved registries observe this exact target before their final awaited reads. */
  acquireMaterializationScope?(
    target: CloudRuntimeMaterializationTarget & { bootId: string },
    admission: CheckpointRestoreAuthority,
  ): Promise<CheckpointRestoreAuthority | null>;
  workload(): Promise<CloudRuntimeHeartbeat["workload"] & { trustworthy: boolean }>;
  /** When the next active schedule is due, or null when there is none. */
  nextWakeAt?(): Promise<string | null>;
  stopActive(signal: AbortSignal): Promise<void>;
  flush(): Promise<void>;
  connectionOffer(): HostDirectoryOffer;
  createInvitation(signal: AbortSignal): Promise<OwnerInvitation>;
}

async function currentBootId(injected?: string): Promise<string> {
  if (injected !== undefined) return CloudRuntimeHeartbeatSchema.shape.bootId.parse(injected);
  if (process.platform !== "linux") throw new Error("CLOUD_RUNTIME_BOOT_ID_UNAVAILABLE");
  const handle = await open("/proc/sys/kernel/random/boot_id", "r");
  try {
    const bytes = Buffer.alloc(129);
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
    if (bytesRead > 128) throw new Error("CLOUD_RUNTIME_BOOT_ID_INVALID");
    return CloudRuntimeHeartbeatSchema.shape.bootId.parse(
      bytes.subarray(0, bytesRead).toString("utf8").trim(),
    );
  } finally {
    await handle.close();
  }
}

/** Explicit cloud-only composition; an ordinary local daemon activates nothing. */
export async function createCloudRuntimeAssembly(deps: {
  configuration: CloudRuntimeConfiguration | null;
  home: string;
  hostId: string;
  admission: CloudRuntimeAdmission;
  projects: Pick<ProjectRegistry, "get" | "upsert">;
  workspaces: Pick<WorkspaceRegistry, "get" | "upsert">;
  host: CloudRuntimeAssemblyHost;
  fetch?: typeof fetch;
  now?: () => number;
  bootId?: string;
}) {
  if (!deps.configuration) return null;
  const bootId = await currentBootId(deps.bootId);
  let closed = false;
  const gate = deps.admission;
  const acquireMaterializationAuthority = async (
    target: CloudRuntimeMaterializationTarget,
    signal: AbortSignal,
  ): Promise<CheckpointRestoreAuthority | null> => {
    const issuer = deps.host.acquireMaterializationScope;
    if (
      !issuer ||
      closed ||
      signal.aborted ||
      target.computerId !== deps.configuration!.computerId ||
      target.scope.cloudComputerId !== target.computerId ||
      target.scope.projectId !== target.projectId ||
      target.workspaceId !== `cloud-${target.computerId}`
    )
      return null;
    const admission = gate.acquireMaterializationAuthority();
    const abort = () => admission.dispose();
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    let scoped: CheckpointRestoreAuthority | null = null;
    let transferred = false;
    try {
      // A retired admission never waits for a held registry read to release its
      // hold. The scope issuer owns immediate observer cleanup on this signal.
      scoped = await new Promise<CheckpointRestoreAuthority | null>((resolve, reject) => {
        let settled = false;
        const retired = () => {
          admission.signal.removeEventListener("abort", retired);
          settled = true;
          resolve(null);
        };
        admission.signal.addEventListener("abort", retired, { once: true });
        if (admission.signal.aborted) {
          retired();
          return;
        }
        void Promise.resolve()
          .then(() =>
            admission.signal.aborted
              ? null
              : issuer.call(deps.host, Object.freeze({ ...target, bootId }), admission),
          )
          .then(
            (authority) => {
              admission.signal.removeEventListener("abort", retired);
              if (settled || admission.signal.aborted) {
                try {
                  authority?.dispose();
                } catch {
                  /* Retired authority cannot regain admission. */
                }
                resolve(null);
              } else {
                settled = true;
                resolve(authority);
              }
              return undefined;
            },
            (error: unknown) => {
              admission.signal.removeEventListener("abort", retired);
              if (!settled) {
                settled = true;
                reject(error);
              }
            },
          );
      });
      if (
        !scoped ||
        !(scoped.signal instanceof AbortSignal) ||
        typeof scoped.current !== "function" ||
        typeof scoped.dispose !== "function"
      ) {
        return null;
      }
      const scopeAuthority = scoped;
      const combined = AbortSignal.any([admission.signal, scopeAuthority.signal, signal]);
      let disposed = false;
      const dispose = () => {
        if (disposed) return;
        disposed = true;
        combined.removeEventListener("abort", dispose);
        signal.removeEventListener("abort", abort);
        try {
          scopeAuthority.dispose();
        } catch {
          /* Keep retirement and hold release reliable. */
        } finally {
          admission.dispose();
        }
      };
      combined.addEventListener("abort", dispose, { once: true });
      if (combined.aborted) dispose();
      scoped = null; // Ownership has transferred to the returned lease.
      transferred = true;
      return {
        signal: combined,
        dispose,
        current: () => {
          try {
            if (
              !disposed &&
              !closed &&
              !combined.aborted &&
              admission.current() === true &&
              scopeAuthority.current() === true
            )
              return true;
          } catch {
            /* A failed owner proof retires this lease. */
          }
          dispose();
          return false;
        },
      };
    } finally {
      if (!transferred) {
        signal.removeEventListener("abort", abort);
        try {
          scoped?.dispose();
        } catch {
          /* Unsupported issuer stays unavailable. */
        } finally {
          admission.dispose();
        }
      }
    }
  };
  const work = async () => {
    const value = await deps.host.workload();
    const activeTasks =
      value.activeAgents + value.activeTerminals + value.activeScripts + value.activePreviews;
    return {
      value,
      activeTasks,
      trustworthy: value.trustworthy && Number.isSafeInteger(activeTasks) && activeTasks >= 0,
    };
  };
  const workspace = await createCloudRuntimeWorkspace({
    configuration: deps.configuration,
    home: deps.home,
    projects: deps.projects,
    workspaces: deps.workspaces,
    authorize: async () => !closed,
    activeWork: async () => {
      const value = await work();
      return !value.trustworthy || value.activeTasks > 0;
    },
    acquireMaterializationAuthority,
    request: createCloudRuntimeHttp(deps.configuration, deps.fetch),
    onLimits: (limits) => {
      gate.setNewWorkAllowed(limits.newWorkAllowed);
      gate.setRunDeadline(limits.runDeadlineAt);
    },
    now: deps.now,
  });
  const reporter = await createCloudRuntimeReporter({
    configuration: deps.configuration,
    fetch: deps.fetch,
    now: deps.now,
    bootId,
    host: {
      snapshot: async () => {
        await workspace.tick();
        const { value, trustworthy } = await work();
        const status = workspace.status();
        const workload = {
          activeAgents: value.activeAgents,
          activeTerminals: value.activeTerminals,
          activeScripts: value.activeScripts,
          activePreviews: value.activePreviews,
          lastActivityAt: value.lastActivityAt,
        };
        const nextWakeAt = (await deps.host.nextWakeAt?.()) ?? null;
        return {
          hostId: deps.hostId,
          healthy: !closed && trustworthy && status.healthy && !gate.quiesced,
          workload,
          ...(nextWakeAt ? { nextWakeAt } : {}),
          connectionOffer: deps.host.connectionOffer(),
          // Only an actually materialized revision with a known time may claim import.
          ...(status.importedRevision && status.importedAt
            ? { importedRevision: status.importedRevision, importedAt: status.importedAt }
            : {}),
        };
      },
      quiesceState: () => gate.state,
      restoreQuiesced: () => gate.restoreQuiesced(),
      quiesce: (input) =>
        gate.quiesce({
          ...input,
          inspect: async () => {
            const value = await work();
            return { activeTasks: value.activeTasks, trustworthy: value.trustworthy };
          },
          stopActive: () => deps.host.stopActive(input.signal),
          flush: async () => {
            await deps.host.flush();
            await workspace.flush();
          },
        }),
      createInvitation: deps.host.createInvitation,
    },
  });
  return {
    admission: gate,
    workspace,
    reporter,
    assertNewWork() {
      gate.assertNewWork();
      if (closed || !workspace.status().readyForWork) throw new Error("CLOUD_RUNTIME_NOT_READY");
    },
    start: () => reporter.start(),
    async close() {
      closed = true;
      gate.close();
      await Promise.all([reporter.close(), workspace.close()]);
    },
  };
}
export type CloudRuntimeAssembly = NonNullable<
  Awaited<ReturnType<typeof createCloudRuntimeAssembly>>
>;

/** Covers host background/script terminal starts as well as already-admitted RPCs. */
export function guardCloudTerminalCreation<
  T extends { createTerminal: (...args: never[]) => Promise<unknown> },
>(manager: T, gate: CloudRuntimeAdmission, assertNewWork: () => void): () => void {
  const original = manager.createTerminal;
  const guarded = (async (...args: never[]) => {
    assertNewWork();
    const release = gate.enter();
    try {
      assertNewWork();
      return await original.apply(manager, args);
    } finally {
      release();
    }
  }) as T["createTerminal"];
  manager.createTerminal = guarded;
  return () => {
    if (manager.createTerminal === guarded) manager.createTerminal = original;
  };
}
