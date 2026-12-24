import { useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { RetainedPanelActivity, useRetainedPanelActive } from "@/components/retained-panel";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { HostWorkspaceBoardPanel } from "@/features/work-tracking/workspace-board";
import { HostWorkspaceEnvironmentsPanel } from "@/features/workspaces/workspace-environments";
import { HostWorkspaceCleanupPanel } from "@/features/workspaces/workspace-cleanup";
import { availableWorkspaceTools, type WorkspaceTool } from "./availability";
import { WorkspaceToolsPresentation } from "./models-provider";
import { workspaceToolNotice } from "./catalog-model";

export interface WorkspaceToolIntent {
  id: number;
  tool: Exclude<WorkspaceTool, "cleanup">;
}
export interface WorkspaceToolsPanelProps {
  serverId: string;
  workspaceId: string;
  tool: WorkspaceTool;
  active?: boolean;
  intent?: WorkspaceToolIntent;
}
interface VisitedPanel {
  key: string;
  tool: WorkspaceTool;
  serverId: string;
  projectId: string;
  workspaceId: string;
}
function panelKey(tool: WorkspaceTool, serverId: string, projectId: string, workspaceId: string) {
  // Do not mount two consumers of the same retained model: Board owns one per
  // project and Environments one per workspace.
  return JSON.stringify([tool, serverId, projectId, tool === "environments" ? workspaceId : ""]);
}
function remember(entries: readonly VisitedPanel[], entry: VisitedPanel): readonly VisitedPanel[] {
  const previous = entries.find((item) => item.key === entry.key);
  if (previous?.workspaceId === entry.workspaceId && previous.projectId === entry.projectId)
    return entries;
  return [...entries.filter((item) => item.key !== entry.key), entry];
}

/** Headerless composition shared by the contextual route and the Tools catalog.
 * Callers retain the feature model providers; feature owners retain all effects.
 */
export function WorkspaceToolsPanel(props: WorkspaceToolsPanelProps) {
  const inheritedActive = useRetainedPanelActive();
  return (
    <WorkspaceToolsPresentation active={(props.active ?? true) && inheritedActive}>
      <WorkspaceToolsPanelContent {...props} />
    </WorkspaceToolsPresentation>
  );
}
function WorkspaceToolsPanelContent({
  serverId,
  workspaceId,
  tool,
  active = true,
  intent,
}: WorkspaceToolsPanelProps) {
  const inheritedActive = useRetainedPanelActive();
  const connected = useHostRuntimeIsConnected(serverId);
  const session = useSessionStore((state) => state.sessions[serverId]);
  const workspace = session?.workspaces.get(workspaceId);
  const projectId = workspace?.projectId;
  const valid = Boolean(
    workspace?.projectId && !workspace.archivingAt && session?.projects.has(workspace.projectId),
  );
  const notice = workspaceToolNotice(tool, session?.serverInfo, connected, valid);
  const current = useMemo<VisitedPanel | null>(
    () =>
      valid && projectId
        ? {
            key: panelKey(tool, serverId, projectId, workspaceId),
            tool,
            serverId,
            projectId,
            workspaceId,
          }
        : null,
    [valid, projectId, serverId, workspaceId, tool],
  );
  const [visited, setVisited] = useState<readonly VisitedPanel[]>([]);
  const admitted = active && inheritedActive && !notice;
  const scopeEntries = useMemo<VisitedPanel[]>(
    () =>
      valid && projectId
        ? availableWorkspaceTools(session?.serverInfo?.features)
            .filter(
              (item) => !workspaceToolNotice(item.value, session?.serverInfo, connected, true),
            )
            .map((item) => ({
              key: panelKey(item.value, serverId, projectId, workspaceId),
              tool: item.value,
              serverId,
              projectId,
              workspaceId,
            }))
        : [],
    [valid, projectId, session?.serverInfo, connected, serverId, workspaceId],
  );
  // Record only explicitly opened content. The immediate projection avoids a
  // blank first frame; retaining it afterward keeps editors mounted on dismissal.
  const entries = admitted
    ? scopeEntries.reduce<readonly VisitedPanel[]>(remember, visited)
    : visited;
  useEffect(() => {
    if (admitted)
      setVisited((previous) => scopeEntries.reduce<readonly VisitedPanel[]>(remember, previous));
  }, [admitted, scopeEntries]);
  return (
    <View style={styles.root} testID="workspace-tools-panel">
      {notice ? (
        <Text style={styles.notice} accessibilityRole="alert">
          {notice}
        </Text>
      ) : null}
      {entries.map((entry) => {
        const selected = current?.key === entry.key;
        const entryActive = admitted && selected;
        const scope = {
          serverId: entry.serverId,
          projectId: entry.projectId,
          workspaceId: entry.workspaceId,
          active: entryActive,
        };
        const addIntent = entryActive && intent?.tool === entry.tool ? intent.id : undefined;
        return (
          <RetainedPanelActivity key={entry.key} active={entryActive}>
            <View
              style={[styles.root, !selected && styles.hidden]}
              pointerEvents={entryActive ? "auto" : "none"}
            >
              {entry.tool === "board" ? (
                <HostWorkspaceBoardPanel {...scope} addColumnIntent={addIntent} />
              ) : null}
              {entry.tool === "environments" ? (
                <HostWorkspaceEnvironmentsPanel {...scope} editRecipesIntent={addIntent} />
              ) : null}
              {entry.tool === "cleanup" ? <HostWorkspaceCleanupPanel {...scope} /> : null}
            </View>
          </RetainedPanelActivity>
        );
      })}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, minWidth: 0 },
  hidden: { display: "none" },
  notice: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    padding: theme.spacing[3],
  },
}));
