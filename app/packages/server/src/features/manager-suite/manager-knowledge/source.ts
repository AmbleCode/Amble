import { createHash } from "node:crypto";
import type { ManagerSelectedSource, ManagerSourceEvidence } from "@getpaseo/protocol/manager";
import {
  ManagerKnowledgeError,
  type ManagerKnowledgePorts,
  type ManagerKnowledgeSourceAuthority,
} from "./contracts.js";
import type { ManagerKnowledgeAdmission } from "./admission.js";
import { decodeManagerContent } from "./content.js";
import { isManagerSourcePath, managerSourceFormat, managerSourceMaxBytes } from "./formats.js";
import { managerTextPassages } from "./passages.js";

export function managerKnowledgeDigest(bytes: Uint8Array | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function emptyManagerSourceEvidence(
  source: ManagerSelectedSource,
  manifestRevision: number,
): ManagerSourceEvidence {
  return {
    sourceId: source.id,
    hostId: source.hostId,
    projectId: source.projectId,
    workspaceId: source.workspaceId,
    selectionRevision: source.selectionRevision,
    manifestRevision,
    availability: "failed",
    limited: false,
    passages: [],
  };
}

export interface ManagerReadSource {
  source: ManagerSelectedSource;
  evidence: ManagerSourceEvidence;
  byteCount: number;
  authority: ManagerKnowledgeSourceAuthority;
}

function connectorSnapshot(read: {
  provider: string;
  url: string;
  title: string;
  markdown: string;
  truncated: boolean;
}) {
  const markdown = read.markdown.slice(0, 40_000);
  return {
    provider: read.provider,
    url: read.url,
    title: read.title.slice(0, 1600),
    markdown,
    truncated:
      read.truncated || markdown.length !== read.markdown.length || read.title.length > 1600,
  };
}

/** Shared with the host's final synchronous fence; this is a bounded content snapshot. */
export function managerConnectorSnapshotDigest(document: {
  provider: string;
  url: string;
  title: string;
  markdown: string;
  truncated: boolean;
}): string {
  return managerKnowledgeDigest(JSON.stringify(connectorSnapshot(document)));
}

/** Refresh actual bytes/content before delivery; current grants alone do not prove freshness. */
export async function recheckManagerReadSource(
  ports: ManagerKnowledgePorts,
  admission: ManagerKnowledgeAdmission,
  read: ManagerReadSource,
): Promise<void> {
  await admission.current(read.authority);
  let digest: string;
  if (read.source.kind === "local") {
    const file = await ports.readLocal(read.source, {
      maxBytes: managerSourceMaxBytes(read.source.format.toLowerCase()),
      signal: admission.request.signal,
    });
    await admission.current(read.authority);
    if (file.revision !== read.evidence.revision) throw new ManagerKnowledgeError("stale");
    digest = managerKnowledgeDigest(file.bytes);
  } else {
    const document = await ports.readConnector(read.source, { signal: admission.request.signal });
    await admission.current(read.authority);
    if (
      document.provider !== read.source.provider ||
      document.url !== read.source.url ||
      read.authority.connectionGeneration !== read.evidence.connectionGeneration
    )
      throw new ManagerKnowledgeError("stale");
    digest = managerConnectorSnapshotDigest(document);
  }
  if (digest !== read.evidence.digest) throw new ManagerKnowledgeError("stale");
  read.authority.assertCurrent();
  admission.assertCurrent();
}

async function localSource(
  ports: ManagerKnowledgePorts,
  admission: ManagerKnowledgeAdmission,
  source: Extract<ManagerSelectedSource, { kind: "local" }>,
  authority: ManagerKnowledgeSourceAuthority,
  remainingBytes: number,
): Promise<{ evidence: ManagerSourceEvidence; byteCount: number }> {
  if (!isManagerSourcePath(source.path)) throw new ManagerKnowledgeError("denied");
  const format = managerSourceFormat(source.path);
  if (!format || format !== source.format.toLowerCase())
    throw new ManagerKnowledgeError("unsupported");
  const maximum = Math.min(managerSourceMaxBytes(format), remainingBytes);
  if (maximum < 1) throw new ManagerKnowledgeError("unsupported");
  const file = await ports.readLocal(source, {
    maxBytes: maximum,
    signal: admission.request.signal,
  });
  await admission.current(authority);
  const bytes = Uint8Array.from(file.bytes);
  if (bytes.length > maximum || !file.revision || file.revision.length > 256)
    throw new ManagerKnowledgeError("unsupported");
  const digest = managerKnowledgeDigest(bytes);
  const extracted = await decodeManagerContent(bytes, source.path, admission.request.signal!);
  await admission.current(authority);
  return {
    byteCount: bytes.length,
    evidence: {
      ...emptyManagerSourceEvidence(source, admission.request.manifestRevision),
      availability: "available",
      revisionKind: "file",
      revision: file.revision,
      digest,
      readAt: (ports.now?.() ?? new Date()).toISOString(),
      passages: extracted.passages,
      limited: extracted.limited,
    },
  };
}

async function connectorSource(
  ports: ManagerKnowledgePorts,
  admission: ManagerKnowledgeAdmission,
  source: Extract<ManagerSelectedSource, { kind: "connector" }>,
  authority: ManagerKnowledgeSourceAuthority,
  remainingBytes: number,
): Promise<{ evidence: ManagerSourceEvidence; byteCount: number }> {
  if (authority.role !== "owner" || !authority.permissions.includes("daemon.manage"))
    throw new ManagerKnowledgeError("denied");
  if (
    !["slack", "microsoft-teams", "discord", "linear", "github", "notion"].includes(source.provider)
  )
    throw new ManagerKnowledgeError("unsupported");
  const generation = authority.connectionGeneration;
  if (!generation || generation.length > 256) throw new ManagerKnowledgeError("unsupported");
  const read = await ports.readConnector(source, { signal: admission.request.signal });
  await admission.current(authority);
  if (
    read.provider !== source.provider ||
    read.url !== source.url ||
    authority.connectionGeneration !== generation
  )
    throw new ManagerKnowledgeError("stale");
  const snapshot = connectorSnapshot(read);
  const bytes = new TextEncoder().encode(JSON.stringify(snapshot));
  if (bytes.length > remainingBytes) throw new ManagerKnowledgeError("unsupported");
  const extracted = managerTextPassages(snapshot.markdown);
  return {
    byteCount: bytes.length,
    evidence: {
      ...emptyManagerSourceEvidence(source, admission.request.manifestRevision),
      availability: "available",
      revisionKind: "content-snapshot",
      digest: managerConnectorSnapshotDigest(read),
      connectionGeneration: generation,
      readAt: (ports.now?.() ?? new Date()).toISOString(),
      passages: extracted.passages,
      limited: extracted.limited || snapshot.truncated,
    },
  };
}

export async function readManagerSource(
  ports: ManagerKnowledgePorts,
  admission: ManagerKnowledgeAdmission,
  source: ManagerSelectedSource,
  remainingBytes: number,
): Promise<ManagerReadSource> {
  await admission.current();
  const authority = await ports.authorizeSource(source, admission.request, admission.selection);
  await admission.current(authority);
  if (authority.role === "viewer" || !authority.permissions.includes("workspace.read"))
    throw new ManagerKnowledgeError("denied");
  const read =
    source.kind === "local"
      ? await localSource(ports, admission, source, authority, remainingBytes)
      : await connectorSource(ports, admission, source, authority, remainingBytes);
  await admission.current(authority);
  return { ...read, authority, source };
}
