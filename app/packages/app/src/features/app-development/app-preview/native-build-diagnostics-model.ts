import {
  NativePreviewStateSchema,
  type NativeBuildDiagnostics,
  type NativeBuildIssue,
  type NativePreviewState,
} from "@getpaseo/protocol/native-preview-control";
import type { WorkspaceFileLocation } from "@/workspace/file-open";

/** Keep one control's older run or observation from replacing a newer snapshot. */
export function readNativeBuildState(
  value: unknown,
  identity: { projectId: string; workspaceId: string; targetId?: string },
  current: NativePreviewState | null,
): NativePreviewState | null {
  const parsed = NativePreviewStateSchema.safeParse(value);
  if (
    !parsed.success ||
    parsed.data.projectId !== identity.projectId ||
    parsed.data.workspaceId !== identity.workspaceId
  )
    return null;
  const next = parsed.data;
  if (identity.targetId && next.targetId && identity.targetId !== next.targetId) return null;
  if (!current || current.projectId !== next.projectId || current.workspaceId !== next.workspaceId)
    return next;
  if (next.revision < current.revision) return current;
  if (
    next.revision === current.revision &&
    next.targetId === current.targetId &&
    olderObservation(next, current)
  )
    return current;
  if (
    next.revision === current.revision &&
    next.targetId === current.targetId &&
    current.buildDiagnostics &&
    next.buildDiagnostics &&
    next.buildDiagnostics.sequence < current.buildDiagnostics.sequence
  )
    return current;
  return next;
}

function olderObservation(next: NativePreviewState, current: NativePreviewState): boolean {
  return Boolean(
    (next.runtimeConsole &&
      current.runtimeConsole &&
      next.runtimeConsole.sequence < current.runtimeConsole.sequence) ||
    (next.buildTimeline &&
      current.buildTimeline &&
      next.buildTimeline.sequence < current.buildTimeline.sequence),
  );
}

export function nativeBuildIssueLocation(issue: NativeBuildIssue): WorkspaceFileLocation | null {
  if (!issue.location) return null;
  return {
    path: issue.location.path,
    ...(issue.location.line ? { lineStart: issue.location.line } : {}),
    ...(issue.location.column && issue.location.line ? { columnStart: issue.location.column } : {}),
  };
}

export function nativeBuildProgressText(snapshot: NativeBuildDiagnostics): string {
  const stage = {
    preparing: "Preparing build",
    compiling: "Compiling",
    linking: "Linking",
    packaging: "Packaging",
  }[snapshot.stage];
  return snapshot.completedUnits
    ? `${stage} · ${snapshot.completedUnits} compile steps observed`
    : stage;
}
