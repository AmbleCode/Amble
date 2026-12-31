import type { Artifact, ArtifactVersion, ArtifactsResult } from "@getpaseo/protocol/artifacts";
import type { ArtifactsRequestMessage } from "@getpaseo/protocol/messages";

/** An in-memory published store for browser fixtures. Dates are relative to now. */
export function publishedStore() {
  const day = 24 * 60 * 60 * 1000;
  const at = (daysAgo: number) => new Date(Date.now() - daysAgo * day).toISOString();
  const item = (id: string, title: string, patch: Partial<Artifact> = {}): Artifact => ({
    id,
    kind: "markdown",
    title,
    createdAt: at(3),
    updatedAt: at(1),
    archivedAt: null,
    versionCount: 2,
    currentVersionId: `${id}-v2`,
    currentVersion: 2,
    currentContentHash: "a".repeat(64),
    contentBytes: 42,
    ...patch,
  });
  const versions = (id: string, title: string): ArtifactVersion[] =>
    ["first draft", "final numbers"].map((body, index) => ({
      id: `${id}-v${index + 1}`,
      artifactId: id,
      version: index + 1,
      title,
      content: `# ${title}\n\n${body}`,
      contentHash: "a".repeat(64),
      createdAt: at(2 - index),
    }));
  let artifacts = [
    item("review", "Q3 review"),
    item("retired", "Retired plan", { archivedAt: at(2), updatedAt: at(2) }),
    item("roadmap", "Spring roadmap", { kind: "diagram", updatedAt: at(200) }),
  ];
  const operations: string[] = [];
  const missing: ArtifactsResult = {
    kind: "error",
    code: "ARTIFACTS_NOT_FOUND",
    message: "That artifact no longer exists.",
  };
  return {
    operations,
    handle({ action }: ArtifactsRequestMessage): ArtifactsResult {
      operations.push(action.op);
      if (action.op === "list")
        return {
          kind: "list",
          artifacts: artifacts.filter((entry) => action.includeArchived || !entry.archivedAt),
        };
      if (action.op === "publish" || !("artifactId" in action)) return missing;
      const found = artifacts.find((entry) => entry.id === action.artifactId);
      if (!found) return missing;
      if (action.op === "get") {
        const all = versions(found.id, found.title);
        const version = all.find((entry) => entry.id === action.versionId) ?? all[all.length - 1];
        return { kind: "artifact", artifact: found, version, versions: all };
      }
      if (action.op === "archive") {
        const next = { ...found, archivedAt: action.archived ? at(0) : null, updatedAt: at(0) };
        artifacts = artifacts.map((entry) => (entry.id === next.id ? next : entry));
        return { kind: "archived", artifact: next };
      }
      artifacts = artifacts.filter((entry) => entry.id !== found.id);
      return { kind: "deleted", artifactId: found.id };
    },
  };
}
