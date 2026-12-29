// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { PluginIconProps } from "@getpaseo/plugin";
import type { SidebarRowProps } from "@getpaseo/plugin/client/ui";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type ComponentType,
  type ReactElement,
  type ReactNode,
  isValidElement,
  useLayoutEffect,
} from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SidebarHeaderRow } from "@/components/sidebar/sidebar-header-row";
import { DensityIcon } from "@/components/ui/density-icon";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { SidebarSeparator as AppSidebarSeparator } from "@/components/sidebar/sidebar-separator";
import { parsePluginIcon, pluginIconComponent } from "../icons";
import { useSidebarItemFrame } from "./frame";
import Blocks from "lucide-react-native/icons/blocks";
import { FooterIconButton } from "@/components/sidebar/sidebar-footer-icon-button";

/**
 * An item may render several rows. Any press inside a row, on the row or on its trailing content,
 * makes that row the popover anchor: the capture-phase responder check runs before the pressed
 * child claims the touch (native and web), and returns false so the child still handles it.
 */
export function SidebarRow({ id, icon, label, onPress, active, trailing }: SidebarRowProps) {
  const frame = useSidebarItemFrame("SidebarRow");
  const { anchorTo, offerAnchor, releaseAnchor, presentation } = frame;
  const rowRef = useRef<View | null>(null);
  useEffect(() => {
    const node = rowRef.current;
    offerAnchor(node);
    return () => releaseAnchor(node);
  }, [offerAnchor, releaseAnchor]);
  const anchorHere = useCallback(() => {
    anchorTo(rowRef.current);
    return false;
  }, [anchorTo]);
  // Rows get their icon at render, not registration, so an invalid icon throws to the item's boundary.
  const iconComponent = useMemo(
    () => (icon ? pluginIconComponent(parsePluginIcon("Sidebar row", icon)) : null),
    [icon],
  );
  // Keyboard activation skips the responder system, so the row's own press anchors as well.
  const handlePress = useCallback(() => {
    anchorTo(rowRef.current);
    onPress();
  }, [anchorTo, onPress]);
  const testID = id ? `${frame.testID}-${id}` : frame.testID;
  const rowLabel = label ?? frame.title;
  if (frame.kind === "icon" || presentation === "icon") {
    throw new Error("SidebarRow cannot render inside addSidebarFooterIcon; use SidebarFooterIcon");
  }
  // A control beside the row cannot live inside an icon.
  const hasControl = isValidElement(trailing);
  const { claimRailRow } = frame;
  useLayoutEffect(() => {
    if (presentation === "rail") return claimRailRow?.(hasControl);
    return undefined;
  }, [claimRailRow, hasControl, presentation]);
  let row: ReactElement;
  if (presentation === "rail") {
    row = (
      <RailButton
        icon={iconComponent}
        label={rowLabel}
        active={active}
        trailing={trailing}
        onPress={handlePress}
        testID={testID}
      />
    );
  } else if (presentation === "menu") {
    row = (
      <MenuRow
        icon={iconComponent}
        label={rowLabel}
        trailing={trailing}
        onSelect={handlePress}
        testID={testID}
      />
    );
  } else {
    row = (
      <SidebarHeaderRow
        icon={iconComponent}
        label={rowLabel}
        onPress={handlePress}
        isActive={active}
        trailing={trailing}
        testID={testID}
        variant={ROW_VARIANTS[presentation]}
      />
    );
  }
  return (
    <View ref={rowRef} collapsable={false} onStartShouldSetResponderCapture={anchorHere}>
      {row}
    </View>
  );
}

/** A row as an icon of the bottom row: its name in the tooltip, its trailing content as a badge. */
function RailButton({
  icon,
  label,
  active,
  trailing,
  onPress,
  testID,
}: {
  icon: ComponentType<PluginIconProps> | null;
  label: string;
  active?: boolean;
  trailing: ReactNode;
  onPress: () => void;
  testID: string;
}) {
  const badge = useMemo(
    () =>
      trailing == null ? null : (
        <View pointerEvents="none" style={styles.railBadge}>
          {trailing}
        </View>
      ),
    [trailing],
  );
  return (
    <FooterIconButton
      testID={testID}
      label={label}
      icon={icon ?? Blocks}
      active={active}
      current={active}
      onPress={onPress}
      badge={badge}
    />
  );
}

/** A row of the menu sheet the item sits in, drawn like the sheet's own rows. */
function MenuRow({
  icon,
  label,
  trailing,
  onSelect,
  testID,
}: {
  icon: ComponentType<PluginIconProps> | null;
  label: string;
  trailing: ReactNode;
  onSelect: () => void;
  testID: string;
}) {
  const leading = useMemo(
    () => (icon ? <DensityIcon icon={icon} size="sm" color="foregroundMuted" /> : null),
    [icon],
  );
  const trailingElement = useMemo(
    () => (trailing == null ? null : <View>{trailing}</View>),
    [trailing],
  );
  return (
    <DropdownMenuItem
      leading={leading}
      trailing={trailingElement}
      onSelect={onSelect}
      closeOnSelect={false}
      testID={testID}
    >
      {label}
    </DropdownMenuItem>
  );
}

const ROW_VARIANTS = {
  row: "compact",
  inline: "inline",
} as const;

/** The sidebar's separator line, run edge to edge across the section like the app's own. */
export function SidebarSeparator() {
  const frame = useSidebarItemFrame("SidebarSeparator");
  const { claimRailRow, presentation } = frame;
  useLayoutEffect(() => {
    if (presentation === "rail") return claimRailRow?.(true);
    return undefined;
  }, [claimRailRow, presentation]);
  if (frame.kind === "icon" || frame.presentation === "icon") {
    throw new Error("SidebarSeparator cannot render inside addSidebarFooterIcon");
  }
  if (frame.presentation === "menu") return <DropdownMenuSeparator />;
  return (
    <View style={frame.presentation === "row" ? styles.header : styles.footer}>
      <AppSidebarSeparator />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  railBadge: { position: "absolute", top: -2, right: -4, maxWidth: 32, overflow: "hidden" },
  // Header rows fill the sidebar width; the gap between them is 2px.
  header: {
    marginVertical: theme.spacing[1],
  },
  // The footer pads its rows by `spacing[2]` and spaces them `spacing[1]` apart.
  footer: {
    marginHorizontal: -theme.spacing[2],
    marginVertical: theme.spacing[0.5],
  },
}));
