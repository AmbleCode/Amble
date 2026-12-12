import type { AttachmentMetadata } from "@/attachments/types";

/** Artifact kinds this surface presents, in fixed display order. */
export const AGENT_ARTIFACT_KINDS = [
  "generated",
  "working",
  "screenshot",
  "recording",
  "file",
] as const;
export type AgentArtifactKind = (typeof AGENT_ARTIFACT_KINDS)[number];

export interface AgentArtifactScreenshot {
  id: string;
  label: string;
  /**
   * Device-local capture opened through the attachment store, or an inline data URI
   * replayed from the daemon. Exactly one is present.
   */
  metadata?: AttachmentMetadata;
  dataUri?: string;
  capturedAt?: number;
}

/**
 * A file or recording shared into the conversation. The host upload store owns the
 * bytes; the metadata here is what the chat carries.
 */
export interface AgentArtifactUpload {
  id: string;
  label: string;
  mimeType: string;
  byteSize?: number;
  path: string;
  capturedAt?: number;
  /**
   * Section for a file the host serves from its own copy: it reads through the upload
   * route like a shared file, but stays listed where it was made.
   */
  section?: "generated" | "working" | "screenshot";
  /** Recorded by the host, but neither the original nor a copy can be opened now. */
  unavailable?: boolean;
}

export interface AgentArtifactSources {
  generated?: readonly AgentArtifactGenerated[];
  screenshots?: readonly AgentArtifactScreenshot[];
  recordings?: readonly AgentArtifactUpload[];
  files?: readonly AgentArtifactUpload[];
}

/**
 * Whether the agent produced this file as a result or as working material. A document,
 * spreadsheet, image or archive is a deliverable; source code and configuration are
 * working files, which a coding session creates by the dozen.
 */
export type AgentArtifactTier = "deliverable" | "working";

/** The workspace owns these bytes; the persisted agent timeline owns their references. */
export interface AgentArtifactGenerated extends AgentArtifactUpload {
  cwd: string;
  tier: AgentArtifactTier;
}

export type AgentArtifactItem =
  | ({ kind: "generated" } & AgentArtifactGenerated)
  | ({ kind: "working" } & AgentArtifactGenerated)
  | ({ kind: "screenshot" } & AgentArtifactScreenshot)
  | ({ kind: "recording" } & AgentArtifactUpload)
  | ({ kind: "file" } & AgentArtifactUpload);

export interface AgentArtifactBucket {
  kind: AgentArtifactKind;
  items: readonly AgentArtifactItem[];
}

export const AGENT_ARTIFACT_KIND_LABELS: Record<AgentArtifactKind, string> = {
  generated: "Created by agent",
  working: "Working files",
  screenshot: "Screenshots",
  recording: "Recordings",
  file: "Files",
};

/** An artifact the workspace filesystem owns, in either tier. */
export type AgentArtifactWorkspaceItem = { kind: "generated" | "working" } & AgentArtifactGenerated;

/**
 * True for the artifacts the workspace filesystem owns, as opposed to the ones the
 * uploads root owns. Both kinds resolve through the workspace download-token API.
 */
export function isWorkspaceArtifact(item: AgentArtifactItem): item is AgentArtifactWorkspaceItem {
  return item.kind === "generated" || item.kind === "working";
}

/**
 * Projects linked chat media into one stable, ordered list of non-empty kinds.
 * It never invents an item and never throws: a kind with no source is omitted.
 */
export function projectAgentArtifacts(sources: AgentArtifactSources): AgentArtifactBucket[] {
  // The bucket a generated file lands in is its tier, so the item's own kind has to be
  // retagged with the bucket rather than left as the collection's umbrella kind.
  const byTier = (tier: AgentArtifactTier) =>
    (sources.generated ?? [])
      .filter((item) => item.tier === tier)
      .map((item) =>
        Object.assign(
          { kind: tier === "working" ? ("working" as const) : ("generated" as const) },
          item,
        ),
      );
  const itemsByKind: Record<AgentArtifactKind, AgentArtifactItem[]> = {
    generated: byTier("deliverable"),
    working: byTier("working"),
    screenshot: (sources.screenshots ?? []).map((item) =>
      Object.assign({ kind: "screenshot" as const }, item),
    ),
    recording: (sources.recordings ?? []).map((item) =>
      Object.assign({ kind: "recording" as const }, item),
    ),
    file: [],
  };
  const moved = new Set<AgentArtifactKind>();
  for (const item of sources.files ?? []) {
    const section = item.section ?? "file";
    itemsByKind[section].push(Object.assign({ kind: "file" as const }, item));
    if (item.section) moved.add(section);
  }
  // A section holding the host's copies keeps the order things were made in.
  for (const section of moved) {
    itemsByKind[section].sort((a, b) => (a.capturedAt ?? 0) - (b.capturedAt ?? 0));
  }
  const buckets: AgentArtifactBucket[] = [];
  for (const kind of AGENT_ARTIFACT_KINDS) {
    const items = itemsByKind[kind];
    if (items.length > 0) {
      buckets.push({ kind, items });
    }
  }
  return buckets;
}
