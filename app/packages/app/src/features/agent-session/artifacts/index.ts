export {
  ARTIFACT_KIND_FILTERS,
  artifactKindLabel,
  artifactLineCount,
  artifactVersionLabel,
  latestVersion,
  mergeVersions,
  selectVersion,
  type ArtifactKindFilter,
} from "./model";
export {
  isArtifactsClient,
  sendArtifactsAction,
  type ArtifactsClient,
  type ArtifactsPorts,
} from "./client";
export { createArtifactsPorts } from "./ports";

/**
 * The detail sheet renders markdown. Keep it out of this entry's module graph so importing the
 * client, ports or model does not load the renderer; a consumer wraps this in `lazy`.
 */
export async function loadArtifactDetail() {
  const module = await import("./detail");
  return { default: module.ArtifactDetail };
}
