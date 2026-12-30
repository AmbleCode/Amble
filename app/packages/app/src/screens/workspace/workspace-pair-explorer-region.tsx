import { useMemo, type ReactNode } from "react";
import { resolveExplorerSidebarWidth } from "@/components/explorer-sidebar-layout";
import { TrailingRegionOverride, useTrailingRegionLayout } from "@/shell-layout/provider";
import { useWorkspaceExplorerIntent } from "@/shell-layout/use-active-workspace-explorer-intent";
import type { WorkspaceRef } from "@/workspace/ref";

/**
 * The shell solves one Explorer, for the route's workspace. Side by side, each workspace keeps its
 * own open state and width, sized against its own pane. A compact overlay stays as the shell has it.
 */
export function WorkspacePairExplorerRegion({
  workspace,
  paired,
  paneWidth,
  children,
}: {
  workspace: WorkspaceRef;
  paired: boolean;
  paneWidth: number;
  children: ReactNode;
}) {
  const shell = useTrailingRegionLayout();
  const intent = useWorkspaceExplorerIntent(workspace, { enabled: paired });
  const value = useMemo(() => {
    if (!paired || paneWidth <= 0 || shell.placement === "overlay") return shell;
    const width = intent.open
      ? resolveExplorerSidebarWidth({
          requestedWidth: intent.preferredWidth,
          containerWidth: paneWidth,
          minWidth: intent.minWidth,
        })
      : 0;
    return {
      ...shell,
      placement: intent.open ? ("dock" as const) : ("hidden" as const),
      visible: intent.open,
      interactive: intent.open,
      resizable: intent.open,
      width,
      minWidth: intent.minWidth,
      containerWidth: paneWidth,
      tabRailWidth: width,
    };
  }, [shell, paired, paneWidth, intent.open, intent.preferredWidth, intent.minWidth]);
  return <TrailingRegionOverride value={value}>{children}</TrailingRegionOverride>;
}
