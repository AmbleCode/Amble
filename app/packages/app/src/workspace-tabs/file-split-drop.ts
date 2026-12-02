import {
  parseWorkspaceFileDragPayload,
  resolveWorkspaceFileDrop,
} from "@/attachments/workspace-file-drag";
import { normalizeWorkspaceFileLocation, type WorkspaceFileLocation } from "@/workspace/file-open";
import { isAbsolutePath } from "@/utils/path";

/** Internal Explorer payloads name files in this workspace. File panes retain
 * all existing host filesystem authorization and format-specific readers. */
export function resolveWorkspaceFileSplitDrop(
  raw: string,
  serverId: string,
  workspaceId: string,
): WorkspaceFileLocation | null {
  if (raw.length > 65536) return null;
  const payload = parseWorkspaceFileDragPayload(raw);
  if (!payload) return null;
  const attachment = resolveWorkspaceFileDrop({ payload, serverId, workspaceId });
  if (!attachment || attachment.capture) return null;
  const location = normalizeWorkspaceFileLocation({
    path: attachment.path,
    ...(attachment.selection.kind === "line_range"
      ? { lineStart: attachment.selection.startLine, lineEnd: attachment.selection.endLine }
      : {}),
  });
  if (
    !location ||
    isAbsolutePath(location.path) ||
    /^[A-Za-z][A-Za-z0-9+.-]*:/.test(location.path) ||
    location.path.includes("\0") ||
    location.path.split("/").includes("..")
  )
    return null;
  return location;
}
