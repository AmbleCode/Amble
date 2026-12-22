import { useCallback, useMemo } from "react";
import { Text } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import Check from "lucide-react-native/icons/check";
import Square from "lucide-react-native/icons/square";
import { StyleSheet } from "react-native-unistyles";
import { ProjectIconView } from "@/components/project-icon-view";
import { useProjectIcons } from "@/projects/icons";
import { createProjectIconTarget } from "@/projects/icon-target";
import { useSessionStore } from "@/stores/session-store";

/** Display identity never changes the opaque ID submitted to the grant owner. */
export function ProjectAccessChoice({
  serverId,
  id,
  title,
  projectId,
  workspaceId,
  selected,
  busy,
  testID,
  onToggle,
}: {
  serverId: string;
  id: string;
  title: string;
  projectId?: string;
  workspaceId?: string;
  selected: boolean;
  busy: boolean;
  testID: string;
  onToggle: (id: string) => void;
}) {
  const workspace = useSessionStore((state) =>
    workspaceId ? state.sessions[serverId]?.workspaces.get(workspaceId) : undefined,
  );
  const resolvedProjectId = projectId ?? workspace?.projectId;
  const project = useSessionStore((state) =>
    resolvedProjectId ? state.sessions[serverId]?.projects.get(resolvedProjectId) : undefined,
  );
  const viewKey = `${serverId}:${resolvedProjectId ?? workspaceId ?? id}`;
  const iconTargets = useMemo(() => {
    const target = createProjectIconTarget({
      projectViewKey: viewKey,
      placement: {
        serverId,
        projectId: resolvedProjectId ?? "",
        iconWorkingDir: project?.projectRootPath ?? workspace?.projectRootPath ?? "",
        customIconRevision:
          project?.projectCustomIconRevision ?? workspace?.projectCustomIconRevision,
        iconRevision: project?.projectIconRevision,
      },
    });
    return target ? [target] : [];
  }, [serverId, resolvedProjectId, viewKey, project, workspace]);
  const icons = useProjectIcons({ projects: iconTargets });
  const toggle = useCallback(() => onToggle(id), [onToggle, id]);
  const accessibilityState = useMemo(
    () => ({ checked: selected, disabled: busy }),
    [selected, busy],
  );
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityLabel={title}
      accessibilityState={accessibilityState}
      aria-checked={selected}
      disabled={busy}
      onPress={toggle}
      style={[styles.row, selected && styles.selected]}
    >
      {selected ? (
        <Check size={20} color={styles.label.color} />
      ) : (
        <Square size={20} color={styles.label.color} />
      )}
      <ProjectIconView
        iconDataUri={icons.get(viewKey) ?? null}
        initial={(project?.projectDisplayName ?? workspace?.projectDisplayName ?? title)
          .trim()
          .charAt(0)
          .toUpperCase()}
        projectViewKey={viewKey}
        size={styles.icon.width}
        textStyle={styles.initial}
      />
      <Text style={styles.label}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
  },
  selected: { borderColor: theme.colors.accent, backgroundColor: theme.colors.surface2 },
  icon: { width: theme.iconSize.lg },
  initial: { fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.semibold },
  label: { color: theme.colors.foreground, flex: 1, minWidth: 0 },
}));
