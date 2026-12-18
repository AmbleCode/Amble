// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export const PRIMARY_LAUNCH_ORDER = [
  "agent",
  "terminal",
  "changes",
  "diff",
  "files",
  "gitHistory",
  "repository",
  "publish",
  "vscodium",
  "browser",
  "preview",
  "nativePreview",
  "remoteDesktop",
  "pullRequest",
] as const;

export const SUPPORTING_LAUNCH_ORDER = [
  "changes",
  "terminal",
  "diff",
  "files",
  "gitHistory",
  "repository",
  "publish",
  "vscodium",
  "agent",
  "browser",
  "preview",
  "nativePreview",
  "remoteDesktop",
  "pullRequest",
] as const;

export type BuiltInLaunchItemId = (typeof PRIMARY_LAUNCH_ORDER)[number];

export function getBuiltInLaunchOrder(purpose: "primary" | "supporting") {
  return purpose === "supporting" ? SUPPORTING_LAUNCH_ORDER : PRIMARY_LAUNCH_ORDER;
}
