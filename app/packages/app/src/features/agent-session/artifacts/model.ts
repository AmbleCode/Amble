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
