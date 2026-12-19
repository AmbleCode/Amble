// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { type ReactNode, useCallback } from "react";
import { FolderPlus, Import, Plus } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useSidebarViewStore } from "@/stores/sidebar-view-store";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { Theme } from "@/styles/theme";

const ThemedFolderPlus = withUnistyles(FolderPlus);
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

function SidebarEmptyStateCard({
  testID,
  title,
  description,
  showIcon = false,
  stackActions = false,
  children,
}: {
  testID: string;
  title: string;
  description: string;
  /** A small folder glyph in a tile beside the copy; off for a plain text card. */
  showIcon?: boolean;
  /** Full-width actions, one per line, instead of a wrapping row. */
  stackActions?: boolean;
  children: ReactNode;
}) {
  const compact = useIsCompactFormFactor();
  return (
    <View style={compact ? styles.flat : styles.card} testID={testID}>
      <View style={styles.header}>
        {showIcon && !compact ? (
          <View style={styles.iconTile} testID={`${testID}-icon`}>
            <ThemedFolderPlus size={16} strokeWidth={1.75} uniProps={mutedIcon} />
          </View>
        ) : null}
        <View style={styles.copy}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.description}>{description}</Text>
        </View>
      </View>
      <View style={stackActions && !compact ? styles.actionsStacked : styles.actions}>
        {children}
      </View>
    </View>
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
  const clearLabelFilter = useSidebarViewStore((state) => state.clearLabelFilter);
  const clearProjectFilters = useSidebarViewStore((state) => state.clearProjectFilters);
  // Clears every filter that can empty the list, not just the one that did. The card names no
  // filter, so a Clear that undid only one of two active filters would leave it on screen looking
  // like it had failed.
  const clearFilters = useCallback(() => {
    clearLabelFilter();
    clearProjectFilters();
  }, [clearLabelFilter, clearProjectFilters]);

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
    <SidebarEmptyStateCard
      testID="sidebar-project-empty-state"
      title={t("sidebar.project.empty.title")}
      description={t("sidebar.project.empty.description")}
      showIcon
      stackActions
    >
      <Button
        variant="secondary"
        size="sm"
        leftIcon={Plus}
        style={styles.actionStacked}
        textStyle={styles.actionText}
        onPress={onAddProject}
      >
        {t("sidebar.actions.addProject")}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        leftIcon={Import}
        style={styles.actionStacked}
        textStyle={styles.actionText}
        onPress={onImportSession}
      >
        {t("importSession.title")}
      </Button>
    </SidebarEmptyStateCard>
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
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
  },
  // The glyph's tile is the card's only decoration: a quiet fill, no border, no accent.
  iconTile: {
    width: 32,
    height: 32,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surfaceSidebarHover,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: theme.spacing[1],
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    marginTop: theme.spacing[4],
  },
  actionsStacked: {
    flexDirection: "column",
    alignItems: "stretch",
    gap: theme.spacing[2],
    marginTop: theme.spacing[4],
  },
  action: {
    maxWidth: "100%",
  },
  actionStacked: {
    alignSelf: "stretch",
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
}));
