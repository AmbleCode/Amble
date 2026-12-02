import { Text, View, type StyleProp, type ViewStyle } from "react-native";
import { ArrowDown, ArrowUp, FolderInput, FolderPlus } from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { Theme } from "@/styles/theme";
import type { ProjectDropFeedback } from "./project-group-drag-feedback";

const icons = {
  create: withUnistyles(FolderPlus),
  join: withUnistyles(FolderInput),
  before: withUnistyles(ArrowUp),
  after: withUnistyles(ArrowDown),
};
const iconColor = (theme: Theme) => ({ color: theme.colors.foreground });

/** Opaque feedback stays readable over the dragged row and names the drop's result. */
export function ProjectGroupDropHint({ feedback }: { feedback: ProjectDropFeedback }) {
  const { t } = useTranslation();
  const { action, placement, ready, sourceLabel, targetLabel, groupLabel } = feedback;
  const grouping = placement === "center";
  const defaults = {
    create: ready ? "Release to create group" : "Hold to create group",
    join: ready ? "Release to add to group" : "Hold to add to group",
    before: "Move above",
    after: "Move below",
    leave: "Move out of group",
    insert: "Place in group",
  };
  let Icon = placement === "before" ? icons.before : icons.after;
  let placementStyle: StyleProp<ViewStyle> = placement === "before" ? styles.above : styles.below;
  if (grouping) {
    Icon = action === "create" ? icons.create : icons.join;
    placementStyle = styles.group;
  }
  const title = t(`sidebar.project.drag.${action}${grouping && !ready ? "Pending" : ""}`, {
    defaultValue: defaults[action],
  });
  let detail = targetLabel;
  if (action === "create") detail = `${sourceLabel} + ${targetLabel}`;
  if (action === "join") detail = groupLabel ?? targetLabel;
  if (action === "insert" || action === "leave") {
    const position = t(`sidebar.project.drag.${placement}Target`, {
      defaultValue: placement === "before" ? "Above {{name}}" : "Below {{name}}",
      name: targetLabel,
    });
    detail = groupLabel ? `${groupLabel} · ${position}` : position;
  }
  return (
    <View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={[styles.badge, placementStyle, !ready && styles.pending]}
    >
      <View style={styles.heading}>
        <Icon size={16} uniProps={iconColor} />
        <Text style={styles.title}>{title}</Text>
      </View>
      <Text numberOfLines={1} style={styles.detail}>
        {detail}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  badge: {
    position: "absolute",
    left: theme.spacing[2],
    right: theme.spacing[2],
    padding: theme.spacing[2],
    gap: theme.spacing[1],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.accentBorder,
    backgroundColor: theme.colors.surface2,
  },
  group: { top: 0, borderWidth: 2 },
  above: { top: theme.spacing[1] },
  below: { bottom: theme.spacing[1] },
  pending: { borderStyle: "dashed" },
  heading: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  title: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  detail: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
