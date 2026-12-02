import type { WorkspaceFileOpenRequest } from "@/workspace/file-open";
import { isWorkspaceArtifact } from "./projection";
import type { DownloadableArtifact } from "./download";
import type { AgentArtifactScreenshot } from "./projection";
import { classifyUploadPreview } from "./upload-preview";

/** Keep workspace and upload authorization with the artifact's existing owner. */
export function artifactOpenRequest(artifact: DownloadableArtifact): WorkspaceFileOpenRequest {
  return {
    disposition: "main",
    location: {
      path: artifact.path,
      artifact: isWorkspaceArtifact(artifact)
        ? {
            authority: "workspace",
            workspaceRoot: artifact.cwd,
            fileName: artifact.label,
            mimeType: artifact.mimeType,
          }
        : { authority: "upload", fileName: artifact.label, mimeType: artifact.mimeType },
    },
  };
}

export function artifactOpensInTab(artifact: DownloadableArtifact): boolean {
  const kind = classifyUploadPreview(artifact.mimeType, artifact.label);
  return kind === "spreadsheet" || kind === "pdf" || kind === "document";
}

/** Resolve through canonical history and the device attachment store, never a host path. */
export function screenshotOpenRequest(
  agentId: string,
  artifact: AgentArtifactScreenshot,
): WorkspaceFileOpenRequest {
  return {
    disposition: "main",
    location: {
      path: `screenshot:${artifact.id}`,
      artifact: {
        authority: "screenshot",
        agentId,
        artifactId: artifact.id,
        fileName: artifact.label,
        mimeType: artifact.metadata?.mimeType ?? "image/png",
      },
    },
  };
}
