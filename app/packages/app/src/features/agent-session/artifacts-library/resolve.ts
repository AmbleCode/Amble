import {
  collectLinkedArtifacts,
  projectAgentArtifacts,
  type AgentArtifactItem,
} from "@/features/agent-session/agent-artifacts/collection/index";
import type { ArtifactHost } from "./catalog";
import { streamFromArtifactPage, type LibraryArtifact } from "./model";

/** Reauthorize the source reference before exposing any preview, including inline images. */
export async function resolveLibraryArtifact(
  host: ArtifactHost,
  entry: LibraryArtifact,
): Promise<AgentArtifactItem> {
  if (!host.client || host.serverId !== entry.serverId || !entry.cursor)
    throw new Error("ARTIFACT_UNAVAILABLE");
  const page = await host.client.fetchAgentTimeline(entry.agentId, {
    direction: "after",
    projection: "canonical",
    limit: 1,
    cursor: { epoch: entry.cursor.epoch, seq: Math.max(0, entry.cursor.seq - 1) },
  });
  if (page.error || page.staleCursor || page.gap || page.epoch !== entry.cursor.epoch)
    throw new Error("ARTIFACT_UNAVAILABLE");
  const artifact = projectAgentArtifacts(
    collectLinkedArtifacts(streamFromArtifactPage(page), entry.cwd),
  )
    .flatMap((bucket) => bucket.items)
    .find((item) => item.id === entry.artifact.id);
  if (!artifact || (artifact.kind === "screenshot" && !artifact.dataUri && !artifact.metadata))
    throw new Error("ARTIFACT_UNAVAILABLE");
  return artifact;
}
