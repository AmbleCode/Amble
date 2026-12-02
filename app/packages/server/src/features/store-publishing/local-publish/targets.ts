import type { PreviewTarget } from "@getpaseo/protocol/preview-target";

const PREFIX = "amble-local-publish:";
const APP_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const RELEASE_ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,111}$/;
export function isLocalPublishTarget(target: PreviewTarget): boolean {
  return target.scriptName.startsWith(PREFIX);
}
export function localPublishTarget(
  workspaceId: string,
  appId: string,
  releaseId?: string,
): PreviewTarget {
  return { workspaceId, scriptName: `${PREFIX}${appId}${releaseId ? `@${releaseId}` : ""}` };
}
export function localPublishAppId(target: PreviewTarget): string | null {
  if (!isLocalPublishTarget(target)) return null;
  const [appId, releaseId, extra] = target.scriptName.slice(PREFIX.length).split("@");
  return target.scriptName.length <= 200 &&
    APP_ID.test(appId!) &&
    extra === undefined &&
    (releaseId === undefined || RELEASE_ID.test(releaseId))
    ? appId!
    : null;
}
export function localPublishReleaseId(target: PreviewTarget): string | null {
  return localPublishAppId(target) ? (target.scriptName.split("@")[1] ?? null) : null;
}
