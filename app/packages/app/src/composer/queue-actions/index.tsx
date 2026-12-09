import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { ArrowUp, Pencil, Trash2 } from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ICON_SIZE, type Theme } from "@/styles/theme";

const ThemedPencil = withUnistyles(Pencil);
const ThemedArrowUp = withUnistyles(ArrowUp);
const ThemedTrash2 = withUnistyles(Trash2);
const foreground = (theme: Theme) => ({ color: theme.colors.foreground });
const accentForeground = (theme: Theme) => ({ color: theme.colors.accentForeground });
// 32px visible button plus 6px on each side gives the 44px compact touch target.
const DELETE_HIT_SLOP = 6;

/**
 * Shared presentation for the composer's existing per-item edit/send actions.
 * A stalled item that cannot send offers Delete (`onDelete`) in place of Send.
 */
export function QueueActionButtons({
  onEdit,
  onSendNow,
  editLabel,
  sendNowLabel,
  editDisabled = false,
  sendDisabled = false,
  onDelete,
  deleteLabel = "Delete queued message",
  deleteDisabled = false,
  retryAlongsideDelete = false,
}: {
  onEdit(): void;
  onSendNow(): void;
  editLabel: string;
  sendNowLabel: string;
  editDisabled?: boolean;
  sendDisabled?: boolean;
  onDelete?(): void;
  deleteLabel?: string;
  deleteDisabled?: boolean;
  /** Keep the send action (as Retry) beside Delete for an item that failed to send. */
  retryAlongsideDelete?: boolean;
}) {
  return (
    <View style={styles.actions}>
      <Pressable
        onPress={onEdit}
        style={styles.button}
        accessibilityLabel={editLabel}
        accessibilityRole="button"
        disabled={editDisabled}
      >
        <ThemedPencil size={ICON_SIZE.sm} uniProps={foreground} />
      </Pressable>
      {onDelete ? (
        <>
          <Tooltip delayDuration={0} enabledOnDesktop enabledOnMobile={false}>
            <TooltipTrigger
              onPress={onDelete}
              style={styles.button}
              hitSlop={DELETE_HIT_SLOP}
              accessibilityLabel={deleteLabel}
              accessibilityRole="button"
              disabled={deleteDisabled}
            >
              <ThemedTrash2 size={ICON_SIZE.sm} uniProps={foreground} />
            </TooltipTrigger>
            <TooltipContent side="top" align="center" offset={8}>
              <Text style={styles.tooltipText}>{deleteLabel}</Text>
            </TooltipContent>
          </Tooltip>
          {retryAlongsideDelete ? (
            <Pressable
              onPress={onSendNow}
              style={[styles.button, styles.send]}
              accessibilityLabel={sendNowLabel}
              accessibilityRole="button"
              disabled={sendDisabled}
            >
              <ThemedArrowUp size={ICON_SIZE.sm} uniProps={accentForeground} />
            </Pressable>
          ) : null}
        </>
      ) : (
        <Pressable
          onPress={onSendNow}
          style={[styles.button, styles.send]}
          accessibilityLabel={sendNowLabel}
          accessibilityRole="button"
          disabled={sendDisabled}
        >
          <ThemedArrowUp size={ICON_SIZE.sm} uniProps={accentForeground} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  actions: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  button: {
    width: 32,
    height: 32,
    borderRadius: theme.borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface2,
  },
  send: { backgroundColor: theme.colors.accent },
  tooltipText: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
