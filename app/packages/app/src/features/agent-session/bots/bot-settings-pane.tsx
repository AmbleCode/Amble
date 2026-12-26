import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import PanelRight from "lucide-react-native/icons/panel-right";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PressHighlight } from "@/components/ui/press-highlight";

const MutedChevron = withUnistyles(ChevronRight, (theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.md,
}));

const EXPANDED = { expanded: true };
const COLLAPSED = { expanded: false };

/**
 * Shows or hides the bot settings pane. It is icon-only, with the Explorer toggle's right-panel
 * icon, and sits at the right end of the header.
 */
export function BotSettingsToggle({ open, toggle }: { open: boolean; toggle(): void }) {
  const { t } = useTranslation();
  const label = open ? t("Close bot settings") : t("Open bot settings");
  return (
    <Tooltip delayDuration={300} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          leftIcon={PanelRight}
          accessibilityLabel={label}
          accessibilityState={open ? EXPANDED : COLLAPSED}
          onPress={toggle}
          testID="bot-settings-toggle"
        />
      </TooltipTrigger>
      <TooltipContent side="bottom">
        <Text style={styles.tooltipText}>{label}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

/** A small muted heading over a group of rows, such as Brain, Knows, Does or Rules. */
export function BotSettingsGroupTitle({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" style={styles.groupTitle}>
      {children}
    </Text>
  );
}

/** A row that opens one of the bot's existing panels, with its current state on the right. */
export function BotSettingsLinkRow({
  label,
  value,
  onPress,
  testID,
}: {
  label: string;
  value?: string;
  onPress(): void;
  testID: string;
}) {
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      onPress={onPress}
      style={styles.linkRow}
      testID={testID}
    >
      <Text style={styles.linkLabel}>{label}</Text>
      <View style={styles.linkTrailing}>
        {!!value && (
          <Text style={styles.linkValue} numberOfLines={1}>
            {value}
          </Text>
        )}
        <MutedChevron />
      </View>
    </PressHighlight>
  );
}

export interface BotSettingsListRow {
  id: string;
  label: string;
  /** The count or state on the right; omitted when nothing is known. */
  value?: string;
  onPress(): void;
}

/** One card of drawer rows, each opening an existing owner, separated by dividers. */
export function BotSettingsLinkList({
  rows,
  testIDPrefix,
}: {
  rows: readonly BotSettingsListRow[];
  testIDPrefix: string;
}) {
  return (
    <View style={styles.list}>
      {rows.map((row, index) => (
        <PressHighlight
          key={row.id}
          accessibilityRole="button"
          accessibilityLabel={row.value ? `${row.label}: ${row.value}` : row.label}
          onPress={row.onPress}
          style={[styles.listRow, index > 0 && styles.listDivider]}
          testID={`${testIDPrefix}-${row.id}`}
        >
          <Text style={styles.linkLabel}>{row.label}</Text>
          <View style={styles.linkTrailing}>
            {!!row.value && (
              <Text style={styles.linkValue} numberOfLines={1}>
                {row.value}
              </Text>
            )}
            <MutedChevron />
          </View>
        </PressHighlight>
      ))}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  tooltipText: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm },
  list: {
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: "hidden",
  },
  listRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    minHeight: 44,
    paddingHorizontal: theme.spacing[3],
  },
  listDivider: { borderTopWidth: 1, borderTopColor: theme.colors.border },
  groupTitle: {
    marginTop: theme.spacing[2],
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    minHeight: 44,
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  linkLabel: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  linkTrailing: {
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  linkValue: { flexShrink: 1, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
