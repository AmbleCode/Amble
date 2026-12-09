import type { ChatArtifact } from "@getpaseo/protocol/chat-artifacts";
import { resolveFilePreviewReadTarget } from "@/file-explorer/preview-target";
import type {
  AgentArtifactGenerated,
  AgentArtifactSources,
  AgentArtifactUpload,
} from "./projection";

const RECORDING_MIME_TYPE = /^(?:audio|video)\//i;

/**
 * Turns the host's saved record into the list the sheet shows. An original still on the
 * host opens as before; one that is gone opens from the host's copy.
 */
export function hostArtifactSources(
  artifacts: readonly ChatArtifact[],
  cwd: string | null,
): AgentArtifactSources {
  const generated: AgentArtifactGenerated[] = [];
  const recordings: AgentArtifactUpload[] = [];
  const files: AgentArtifactUpload[] = [];
  for (const artifact of artifacts) {
    const entry: AgentArtifactUpload = {
      id: artifact.id,
      label: artifact.label,
      mimeType: artifact.mimeType,
      path: artifact.copyPath ?? artifact.path,
      capturedAt: artifact.capturedAt,
      ...(artifact.size === null ? {} : { byteSize: artifact.size }),
      ...(artifact.availability === "missing" ? { unavailable: true } : {}),
    };
    if (artifact.source === "agent") {
      const section = artifact.tier === "working" ? "working" : "generated";
      const target =
        artifact.availability === "copy"
          ? null
          : resolveFilePreviewReadTarget({
              path: artifact.path,
              workspaceRoot: cwd ?? undefined,
            });
      if (target) {
        generated.push({ ...entry, path: target.path, cwd: target.cwd, tier: artifact.tier });
      } else {
        files.push({ ...entry, section });
      }
    } else if (artifact.source === "image") {
      files.push({ ...entry, section: "screenshot" });
    } else if (RECORDING_MIME_TYPE.test(artifact.mimeType)) {
      recordings.push(entry);
    } else {
      files.push(entry);
    }
  }
  return { generated, recordings, files, screenshots: [] };
}
