import { Platform } from "react-native";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { workspaceViewTabs } from "./workspace-view";
import { useResumeViewAction } from "./resume-view";

/** Select the existing service owner; opening never starts or replaces a service. */
export function usePreviewSwipeAction(options?: { expanded?: boolean }) {
  const selection = useActiveWorkspaceSelection();
  const workspaceKey = selection ? `${selection.serverId}:${selection.workspaceId}` : "";
  const layout = useWorkspaceLayoutStore((state) => state.layoutByWorkspace[workspaceKey]);
  const open = useResumeViewAction(
    selection,
    workspaceViewTabs(layout).app?.tabId,
    options?.expanded ?? true,
  );
  return Platform.OS !== "web" && selection ? open : undefined;
}
