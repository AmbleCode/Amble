import { createHash } from "node:crypto";
import type {
  ManagerIdentity,
  ManagerProposal,
  ManagerSelectedSource,
  ManagerSourceEvidence,
} from "@getpaseo/protocol/manager";
import { ManagerError, managerDigest, type ManagerAuthority } from "../manager/index.js";
import {
  createManagerKnowledgeService,
  ManagerKnowledgeError,
  MANAGER_KNOWLEDGE_LIMITS,
  managerConnectorSnapshotDigest,
  type ManagerKnowledgePorts,
} from "../manager-knowledge/index.js";

export interface ManagerSelectedManifest {
  revision: number;
  sources: ManagerSelectedSource[];
  assertCurrent(): void;
  recheck(): Promise<void>;
}
export interface ManagerKnowledgeHostPorts {
  manifest(
    manager: ManagerIdentity,
    authority: ManagerAuthority,
    sourceIds?: string[],
  ): Promise<ManagerSelectedManifest>;
  authorizeLocal(
    source: Extract<ManagerSelectedSource, { kind: "local" }>,
    authority: ManagerAuthority,
  ): Promise<void>;
  readLocal: ManagerKnowledgePorts["readLocal"];
  readLocalSnapshot(
    source: Extract<ManagerSelectedSource, { kind: "local" }>,
    maxBytes: number,
  ): { bytes: Uint8Array; revision: string };
  readConnector: ManagerKnowledgePorts["readConnector"];
  connectorGeneration(provider: string): string | undefined;
}

const bytesDigest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** One authorized operation owns its parsers, source snapshots and final synchronous fences. */
export async function readManagerSelectedKnowledge(
  ports: ManagerKnowledgeHostPorts,
  manager: ManagerIdentity,
  sourceIds: string[],
  authority: ManagerAuthority,
  proposal?: ManagerProposal,
): Promise<ManagerSourceEvidence[]> {
  authority.assertCurrent();
  const manifest = await ports.manifest(manager, authority, sourceIds);
  authority.assertCurrent();
  manifest.assertCurrent();
  if (
    proposal &&
    proposal.sources.some(
      (source) =>
        !manifest.sources.some((selected) => managerDigest(selected) === managerDigest(source)),
    )
  )
    throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
  if (!sourceIds.length) return [];
  const snapshots = new Map<
    string,
    { digest: string; revision?: string; maxBytes?: number; generation?: string }
  >();
  const current = async () => {
    authority.assertCurrent();
    manifest.assertCurrent();
    await authority.recheck();
    await manifest.recheck();
    authority.assertCurrent();
    manifest.assertCurrent();
  };
  const assertSnapshotCurrent = (
    source: ManagerSelectedSource,
    evidence: ManagerSourceEvidence,
  ) => {
    authority.assertCurrent();
    manifest.assertCurrent();
    const snapshot = snapshots.get(source.id);
    if (!snapshot || snapshot.digest !== evidence.digest) throw new ManagerKnowledgeError("stale");
    if (source.kind === "local") {
      const file = ports.readLocalSnapshot(source, snapshot.maxBytes!);
      if (file.revision !== evidence.revision || bytesDigest(file.bytes) !== evidence.digest)
        throw new ManagerKnowledgeError("stale");
    } else if (
      snapshot.generation !== evidence.connectionGeneration ||
      snapshot.generation !== ports.connectorGeneration(source.provider)
    ) {
      throw new ManagerKnowledgeError("stale");
    }
  };
  const service = createManagerKnowledgeService({
    captureSelection: async (request) => {
      await current();
      if (
        request.taskId !== `manager:${manager.id}` ||
        request.proposalRevision !== (proposal?.revision ?? 0) ||
        request.manifestRevision !== manifest.revision
      )
        throw new ManagerKnowledgeError("denied");
      return {
        scope: manager.scope,
        hostId: manager.hostId,
        sources: manifest.sources,
        manifestRevision: manifest.revision,
        assertCurrent: () => {
          authority.assertCurrent();
          manifest.assertCurrent();
        },
        recheck: current,
      };
    },
    authorizeSource: async (source) => {
      await current();
      authority.assertScope({
        kind: "project",
        projectId: source.projectId,
        workspaceId: source.workspaceId,
        agentId: manager.agentId,
      });
      if (source.hostId !== manager.hostId) throw new ManagerKnowledgeError("unsupported");
      if (source.kind === "local") await ports.authorizeLocal(source, authority);
      await current();
      const generation =
        source.kind === "connector" ? ports.connectorGeneration(source.provider) : undefined;
      const assertCurrent = () => {
        authority.assertCurrent();
        manifest.assertCurrent();
        if (
          source.kind === "connector" &&
          (!generation || generation !== ports.connectorGeneration(source.provider))
        )
          throw new ManagerKnowledgeError("stale");
      };
      return {
        role: authority.principalKey === "owner" ? "owner" : "developer",
        permissions:
          authority.principalKey === "owner"
            ? ["daemon.manage", "workspace.read"]
            : ["workspace.read"],
        connectionGeneration: generation,
        assertCurrent,
        recheck: async () => {
          await current();
          if (source.kind === "local") await ports.authorizeLocal(source, authority);
          assertCurrent();
        },
      };
    },
    readLocal: async (source, options) => {
      const file = await ports.readLocal(source, options);
      snapshots.set(source.id, {
        digest: bytesDigest(file.bytes),
        revision: file.revision,
        maxBytes: options.maxBytes,
      });
      return file;
    },
    readConnector: async (source, options) => {
      const document = await ports.readConnector(source, options);
      snapshots.set(source.id, {
        digest: managerConnectorSnapshotDigest(document),
        generation: ports.connectorGeneration(source.provider),
      });
      return document;
    },
    assertSnapshotCurrent,
  });
  try {
    const evidence: ManagerSourceEvidence[] = [];
    for (
      let offset = 0;
      offset < sourceIds.length;
      offset += MANAGER_KNOWLEDGE_LIMITS.sourcesPerPage
    ) {
      evidence.push(
        ...(await service.extractSelected({
          taskId: `manager:${manager.id}`,
          proposalRevision: proposal?.revision ?? 0,
          manifestRevision: manifest.revision,
          sourceIds: sourceIds.slice(offset, offset + MANAGER_KNOWLEDGE_LIMITS.sourcesPerPage),
          signal: authority.signal,
        })),
      );
    }
    await current();
    for (const item of evidence) {
      if (item.availability !== "available") continue;
      const source = manifest.sources.find((selected) => selected.id === item.sourceId);
      if (!source) throw new ManagerKnowledgeError("stale");
      assertSnapshotCurrent(source, item);
    }
    return evidence;
  } finally {
    service.close();
    await service.settled();
  }
}
