import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { isWorkspaceArtifact, type AgentArtifactItem } from "./projection";

export type DownloadableArtifact = Exclude<AgentArtifactItem, { kind: "screenshot" }>;
type ArtifactDownloadClient = Pick<
  DaemonClient,
  "requestDownloadToken" | "requestUploadDownloadToken"
>;

/** Never retry a refused workspace file through the upload store (or vice versa). */
export function requestArtifactDownloadToken(
  client: ArtifactDownloadClient,
  artifact: DownloadableArtifact,
) {
  return isWorkspaceArtifact(artifact)
    ? client.requestDownloadToken(artifact.cwd, artifact.path)
    : client.requestUploadDownloadToken(artifact.path);
}
