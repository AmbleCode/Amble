import { parsePictureDataUrl } from "./kept-picture";
import type { ArtifactKind, ArtifactVersion } from "@getpaseo/protocol/artifacts";

export const ARTIFACT_KIND_FILTERS = [
  { value: "all", label: "All" },
  { value: "markdown", label: "Markdown" },
  { value: "html", label: "HTML" },
  { value: "image", label: "Image" },
  { value: "diagram", label: "Diagram" },
  { value: "dashboard", label: "Dashboard" },
] as const satisfies readonly { value: ArtifactKind | "all"; label: string }[];

export type ArtifactKindFilter = ArtifactKind | "all";

export function artifactKindLabel(kind: ArtifactKind): string {
  const found = ARTIFACT_KIND_FILTERS.find((entry) => entry.value === kind);
  return found ? found.label : kind;
}

export function latestVersion(versions: readonly ArtifactVersion[]): ArtifactVersion | null {
  if (versions.length === 0) return null;
  return versions[versions.length - 1] ?? null;
}

export function selectVersion(
  versions: readonly ArtifactVersion[],
  versionId?: string,
): ArtifactVersion | null {
  if (!versionId) return latestVersion(versions);
  return versions.find((version) => version.id === versionId) ?? null;
}

export function artifactVersionLabel(version: ArtifactVersion): string {
  return `v${version.version} · ${version.createdAt.slice(0, 10)}`;
}

/** Adds or replaces one version, oldest first. */
export function mergeVersions(
  known: readonly ArtifactVersion[],
  next: ArtifactVersion,
): ArtifactVersion[] {
  return [...known.filter((version) => version.id !== next.id), next].sort(
    (left, right) => left.version - right.version,
  );
}

export function artifactLineCount(content: string): number {
  if (content.length === 0) return 0;
  return content.split("\n").length;
}

const DOWNLOAD_TYPES: Partial<Record<ArtifactKind, { extension: string; mimeType: string }>> = {
  markdown: { extension: "md", mimeType: "text/markdown" },
  // A diagram is Markdown holding the diagram's source.
  diagram: { extension: "md", mimeType: "text/markdown" },
  html: { extension: "html", mimeType: "text/html" },
};

/** The file one version saves as, or null for a kind the app holds no file bytes for. */
export function artifactDownload(
  artifact: { kind: ArtifactKind; title: string },
  version: ArtifactVersion,
): { name: string; mimeType: string; content: string | Uint8Array } | null {
  const picture = artifact.kind === "image" ? parsePictureDataUrl(version.content) : null;
  const type = picture
    ? { extension: picture.mimeType.slice("image/".length), mimeType: picture.mimeType }
    : DOWNLOAD_TYPES[artifact.kind];
  if (!type || !version.content) return null;
  const title =
    artifact.title
      .replace(/[\\/]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || "artifact";
  return {
    name: `${title}.${type.extension}`,
    mimeType: type.mimeType,
    content: picture
      ? Uint8Array.from(atob(picture.data), (char) => char.charCodeAt(0))
      : version.content,
  };
}
