import type {
  NativePreviewTarget,
  NativePreviewControlRequest,
} from "@getpaseo/protocol/native-preview-control";

export function nativeInspectionAction(
  projectSetup: boolean,
  watchSupported: boolean,
  wearSupported = false,
): Extract<NativePreviewControlRequest["action"], { kind: "inspect" }> {
  return {
    kind: "inspect",
    ...(projectSetup ? { includeProjectSetup: true } : {}),
    ...(watchSupported ? { includeWatchos: true } : {}),
    ...(wearSupported ? { includeWearos: true } : {}),
  };
}

export function createStartAction(
  target: NativePreviewTarget,
  targetId: string,
): Extract<NativePreviewControlRequest["action"], { kind: "start" }> {
  const action: Extract<NativePreviewControlRequest["action"], { kind: "start" }> = {
    kind: "start",
    targetId,
  };
  if (
    (target.platform === "android" || target.platform === "wearos") &&
    target.variants.length === 1
  )
    action.variant = target.variants[0];
  if ((target.platform === "ios" || target.platform === "watchos") && target.schemes.length === 1)
    action.scheme = target.schemes[0];
  if (target.platform === "watchos") action.includeWatchos = true;
  if (target.platform === "wearos") action.includeWearos = true;
  return action;
}

export function nativeTargetGrant(target: NativePreviewTarget | undefined): "view" | "control" {
  return target?.platform === "watchos" || target?.platform === "wearos" || target?.viewOnly
    ? "view"
    : "control";
}
