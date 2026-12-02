import type { ManagerPeerEnrollment } from "@getpaseo/protocol/manager-peer";
import {
  restoreManagerAuthority,
  type ManagerAuthorityPorts,
  type LocalManagerPorts,
  type createLocalManagerHost,
} from "../manager-host/index.js";
import { ManagerError, type ManagerAuthority, type StoredManagerTask } from "../manager/index.js";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import type { TaskQueueService } from "../../../server/agent/multitask-team/index.js";
import { createManagerPeerHost } from "./management.js";
import { createManagerPeerTarget } from "./target.js";
import { createManagerPeerSource } from "./source.js";
import { createManagerPeerDoor } from "../manager-peer-transport/index.js";
import { managerSourceEvidenceDigest } from "../manager-knowledge/index.js";

/** Bootstrap supplies its already-owned runtime/key operation; no credentials enter this feature. */
export function createManagerPeerAssembly(ports: {
  hostId: string;
  publicPin: string;
  grantPath: string;
  linkPath: string;
  authority: ManagerAuthorityPorts;
  host(): ReturnType<typeof createLocalManagerHost>;
  agents: AgentManager;
  queue: TaskQueueService;
  derivePeerSharedKey(pin: string): Uint8Array;
  resource: Parameters<typeof createManagerPeerTarget>[0]["resource"];
}) {
  let peer: ReturnType<typeof createManagerPeerHost>;
  let nativeSource: ReturnType<typeof createManagerPeerSource>;
  const target = createManagerPeerTarget({ ...ports, peer: () => peer });
  const readSourceTask = (taskId: string): StoredManagerTask | null => {
    const approved = ports
      .host()
      .store.listApprovedPeerTasks()
      .find((record) => record.task.id === taskId);
    if (approved) return approved;
    const records = ports.host().store.remote.list(taskId);
    const principals = new Set(["owner", ...records.map((r) => r.principal.principalKey)]);
    for (const principalKey of principals) {
      try {
        const row = ports.host().store.getTask(taskId, principalKey);
        if (row) return row;
      } catch (error) {
        if (!(error instanceof ManagerError && error.code === "MANAGER_ACCESS_DENIED")) throw error;
      }
    }
    return null;
  };
  const sourceAuthority = async (stored: StoredManagerTask): Promise<ManagerAuthority> => {
    if (!stored.durablePrincipal) throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    const authority = restoreManagerAuthority(
      ports.authority,
      stored.durablePrincipal,
      `peer-source:${stored.task.id}`,
    );
    for (const project of stored.task.proposal.projects.filter((p) => p.hostId === ports.hostId)) {
      await ports.host().files.capturePlacement({ ...project, path: "." }, authority);
    }
    for (const source of stored.task.proposal.sources.filter((s) => s.hostId === ports.hostId)) {
      const evidence = stored.task.proposal.sourceEvidence.find((e) => e.sourceId === source.id);
      if (!evidence) throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
      try {
        ports.host().assertNativeSourceCurrent(source, evidence, authority);
      } catch {
        await ports.host().nativeSelectedKnowledge([source.id], authority);
        ports.host().assertNativeSourceCurrent(source, evidence, authority);
      }
    }
    const assertCurrent = () => {
      authority.assertCurrent();
      for (const project of stored.task.proposal.projects.filter((p) => p.hostId === ports.hostId))
        ports.host().files.assertPlacement({ ...project, path: "." }, authority);
      for (const source of stored.task.proposal.sources.filter((s) => s.hostId === ports.hostId)) {
        const evidence = stored.task.proposal.sourceEvidence.find((e) => e.sourceId === source.id);
        if (!evidence) throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
        ports.host().assertNativeSourceCurrent(source, evidence, authority);
      }
    };
    assertCurrent();
    return {
      ...authority,
      assertCurrent,
      recheck: async () => assertCurrent(),
      assertScope: (scope) => {
        authority.assertScope(scope);
        assertCurrent();
      },
    };
  };
  async function placement(projectId: string, workspaceId: string, authority: ManagerAuthority) {
    const ref = { hostId: ports.hostId, projectId, workspaceId, path: "." };
    await ports.host().files.capturePlacement(ref, authority);
    return {
      assertCurrent() {
        authority.assertCurrent();
        ports.host().files.assertPlacement(ref, authority);
      },
    };
  }
  async function validateTarget(enrollment: ManagerPeerEnrollment, authority: ManagerAuthority) {
    const guard = await placement(
      enrollment.targetProjectId,
      enrollment.targetWorkspaceId,
      authority,
    );
    for (const allocation of [
      ...enrollment.task.proposal.steps,
      enrollment.task.proposal.reviewer,
    ].filter(
      (a) =>
        a.hostId === ports.hostId &&
        a.projectId === enrollment.targetProjectId &&
        a.workspaceId === enrollment.targetWorkspaceId,
    ))
      await ports.resource(allocation.resource, authority);
    const sources = enrollment.task.proposal.sources.filter(
      (s) =>
        s.hostId === ports.hostId &&
        s.projectId === enrollment.targetProjectId &&
        s.workspaceId === enrollment.targetWorkspaceId,
    );
    const actual = sources.length
      ? await ports.host().nativeSelectedKnowledge(
          sources.map((s) => s.id),
          authority,
        )
      : [];
    const assertCurrent = () => {
      guard.assertCurrent();
      for (const source of sources) {
        const evidence = actual.find((e) => e.sourceId === source.id);
        const expected = enrollment.task.proposal.sourceEvidence.find(
          (e) => e.sourceId === source.id,
        );
        if (
          !evidence ||
          !expected ||
          managerSourceEvidenceDigest(evidence) !== managerSourceEvidenceDigest(expected)
        )
          throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
        ports.host().assertNativeSourceCurrent(source, evidence, authority);
      }
    };
    assertCurrent();
    return { assertCurrent };
  }
  peer = createManagerPeerHost({
    ...ports,
    store: ports.host().store,
    readSourceTask,
    sourceAuthority,
    targetPlacement: placement,
    validateTarget,
    catalogue: (authority) => ports.host().nativeCatalogue(ports.publicPin, authority),
    selectedKnowledge: (ids, authority) => ports.host().nativeSelectedKnowledge(ids, authority),
    target: target.targetPorts,
    assertSourceOperation: (challenge) => nativeSource.assertSourceOperation(challenge),
    changed: () => {},
  });
  nativeSource = createManagerPeerSource({
    ...ports,
    peer: () => peer,
    sourceAuthority: (binding) => sourceAuthority(peer.sourceTask(binding)),
  });
  const peers: NonNullable<LocalManagerPorts["peers"]> = {
    captureAdaptation: nativeSource.captureAdaptation,
    runtime: {
      catalog: nativeSource.catalog,
      inspect: nativeSource.inspect,
      authorize: nativeSource.authorize,
      execution: {
        remote: nativeSource.remote,
        delegated: target.delegated,
        dependencies: nativeSource.dependencies,
        executionDependencies: nativeSource.executionDependencies,
      },
    },
    sources: nativeSource.sources,
    readFile: nativeSource.readFile,
    snapshotFile: nativeSource.snapshotFile,
    assertSourceCurrent: nativeSource.assertSourceCurrent,
    filterTaskForDelivery: nativeSource.filterTaskForDelivery,
    assertDeliveryCurrent: nativeSource.assertDeliveryCurrent,
    assertRemoteReviewCurrent: nativeSource.assertRemoteReviewCurrent,
  };
  const door = createManagerPeerDoor(peer.service, { privateEvidence: target.privateEvidence });
  return {
    peers,
    peer,
    source: nativeSource,
    target,
    door,
    management: peer.management,
    revokePrincipal(principalId: string) {
      peer.service.revokeAffected({ targetPrincipalId: principalId });
      for (const link of peer.links.list()) {
        if (link.state !== "active") continue;
        const stored = readSourceTask(link.binding.sourceTaskId);
        if (stored?.durablePrincipal?.principalId === principalId)
          peer.links.withdrawGrant(link.binding.grantId);
      }
    },
    async close() {
      door.close();
      await nativeSource.close();
      await target.close();
      peer.close();
    },
  };
}
