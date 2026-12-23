import { useCallback, useMemo, type ReactNode } from "react";
import { Text, View, type AccessibilityState } from "react-native";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import Globe from "lucide-react-native/icons/globe";
import Play from "lucide-react-native/icons/play";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { extraMutedIconColorMapping } from "@/components/ui/icon-color";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { Button } from "@/components/ui/button";
import { HEADER_CONTROL_HEIGHT, mapLayout } from "@/components/ui/control-geometry";
import { DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export { useWorkspaceCommandSelection } from "./selection";
const ThemedChevronDown = withUnistyles(ChevronDown);

// The selector carries the selected item's type icon, matching the list rows: a command is a
// play button, a service keeps its service icon. A monitor-with-play icon implied a desktop UI
// for backend services that only expose an HTTP endpoint.
export function workspaceCommandIcon(type: WorkspaceScriptPayload["type"] | undefined) {
  return type === "script" ? Play : Globe;
}

export function WorkspaceCommandTrigger({
  selected,
  disabled,
  pending,
  onRun,
  hideLabels = false,
  arrowState,
  arrowAdornment,
}: {
  selected: WorkspaceScriptPayload | undefined;
  disabled: boolean;
  pending: boolean;
  onRun(name: string): void;
  hideLabels?: boolean;
  /** What the menu behind the arrow currently holds open, for assistive technology. */
  arrowState?: AccessibilityState;
  /** A mark shown beside the arrow's chevron. */
  arrowAdornment?: ReactNode;
}) {
  const run = useCallback(() => {
    if (selected && !disabled && !pending) onRun(selected.scriptName);
  }, [selected, disabled, pending, onRun]);
  const label = selected?.type === "script" ? "Run command" : "Open app";
  // The type icon, target name and accessible name/tooltip carry the action, so no visible
  // "Run command"/"Open app" words.
  const actionLabel = selected ? `${label}: ${selected.scriptName}` : "Choose a command";
  const scriptName = selected?.scriptName;
  const shortScriptName =
    scriptName && scriptName.length > 14 ? `${scriptName.slice(0, 13)}…` : scriptName;
  const commandName = useMemo(
    () =>
      shortScriptName ? (
        <View style={styles.nameWrap}>
          <Text numberOfLines={1} ellipsizeMode="tail" style={styles.name}>
            {shortScriptName}
          </Text>
        </View>
      ) : null,
    [shortScriptName],
  );
  const arrowStyle = useCallback(
    ({ hovered, pressed, open }: { hovered: boolean; pressed: boolean; open: boolean }) => [
      styles.arrow,
      (hovered || pressed || open) && styles.arrowActive,
    ],
    [],
  );
  return (
    <View style={styles.split}>
      <Tooltip delayDuration={300} enabledOnDesktop enabledOnMobile={false}>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={workspaceCommandIcon(selected?.type)}
            style={styles.primary}
            disabled={disabled || !selected}
            loading={pending}
            accessibilityLabel={actionLabel}
            testID="workspace-run-command"
            onPress={run}
            trailing={hideLabels ? undefined : commandName}
          />
        </TooltipTrigger>
        <TooltipContent side="bottom">
          <Text style={styles.tooltip}>{actionLabel}</Text>
        </TooltipContent>
      </Tooltip>
      <Tooltip delayDuration={300} enabledOnDesktop enabledOnMobile={false}>
        <TooltipTrigger asChild>
          <View collapsable={false} style={styles.arrowSlot}>
            <DropdownMenuTrigger
              accessibilityRole="button"
              accessibilityLabel="Choose app command"
              testID="workspace-scripts-button"
              style={arrowStyle}
              accessibilityState={arrowState}
            >
              {arrowAdornment}
              <ThemedChevronDown size={16} uniProps={extraMutedIconColorMapping} />
            </DropdownMenuTrigger>
          </View>
        </TooltipTrigger>
        <TooltipContent side="bottom" testID="workspace-scripts-button-tooltip">
          <Text style={styles.tooltip}>Choose app command</Text>
        </TooltipContent>
      </Tooltip>
    </View>
  );
}

export function WorkspaceCommandOption({
  name,
  selected,
  onSelect,
}: {
  name: string;
  selected: boolean;
  onSelect(name: string): void;
}) {
  const select = useCallback(() => onSelect(name), [onSelect, name]);
  return (
    <DropdownMenuItem
      selected={selected}
      onSelect={select}
      testID={`workspace-command-choice-${name}`}
    >
      {name}
    </DropdownMenuItem>
  );
}

const styles = StyleSheet.create((theme) => ({
  split: { flexDirection: "row", alignItems: "stretch" },
  // A row, so the arrow inside the tooltip's wrapper keeps the full height of the split button.
  arrowSlot: { flexDirection: "row" },
  primary: {
    borderRadius: 0,
    height: mapLayout(HEADER_CONTROL_HEIGHT, (height) => height - 2),
    minHeight: mapLayout(HEADER_CONTROL_HEIGHT, (height) => height - 2),
    paddingVertical: 0,
  },
  // The value beside a muted action label: stronger (foreground) with a clear gap.
  // No pill chrome — the name is a value, not a status — and nothing renders
  // when there is no selection, so an empty pill can never appear.
  nameWrap: {
    marginLeft: theme.spacing[1],
    flexShrink: 1,
    minWidth: 0,
    maxWidth: 100,
  },
  name: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  tooltip: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm },
  arrow: {
    width: theme.spacing[8],
    alignItems: "center",
    justifyContent: "center",
  },
  arrowActive: { backgroundColor: theme.colors.interactionHighlight },
}));
