// The layout of this card (a warning edge, what is being asked, the target in its own block, then the
// choices) follows ApprovalCard in src/renderer/src/components/RequestCard.tsx and the .ask rules in
// src/renderer/src/styles/app.css of hermes-conduit-desktop, commit
// cc86cae54b124c5a0247ee65d67c8853e690e04e, Copyright (c) 2026 Eric, MIT.
// See legal/licenses/hermes-conduit-desktop-cc86cae-MIT.txt. Amble draws it with its own theme and controls.
import { useCallback } from "react";
import { View } from "react-native";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import type { AgentPermissionAction } from "@getpaseo/protocol/agent-types";
import { AppearanceText as Text } from "@/appearance/text";
import { Button } from "@/components/ui/button";

const ThemedTriangleAlert = withUnistyles(TriangleAlert);
const warningIconMapping = (theme: Theme) => ({
  size: theme.iconSize.md,
  color: theme.colors.statusWarning,
});

export interface BrowserPressCardProps {
  title: string;
  description: string;
  actions: readonly AgentPermissionAction[];
  compact: boolean;
  disabled: boolean;
  /** The choice on its way to the host. */
  sendingActionId: string | null;
  feedback: string | null;
  onPress(action: AgentPermissionAction): void;
}

/** A held browser press waiting for the person. */
export function BrowserPressCard({
  title,
  description,
  actions,
  compact,
  disabled,
  sendingActionId,
  feedback,
  onPress,
}: BrowserPressCardProps) {
  return (
    <View style={styles.card} testID="browser-press-card">
      <View style={styles.head}>
        <View style={styles.icon}>
          <ThemedTriangleAlert uniProps={warningIconMapping} />
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
      </View>
      {description ? (
        <View style={styles.detail}>
          <Text selectable style={styles.detailText}>
            {description}
          </Text>
        </View>
      ) : null}
      {feedback ? (
        <Text accessibilityRole="alert" style={styles.feedback}>
          {feedback}
        </Text>
      ) : null}
      <View style={compact ? styles.stacked : styles.actions}>
        {actions.map((action) => (
          <Choice
            key={action.id}
            action={action}
            compact={compact}
            disabled={disabled}
            loading={sendingActionId === action.id}
            onPress={onPress}
          />
        ))}
      </View>
    </View>
  );
}

function Choice({
  action,
  compact,
  disabled,
  loading,
  onPress,
}: {
  action: AgentPermissionAction;
  compact: boolean;
  disabled: boolean;
  loading: boolean;
  onPress(action: AgentPermissionAction): void;
}) {
  const press = useCallback(() => onPress(action), [action, onPress]);
  let variant: "default" | "secondary" | "outline" = "secondary";
  if (action.behavior === "deny") variant = "outline";
  else if (action.variant === "primary") variant = "default";
  return (
    <Button
      size={compact ? "md" : "sm"}
      variant={variant}
      disabled={disabled}
      loading={loading}
      onPress={press}
      style={compact ? styles.large : undefined}
      testID={
        action.behavior === "deny"
          ? "permission-request-deny"
          : `permission-request-action-${action.id}`
      }
    >
      {action.label}
    </Button>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    marginVertical: theme.spacing[3],
    padding: theme.spacing[4],
    gap: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.statusWarning,
    backgroundColor: theme.colors.surface1,
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  icon: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.statusWarningTint,
  },
  title: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  detail: {
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  detailText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: 20,
  },
  feedback: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  stacked: { gap: theme.spacing[2] },
  large: { minHeight: 44 },
}));
