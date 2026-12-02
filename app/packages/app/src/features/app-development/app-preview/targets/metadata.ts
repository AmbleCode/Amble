import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { PreviewViewportSchema } from "./model";
import type { JsonValue } from "@getpaseo/protocol/agent-types";

/** Public display metadata survives private viewer retirement; it grants no access. */
export function resolvePreviewTargetName(
  state: JsonValue | undefined,
  context: { serverId: string; workspaceId: string },
  browserTitle?: string,
): string | null {
  if (!state || typeof state !== "object" || Array.isArray(state)) return null;
  const name = typeof state.previewTargetName === "string" ? state.previewTargetName.trim() : "";
  if (name) return name.slice(0, 80);
  if (state.ambleView !== "studio") return null;
  const remote = state.remoteStudio;
  if (
    remote &&
    typeof remote === "object" &&
    !Array.isArray(remote) &&
    remote.serverId === context.serverId &&
    remote.workspaceId === context.workspaceId &&
    typeof remote.scriptName === "string"
  )
    return browserTitle?.trim().slice(0, 80) || remote.scriptName.trim().slice(0, 80) || null;
  return null;
}

export function usePreviewTargetName({
  serverId,
  workspaceId,
  tabId,
  browserTitle,
}: {
  serverId: string;
  workspaceId: string;
  tabId: string;
  browserTitle?: string;
}) {
  const key = buildWorkspaceTabPersistenceKey({ serverId, workspaceId });
  return useWorkspaceLayoutStore((store) => {
    const layout = key ? store.layoutByWorkspace[key] : null;
    const state = layout
      ? collectAllTabs(layout.root).find((tab) => tab.tabId === tabId)?.state
      : null;
    return resolvePreviewTargetName(state, { serverId, workspaceId }, browserTitle);
  });
}
export function parsePreviewViewport(value: unknown) {
  const parsed = PreviewViewportSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}
