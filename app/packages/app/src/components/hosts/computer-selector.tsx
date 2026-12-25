import { useCallback, useRef, useState, type ReactElement } from "react";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import Monitor from "lucide-react-native/icons/monitor";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { CONTROL_HEIGHTS, type ControlSize } from "@/components/ui/control-geometry";
import {
  ALL_HOSTS_OPTION_ID,
  getHostPickerLabel,
  HostPicker,
} from "@/components/hosts/host-picker";
import type { Theme } from "@/styles/theme";

const ThemedMonitor = withUnistyles(Monitor);
const ThemedChevronDown = withUnistyles(ChevronDown);
const mutedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export interface ComputerOption {
  serverId: string;
  label: string;
}

export interface ComputerSelectorProps {
  hosts: readonly ComputerOption[];
  /** Selected computer id; `ALL_HOSTS_OPTION_ID` means every computer. */
  value: string;
  onSelect?: (id: string) => void;
  /** Label for the every-computer option, and the prefix of the trigger's accessibility label. */
  allComputersLabel: string;
  /** Match adjacent fields; the Library's compact header remains the default. */
  size?: ControlSize;
  searchable?: boolean;
  desktopMinWidth?: number;
  triggerTestID?: string;
  hostOptionTestID?: (serverId: string) => string;
}

/**
 * The computer filter pill, extracted from the Library header so the Library and Activity use one
 * selector instead of two that drift. It is the shared anchored `HostPicker` with `includeAllHost`;
 * only the trigger, the every-computer label and the option test ids are the caller's.
 *
 * The selected id is exact host identity, never the display name, so two computers with the same
 * name stay distinct.
 */
export function ComputerSelector({
  hosts,
  value,
  onSelect,
  allComputersLabel,
  size = "sm",
  searchable = false,
  desktopMinWidth,
  triggerTestID,
  hostOptionTestID,
}: ComputerSelectorProps): ReactElement {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<View>(null);
  const handleOpen = useCallback(() => setOpen(true), []);
  const handleSelect = useCallback(
    (id: string) => {
      onSelect?.(id);
    },
    [onSelect],
  );
  const label = getHostPickerLabel([...hosts], value, {
    includeAllHost: true,
    allHostLabel: allComputersLabel,
  });
  // The caller chooses the same control size as the adjacent fields.
  const triggerStyle = useCallback(
    ({ pressed, hovered = false }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.trigger,
      size === "md" ? styles.triggerMd : styles.triggerSm,
      (Boolean(hovered) || pressed) && styles.triggerHighlighted,
    ],
    [size],
  );

  return (
    <HostPicker
      hosts={[...hosts]}
      value={value}
      onSelect={handleSelect}
      open={open}
      onOpenChange={setOpen}
      anchorRef={anchorRef}
      includeAllHost
      allHostLabel={allComputersLabel}
      searchable={searchable}
      title={allComputersLabel}
      desktopPlacement="bottom-start"
      desktopMinWidth={desktopMinWidth}
      hostOptionTestID={hostOptionTestID}
    >
      <View ref={anchorRef} collapsable={false}>
        <Pressable
          onPress={handleOpen}
          style={triggerStyle}
          testID={triggerTestID}
          accessibilityRole="button"
          accessibilityLabel={`${allComputersLabel}: ${label}`}
        >
          <ThemedMonitor size={14} uniProps={mutedIconMapping} />
          <Text style={styles.triggerText} numberOfLines={1}>
            {label}
          </Text>
          <ThemedChevronDown size={14} uniProps={mutedIconMapping} />
        </Pressable>
      </View>
    </HostPicker>
  );
}

export { ALL_HOSTS_OPTION_ID };

const styles = StyleSheet.create((theme) => ({
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[1.5],
    paddingVertical: theme.spacing[1.5],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  triggerSm: { minHeight: CONTROL_HEIGHTS.sm },
  triggerMd: { minHeight: CONTROL_HEIGHTS.md },
  triggerHighlighted: { backgroundColor: theme.colors.surface2 },
  triggerText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
}));
