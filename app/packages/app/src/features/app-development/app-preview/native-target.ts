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

/** The picker's two lines: the device and its system, then the project and the computer. */
export function describeNativeTarget(
  label: string,
  hostLabel: string,
): { title: string; subtitle: string } {
  const device = /^(?:(.*) \/ )?([^/]+ \/ (?:iOS|watchOS) [\d.]+)$/u.exec(label);
  if (!device) return { title: label, subtitle: hostLabel };
  const [, project, title = label] = device;
  return { title, subtitle: project ? `${project} · ${hostLabel}` : hostLabel };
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
  // Apple Watch takes touch, Crown and side button like any Simulator; a host that cannot
  // says so with viewOnly. Wear OS stays view-only either way.
  return target?.platform === "wearos" || target?.viewOnly ? "view" : "control";
}
