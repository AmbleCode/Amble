import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { ProjectDropFeedback, ProjectDropIndicator } from "./project-group-drag-feedback";

/**
 * Where a sidebar project drag will land, drawn over the cell that owns the position: an insertion
 * line on its top or bottom edge, or a highlight over the whole cell it would be dropped into.
 * The parent supplies the positioned box; nothing here takes pointer events or moves a row.
 */
export function ProjectDropIndicatorMark({
  indicator,
  ready,
}: {
  indicator: ProjectDropIndicator;
  ready: boolean;
}) {
  if (indicator.kind === "into") {
    return (
      <View
        pointerEvents="none"
        style={[styles.into, !ready && styles.intoPending]}
        testID={`sidebar-project-drop-into-${indicator.anchorId}`}
      />
    );
  }
  return (
    <View
      pointerEvents="none"
      style={[
        styles.line,
        indicator.edge === "top" ? styles.top : styles.bottom,
        indicator.inside && styles.inside,
      ]}
      testID={`sidebar-project-drop-line-${indicator.anchorId}`}
    >
      <View style={styles.dot} />
    </View>
  );
}

/** The row's name, following the pointer while the row itself stays where it was. */
export function ProjectDragPreview({ label }: { label: string }) {
  return (
    <View pointerEvents="none" style={styles.preview} testID="sidebar-project-drag-preview">
      <Text numberOfLines={1} style={styles.previewText}>
        {label}
      </Text>
    </View>
  );
}

/** Says in words what the line or highlight shows, for screen readers. */
export function ProjectDropAnnouncement({ feedback }: { feedback: ProjectDropFeedback | null }) {
  const { t } = useTranslation();
  let message = "";
  if (feedback) {
    const { action, placement, ready, sourceLabel, targetLabel, groupLabel } = feedback;
    const defaults = {
      create: ready ? "Release to create group" : "Hold to create group",
      join: ready ? "Release to add to group" : "Hold to add to group",
      before: "Move above",
      after: "Move below",
      leave: "Move out of group",
      insert: "Place in group",
    };
    const title = t(
      `sidebar.project.drag.${action}${placement === "center" && !ready ? "Pending" : ""}`,
      { defaultValue: defaults[action] },
    );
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
    message = `${title}: ${detail}`;
  }
  return (
    <View pointerEvents="none" accessibilityLiveRegion="polite" style={styles.announcement}>
      <Text testID="sidebar-project-drop-announcement">{message}</Text>
    </View>
  );
}

const LINE_THICKNESS = 2;
const DOT_SIZE = 6;

const styles = StyleSheet.create((theme) => ({
  line: {
    position: "absolute",
    left: theme.spacing[1],
    right: theme.spacing[1],
    height: LINE_THICKNESS,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.accent,
    zIndex: 10,
  },
  // Centred on the cell edge, so "after this row" and "before the next" draw in one place.
  top: { top: -LINE_THICKNESS / 2 },
  bottom: { bottom: -LINE_THICKNESS / 2 },
  // Lines up with a member's name, well clear of the rail that top-level lines start on.
  inside: { left: theme.spacing[6] },
  dot: {
    position: "absolute",
    left: 0,
    top: (LINE_THICKNESS - DOT_SIZE) / 2,
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.accent,
  },
  into: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 10,
    borderWidth: 2,
    borderRadius: theme.borderRadius.lg,
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accentTint,
  },
  // Shown while the grouping hold is still running.
  intoPending: { opacity: 0.5 },
  preview: {
    width: 200,
    maxWidth: "100%",
    height: 36,
    justifyContent: "center",
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
    opacity: 0.92,
    ...theme.shadow.md,
  },
  previewText: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  announcement: { position: "absolute", width: 1, height: 1, overflow: "hidden", opacity: 0 },
}));
