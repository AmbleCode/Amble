import { type ReactElement, useCallback, useState } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { createHostBackgroundWorkModel } from "@/background-work";
import { ScheduleFormSheet } from "@/components/schedules/schedule-form-sheet";
import { MenuItem, MenuRoot, MenuSeparator, MenuSurface, MenuTrigger } from "@/components/ui/menu";
import { composerPillStyles } from "@/composer/pill-styles";
import { useComposerTrackFit } from "@/composer/tracks";
import { useAutoRestartCard } from "./notice-model";

const ThemedMoreHorizontal = withUnistyles(MoreHorizontal, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

/** Wider than the longest sentence this pill has to show, so a long account still ellipsizes. */
const PILL_MAX_WIDTH = 480;

/**
 * The chat's pending automatic continuation, above the message box. It is one composer pill like
 * the queue and background-work pills beside it: the sentence, the countdown and the one action a
 * person reaches for most (Send now) sit on the rail's single line. +10m, Edit and Cancel stay in
 * the pill's overflow menu so none of them make the pill taller than its neighbours.
 *
 * Cancel stops the host's one-time schedule through the existing background-work Stop. Send now,
 * +10m and Edit only move or open the saved schedule; the schedule service still waits for the
 * chat to be idle and no approval to be pending.
 */
export function AutoRestartNotice({
  model,
  serverId,
}: {
  model: ReturnType<typeof createHostBackgroundWorkModel>;
  serverId: string;
}): ReactElement | null {
  const card = useAutoRestartCard({ model, serverId });
  const fit = useComposerTrackFit();
  const [moreFocused, setMoreFocused] = useState(false);
  if (!card.item) return null;

  // The rail measures its own width, which is the width actually available to a pill. The pinned
  // queue controls sit over its right edge, so subtract their inset too. Before the first
  // measurement the pill keeps its natural size; one frame later it caps to the rail and the label
  // ellipsizes instead of pushing its neighbours out of view.
  const available = fit?.viewportWidth
    ? Math.max(0, fit.viewportWidth - fit.queueInset)
    : PILL_MAX_WIDTH;
  const maxWidth = Math.min(available, PILL_MAX_WIDTH);
  const canWait = !card.pending && Boolean(card.scheduleId);
  const canEdit = canWait && Boolean(card.client);

  return (
    <>
      <View style={[composerPillStyles.body, { maxWidth }]} testID="auto-restart-notice">
        <View style={styles.heading}>
          <Text
            style={composerPillStyles.label}
            numberOfLines={1}
            ellipsizeMode="tail"
            accessibilityLiveRegion="polite"
            testID="auto-restart-text"
          >
            {card.text}
          </Text>
          {card.error ? (
            <Text
              style={styles.error}
              numberOfLines={1}
              accessibilityLiveRegion="polite"
              testID="auto-restart-error-text"
            >
              {card.error}
            </Text>
          ) : card.pending && card.cancelLabel !== "Cancel" ? (
            <Text
              style={styles.pending}
              numberOfLines={1}
              accessibilityLiveRegion="polite"
              testID="auto-restart-cancel-status"
            >
              {card.cancelLabel}
            </Text>
          ) : card.countdown ? (
            <Text style={styles.countdown} numberOfLines={1} testID="auto-restart-countdown">
              {card.countdown}
            </Text>
          ) : null}
        </View>
        <View style={styles.actions}>
          <PillAction
            label="Send now"
            accessibilityLabel={`Send now. ${card.text}`}
            testID="auto-restart-send-now"
            disabled={card.pending || !card.scheduleId}
            onPress={card.sendNow}
            primary
          />
          <MenuRoot compactMode="sheet">
            <MenuTrigger
              accessibilityRole="button"
              accessibilityLabel={`More actions for the scheduled continuation. ${card.text}`}
              testID="auto-restart-actions"
              hitSlop={4}
              onFocus={() => setMoreFocused(true)}
              onBlur={() => setMoreFocused(false)}
              style={({ hovered, pressed, open }) => [
                styles.moreTrigger,
                (hovered || pressed || open) && styles.actionActive,
                moreFocused && styles.actionFocused,
              ]}
            >
              <ThemedMoreHorizontal size={16} />
            </MenuTrigger>
            <MenuSurface
              side="top"
              align="end"
              offset={8}
              minWidth={220}
              sheetTitle="Scheduled continuation"
              testID="auto-restart-actions-menu"
            >
              <MenuItem
                accessibilityLabel={`Wait 10 more minutes. ${card.text}`}
                disabled={!canWait}
                onSelect={card.later}
                testID="auto-restart-later"
              >
                +10m
              </MenuItem>
              <MenuItem
                accessibilityLabel={`Edit the scheduled continuation. ${card.text}`}
                disabled={!canEdit}
                onSelect={card.edit}
                testID="auto-restart-edit"
              >
                Edit
              </MenuItem>
              {card.canCancel ? (
                <>
                  <MenuSeparator />
                  <MenuItem
                    accessibilityLabel={`Cancel automatic restart. ${card.text}`}
                    destructive
                    disabled={card.pending}
                    onSelect={card.cancel}
                    testID="auto-restart-cancel"
                  >
                    {card.cancelLabel}
                  </MenuItem>
                </>
              ) : null}
            </MenuSurface>
          </MenuRoot>
        </View>
      </View>
      <ScheduleFormSheet
        serverId={serverId}
        visible={card.editing !== null}
        mode="edit"
        schedule={card.editing ?? undefined}
        onClose={card.closeEditor}
      />
    </>
  );
}

/** A text action sized for a 32pt pill: the pill's padding and border leave 22pt for content. */
function PillAction({
  label,
  accessibilityLabel,
  testID,
  disabled,
  onPress,
  primary = false,
}: {
  label: string;
  accessibilityLabel: string;
  testID: string;
  disabled?: boolean;
  onPress: () => void;
  primary?: boolean;
}): ReactElement {
  const [focused, setFocused] = useState(false);
  const handleFocus = useCallback(() => setFocused(true), []);
  const handleBlur = useCallback(() => setFocused(false), []);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      onFocus={handleFocus}
      onBlur={handleBlur}
      hitSlop={4}
      testID={testID}
      style={(state) => [
        styles.action,
        primary && styles.actionPrimary,
        (state.pressed || (state as { hovered?: boolean }).hovered) && styles.actionActive,
        focused && !disabled && styles.actionFocused,
        disabled && styles.actionDisabled,
      ]}
    >
      <Text numberOfLines={1} style={[styles.actionLabel, primary && styles.actionLabelPrimary]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  heading: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    flexShrink: 1,
    flexBasis: "auto",
    minWidth: 0,
  },
  countdown: {
    flexShrink: 0,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
  },
  pending: {
    flexShrink: 0,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  error: {
    flexShrink: 1,
    minWidth: 0,
    fontSize: theme.fontSize.sm,
    color: theme.colors.statusDanger,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    flexShrink: 0,
  },
  action: {
    height: 22,
    justifyContent: "center",
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.full,
  },
  actionPrimary: {
    backgroundColor: theme.colors.surface2,
  },
  actionActive: {
    backgroundColor: theme.colors.surface3,
  },
  actionFocused: {
    outlineStyle: "solid",
    outlineWidth: 2,
    outlineColor: theme.colors.accent,
    outlineOffset: 1,
  },
  actionDisabled: {
    opacity: theme.opacity[50],
  },
  actionLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  actionLabelPrimary: {
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.medium,
  },
  moreTrigger: {
    height: 22,
    width: 22,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.full,
  },
}));
