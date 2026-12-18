// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ComponentType, ReactNode } from "react";
import { FolderPlus, Import } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { type PressableStateCallbackType, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { DensityIcon } from "@/components/ui/density-icon";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useSidebarViewStore } from "@/stores/sidebar-view-store";
import { density, densityIconBox } from "@/styles/density";
import { useIsCompactFormFactor } from "@/constants/layout";

function SidebarEmptyStateCard({
  testID,
  title,
  description,
  children,
}: {
  testID: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  const compact = useIsCompactFormFactor();
  return (
    <View style={compact ? styles.flat : styles.card} testID={testID}>
      <View style={styles.copy}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{description}</Text>
      </View>
      <View style={styles.actions}>{children}</View>
    </View>
  );
}

function rowStyle({
  hovered = false,
  pressed,
}: PressableStateCallbackType & { hovered?: boolean }) {
  return [styles.row, hovered && !pressed && styles.rowHovered];
}

/** An action drawn as a sidebar row: icon, name and one line saying what it does. */
function SidebarEmptyActionRow({
  icon,
  title,
  description,
  onPress,
  testID,
}: {
  icon: ComponentType<{ size: number; color: string; strokeWidth?: number }>;
  title: string;
  description: string;
  onPress?: () => void;
  testID: string;
}) {
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={description}
      onPress={onPress}
      style={rowStyle}
      highlightStyle={styles.rowPressed}
      testID={testID}
    >
      <View style={styles.iconSlot} aria-hidden>
        <DensityIcon icon={icon} size="sm" strokeWidth={1.75} color="foregroundMuted" />
      </View>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.description}>{description}</Text>
      </View>
    </PressHighlight>
  );
}

/**
 * The two things the sidebar's workspace list says when it has no rows.
 *
 * Both are bodies, not screens: a list mode renders one where its groups would go, inside its own
 * scroll and below the section header it already owns. The header carries the display menu's
 * trigger, and an empty state that replaces the list rather than its body takes the header with
 * it — which is how filtering the last row away used to close the menu you were filtering from.
 */
export function SidebarFilterEmptyState() {
  const { t } = useTranslation();
  // Clears every filter that can empty the list, not just the one that did. The card names no
  // filter, so a Clear that undid only one of the active filters would leave it on screen looking
  // like it had failed. Background workspaces are one of those: hidden ones can empty the list.
  const clearFilters = useSidebarViewStore((state) => state.clearHidingFilters);

  return (
    <SidebarEmptyStateCard
      testID="sidebar-filter-empty-state"
      title={t("sidebar.filterEmpty.title")}
      description={t("sidebar.filterEmpty.description")}
    >
      <Button
        variant="secondary"
        size="sm"
        style={styles.action}
        textStyle={styles.actionText}
        onPress={clearFilters}
      >
        {t("sidebar.filterEmpty.clear")}
      </Button>
    </SidebarEmptyStateCard>
  );
}

export function SidebarProjectEmptyState({
  onAddProject,
  onImportSession,
}: {
  onAddProject?: () => void;
  onImportSession?: () => void;
}) {
  const { t } = useTranslation();

  return (
    <View testID="sidebar-project-empty-state">
      <SidebarEmptyActionRow
        icon={FolderPlus}
        title={t("sidebar.actions.addProject")}
        description={t("sidebar.project.empty.addProjectDescription")}
        onPress={onAddProject}
        testID="sidebar-empty-add-project"
      />
      <SidebarEmptyActionRow
        icon={Import}
        title={t("importSession.title")}
        description={t("sidebar.project.empty.importSessionDescription")}
        onPress={onImportSession}
        testID="sidebar-empty-import-session"
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  flat: { paddingHorizontal: 6, paddingVertical: 12 },
  card: {
    marginTop: theme.spacing[3],
    padding: theme.spacing[4],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
  },
  copy: {
    gap: theme.spacing[1],
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    marginTop: theme.spacing[4],
  },
  action: {
    maxWidth: "100%",
  },
  actionText: {
    flexShrink: 1,
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.normal,
  },
  description: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  // The geometry, radius and fills of a project row.
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[2],
    minHeight: density.rowHeight,
    marginBottom: theme.spacing[1],
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    userSelect: "none",
  },
  rowHovered: {
    backgroundColor: theme.colors.surfaceSidebarHover,
  },
  rowPressed: {
    backgroundColor: theme.colors.surface2,
  },
  iconSlot: {
    width: densityIconBox("sm"),
    flexShrink: 0,
    alignItems: "center",
    paddingTop: 2,
  },
  rowCopy: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
  },
}));
