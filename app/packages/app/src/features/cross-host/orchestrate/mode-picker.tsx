// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useState, type ComponentType, type ReactElement } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import ArrowDownToLine from "lucide-react-native/icons/arrow-down-to-line";
import Monitor from "lucide-react-native/icons/monitor";
import Network from "lucide-react-native/icons/network";
import { useIsCompactFormFactor } from "@/constants/layout";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { ChoiceCard } from "@/components/ui/choice-card";
import type { OrchestrateModeId } from "./types";

export interface OrchestrateModeOption {
  id: OrchestrateModeId;
  title: string;
  /** The one-line explanation. An unavailable mode shows its reason here instead. */
  description: string;
  unavailable: boolean;
}

type ModeIconComponent = ComponentType<{ color: string; size: number }>;

const MODE_ICONS: Record<OrchestrateModeId, ModeIconComponent> = {
  local: Monitor,
  "cross-host": Network,
  "remote-agent": ArrowDownToLine,
};

function ModeIconGlyph({
  Icon,
  iconColor,
}: {
  Icon: ModeIconComponent;
  iconColor: string;
}): ReactElement {
  return <Icon size={ICON_SIZE.lg} color={iconColor} />;
}

const ThemedModeIcon = withUnistyles(ModeIconGlyph);

const selectedIconMapping = (theme: Theme) => ({ iconColor: theme.colors.foreground });
const mutedIconMapping = (theme: Theme) => ({ iconColor: theme.colors.foregroundMuted });

function ModeIcon({ id, selected }: { id: OrchestrateModeId; selected: boolean }): ReactElement {
  return (
    <ThemedModeIcon
      Icon={MODE_ICONS[id]}
      uniProps={selected ? selectedIconMapping : mutedIconMapping}
    />
  );
}

function ModeRow({
  option,
  selected,
  onSelect,
}: {
  option: OrchestrateModeOption;
  selected: boolean;
  onSelect: (id: OrchestrateModeId) => void;
}): ReactElement {
  const handlePress = useCallback(() => onSelect(option.id), [onSelect, option.id]);
  return (
    <ChoiceCard
      title={option.title}
      description={option.description}
      Icon={MODE_ICONS[option.id]}
      selected={selected}
      dimmed={option.unavailable}
      testID={`orchestrate-mode-${option.id}`}
      checkTestID="orchestrate-mode-check"
      onPress={handlePress}
    />
  );
}

/**
 * The mode choice, and nothing else. An unavailable mode keeps its row and stays
 * selectable, because the recovery belongs in the panel that can perform it.
 *
 * Compact widths collapse the group to a one-line summary once a mode is chosen,
 * so the task field and the working area get the room back. Desktop keeps it open.
 */
export function OrchestrateModePicker({
  mode,
  options,
  onChange,
  heading,
  changeLabel,
  testID = "orchestrate-mode-picker",
}: {
  mode: OrchestrateModeId;
  options: readonly OrchestrateModeOption[];
  onChange: (mode: OrchestrateModeId) => void;
  heading: string;
  changeLabel: string;
  testID?: string;
}): ReactElement {
  const isCompact = useIsCompactFormFactor();
  const [expanded, setExpanded] = useState(true);
  const selected = options.find((option) => option.id === mode);
  const handleChange = useCallback(
    (next: OrchestrateModeId) => {
      onChange(next);
      if (isCompact) setExpanded(false);
    },
    [isCompact, onChange],
  );
  const handleExpand = useCallback(() => setExpanded(true), []);

  if (isCompact && !expanded && selected) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${selected.title}. ${changeLabel}`}
        testID={`${testID}-change`}
        onPress={handleExpand}
        style={styles.collapsed}
      >
        <View style={styles.rowHeader}>
          <ModeIcon id={selected.id} selected />
          <Text style={styles.rowTitle} numberOfLines={1}>
            {selected.title}
          </Text>
          <Text style={styles.changeLabel} numberOfLines={1}>
            {changeLabel}
          </Text>
        </View>
      </Pressable>
    );
  }

  return (
    <View style={styles.group} testID={testID}>
      <Text style={styles.heading}>{heading}</Text>
      <View
        style={[styles.rows, !isCompact && styles.rowsWide]}
        accessibilityRole="radiogroup"
        accessibilityLabel={heading}
      >
        {options.map((option) => (
          <ModeRow
            key={option.id}
            option={option}
            selected={option.id === mode}
            onSelect={handleChange}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  group: {
    gap: theme.spacing[2],
  },
  heading: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  rows: {
    gap: theme.spacing[2],
  },
  rowsWide: {
    flexDirection: "row",
  },
  rowHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  rowTitle: {
    flex: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  collapsed: {
    minHeight: 44,
    justifyContent: "center",
  },
  changeLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
