import { useCallback, useMemo, useState } from "react";
import MoreVertical from "lucide-react-native/icons/ellipsis-vertical";
import Pin from "lucide-react-native/icons/pin";
import PinOff from "lucide-react-native/icons/pin-off";
import { Text, View, type StyleProp, type ViewStyle } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { isNative, isWeb } from "@/constants/platform";
import { useIsCompactFormFactor } from "@/constants/layout";
import { ProjectIconView } from "@/components/project-icon-view";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { APP_LIBRARY_COMPACT_ICON_SIZE, APP_LIBRARY_ICON_SIZE } from "./app-library-layout";
import type { Theme } from "@/styles/theme";
import { useCachedAppIcons } from "./app-icon-cache";
import { useTranslation } from "react-i18next";

/** What an app-only viewer may do with a shared app, and what stays with its owner. */
export const SHARED_APP_SCOPE_NOTICE =
  "You can use this app. Its project, files and developer tools stay with the person who shared it.";

const ThemedPin = withUnistyles(Pin);
const ThemedPinOff = withUnistyles(PinOff);
const ThemedMoreVertical = withUnistyles(MoreVertical);

const mutedMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const foregroundMapping = (theme: Theme) => ({ color: theme.colors.foreground });

// Leading slots are elements, so they are built once rather than inline in the prop.
const pinLeadingIcon = <ThemedPin size={14} uniProps={mutedMapping} />;
const unpinLeadingIcon = <ThemedPinOff size={14} uniProps={mutedMapping} />;

/** The first grapheme of the app label, so an emoji or a combining mark is not split. */
export function sharedAppInitial(label: string): string {
  return Array.from(label.trim())[0]?.toUpperCase() || "L";
}

/**
 * The mark on a shared app's icon: the first letter of each of the first two words, so
 * "Signal Bench" and "Field Notes" read apart at a glance. A single word keeps one letter.
 * Graphemes are never split, so a name starting with an emoji or a combining mark still
 * renders as one character.
 */
export function sharedAppInitials(label: string): string {
  const words = label.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  const letters = words
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toUpperCase();
  return letters || "L";
}

export function sharedAppAccessibilityLabel(label: string, pinned: boolean): string {
  return pinned ? `Open ${label}, pinned` : `Open ${label}`;
}

function SharedAppMenuItems({
  label,
  pinned,
  onTogglePin,
  onAbout,
  testID,
  onForget,
  forgetDisabled,
}: {
  label: string;
  pinned: boolean;
  onTogglePin(): void;
  onAbout(): void;
  testID: string;
  onForget?: () => void;
  forgetDisabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <>
      <DropdownMenuItem
        testID={`${testID}-menu-pin`}
        leading={pinned ? unpinLeadingIcon : pinLeadingIcon}
        onSelect={onTogglePin}
      >
        {pinned ? `Unpin ${label}` : `Pin ${label}`}
      </DropdownMenuItem>
      <DropdownMenuItem testID={`${testID}-menu-about`} onSelect={onAbout}>
        About this app
      </DropdownMenuItem>
      {onForget ? (
        <DropdownMenuItem
          testID={`${testID}-menu-forget`}
          disabled={forgetDisabled}
          onSelect={onForget}
        >
          {t("clientPreview.savedApp.forgetAction", { defaultValue: "Forget app on this device" })}
        </DropdownMenuItem>
      ) : null}
    </>
  );
}

export interface SharedAppTileProps {
  icon?: import("@getpaseo/protocol/preview-app-icon").PreviewAppIcon | null;
  connectionId: string;
  label: string;
  pinned: boolean;
  /** This tile's own open is in flight. It shows the spinner; the others just disable. */
  busy: boolean;
  /** Another open owns the viewer right now, so this tile waits. */
  disabled?: boolean;
  /** The phone V1 gate: saved cards stay and the tile dims, but opening does not work. */
  openEnabled: boolean;
  onOpen(): void;
  onTogglePin(): void;
  onAbout(): void;
  onForget?: () => void;
  forgetDisabled?: boolean;
  iconSize?: number;
  /**
   * A fixed cell width. Grid rows pass the tier's tile width so every row's columns land on
   * the same rails and a short last row stays left instead of spreading. Omitted, the tile
   * fills the slot its parent gives it.
   */
  width?: number;
  /**
   * Roving tabindex for a keyboard grid. Exactly one cell carries `tabIndex` 0 so the grid is
   * a single tab stop; the arrow keys move between cells and `onFocused` keeps the roving
   * index on whichever cell the user actually reached.
   */
  tabIndex?: number;
  onFocused?: () => void;
  setNode?: (node: unknown) => void;
  /**
   * Keyboard handling belongs on the cell, not on the grid around it. A `Pressable` renders a
   * real `button` on the web and consumes Enter and Space itself, so those keys never bubble to
   * an ancestor. Arrows do bubble, but handling every key in one place avoids the trap.
   */
  onKeyDown?: (event: KeyboardEvent) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * One saved app: icon, name, pin glyph and the secondary menu. Shared by the viewer's app
 * library and the developer surfaces' "Shared with you" section, so they cannot drift on
 * the icon, the name, the hit area or the menu shape.
 *
 * It renders a local label and the app-only scope, and nothing else: this list does not know
 * whether a host is online, what version an app is at, or who owns it, so it never says.
 */
export function SharedAppTile({
  icon,
  connectionId,
  label,
  pinned,
  busy,
  disabled = false,
  openEnabled,
  onOpen,
  onTogglePin,
  onAbout,
  onForget,
  forgetDisabled,
  iconSize: requestedIconSize,
  width,
  tabIndex,
  onFocused,
  setNode,
  onKeyDown,
  style,
  testID,
}: SharedAppTileProps) {
  const cachedIcons = useCachedAppIcons();
  const displayedIcon = icon === undefined ? cachedIcons[connectionId] : icon;
  // Hover reveals the kebab; the reveal is opacity so it never reflows the tile, and the
  // menu's own open state keeps the trigger in its slot so losing hover cannot strand a sheet.
  // See docs/hover.md, failure modes 2 and 4.
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const isCompact = useIsCompactFormFactor();
  const iconSize =
    requestedIconSize ?? (isCompact ? APP_LIBRARY_COMPACT_ICON_SIZE : APP_LIBRARY_ICON_SIZE);
  const rootID = testID ?? `shared-app-${connectionId}`;
  const showKebab = hovered || focused || isNative || isCompact || menuOpen;
  /** Another open owns the viewer, or this tile's own open is still in flight. */
  const blocked = disabled || !openEnabled || busy;
  const tileStyle = useMemo(
    () => [
      styles.tile,
      width === undefined ? null : { width, flexGrow: 0, flexShrink: 0, flexBasis: width },
      !openEnabled && styles.disabled,
      style,
    ],
    [openEnabled, style, width],
  );
  const handleHoverIn = useCallback(() => setHovered(true), []);
  const handleHoverOut = useCallback(() => setHovered(false), []);
  const handleFocus = useCallback(() => {
    setFocused(true);
    onFocused?.();
  }, [onFocused]);
  const handleBlur = useCallback(() => setFocused(false), []);
  const openMenu = useCallback(() => setMenuOpen(true), []);
  const accessibilityLabel = useMemo(
    () => sharedAppAccessibilityLabel(label, pinned),
    [label, pinned],
  );
  const accessibilityState = useMemo(() => ({ disabled: blocked, busy }), [blocked, busy]);
  const accessibilityActions = useMemo(
    () => [
      { name: "activate", label: `Open ${label}` },
      { name: "togglePin", label: pinned ? `Unpin ${label}` : `Pin ${label}` },
    ],
    [label, pinned],
  );
  const handleAccessibilityAction = useCallback(
    (event: { nativeEvent: { actionName: string } }) => {
      if (event.nativeEvent.actionName === "togglePin") onTogglePin();
      else if (event.nativeEvent.actionName === "activate" && !blocked) onOpen();
    },
    [blocked, onOpen, onTogglePin],
  );
  const handlePress = useCallback(() => {
    if (blocked) return;
    onOpen();
  }, [blocked, onOpen]);
  const handleKebabStyle = useCallback(
    ({ hovered: kebabHovered }: { hovered?: boolean }) => [
      styles.kebab,
      (showKebab || kebabHovered) && styles.kebabVisible,
      kebabHovered && styles.kebabHovered,
    ],
    [showKebab],
  );
  const body = (
    <>
      <View style={[styles.iconSlot, { width: iconSize, height: iconSize }]}>
        {busy ? (
          <View style={styles.spinnerSlot} testID={`${rootID}-spinner`}>
            <LoadingSpinner color={styles.muted.color} />
          </View>
        ) : (
          <ProjectIconView
            iconDataUri={
              displayedIcon ? `data:${displayedIcon.mimeType};base64,${displayedIcon.data}` : null
            }
            initial={sharedAppInitial(label)}
            initials={sharedAppInitials(label)}
            projectViewKey={connectionId}
            size={iconSize}
            textStyle={styles.initial}
          />
        )}
        {pinned ? (
          <View style={styles.pin} testID={`${rootID}-pin`}>
            {busy ? (
              <ThemedPinOff size={12} uniProps={mutedMapping} />
            ) : (
              <ThemedPin size={12} uniProps={mutedMapping} />
            )}
          </View>
        ) : null}
      </View>
      <Text style={styles.name} numberOfLines={2} ellipsizeMode="tail">
        {label}
      </Text>
    </>
  );
  return (
    <View style={tileStyle} testID={rootID}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={accessibilityState}
        accessibilityActions={accessibilityActions}
        onAccessibilityAction={handleAccessibilityAction}
        aria-busy={busy}
        // A browser hover reveals the whole name; the truncated tile shows only two lines.
        // Native has no hover, so the title is not offered there.
        {...(isWeb ? { title: label } : {})}
        // Only the phone V1 gate reaches `disabled`, and it is fixed for the life of the
        // screen. The transient "another open owns the viewer" state is carried by
        // `accessibilityState` and the press guard below: toggling `disabled` on a
        // react-native-web Pressable replaces its press handler without restoring it, so a
        // tile that dimmed for one open would never open again on web.
        disabled={!openEnabled}
        onPress={handlePress}
        onLongPress={openMenu}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onHoverIn={handleHoverIn}
        onHoverOut={handleHoverOut}
        tabIndex={tabIndex as never}
        {...(onKeyDown ? ({ onKeyDown } as Record<string, unknown>) : {})}
        ref={setNode as never}
        style={[styles.main, hovered && styles.hovered, focused && styles.focused]}
        testID={`${rootID}-open`}
      >
        {body}
      </Pressable>
      {/* The default popover presentation. docs/menus.md makes the sheet a per-menu opt-in that
          is adopted only after looking at it on a phone, so this menu stays on the default. */}
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger
          hitSlop={8}
          onFocus={handleFocus}
          onBlur={handleBlur}
          style={handleKebabStyle}
          accessibilityLabel={`App options for ${label}`}
          testID={`${rootID}-menu`}
        >
          {({ hovered: kebabHovered }: { hovered?: boolean }) => (
            <ThemedMoreVertical
              size={14}
              uniProps={kebabHovered ? foregroundMapping : mutedMapping}
            />
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" width={240} sheetTitle={label}>
          <SharedAppMenuItems
            label={label}
            pinned={pinned}
            onTogglePin={onTogglePin}
            onAbout={onAbout}
            onForget={onForget}
            forgetDisabled={forgetDisabled}
            testID={rootID}
          />
        </DropdownMenuContent>
      </DropdownMenu>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  tile: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    position: "relative",
    alignItems: "center",
    gap: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
  },
  hovered: { backgroundColor: theme.colors.interactionHighlight },
  focused: { borderColor: theme.colors.accent },
  disabled: { opacity: theme.opacity[50] },
  main: {
    flexGrow: 0,
    flexShrink: 0,
    minWidth: 0,
    width: "100%",
    alignItems: "center",
    gap: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[1],
    borderWidth: 1,
    borderColor: "transparent",
  },
  iconSlot: {
    alignItems: "center",
    justifyContent: "center",
  },
  spinnerSlot: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  initial: { fontSize: theme.fontSize.base * 2, fontWeight: theme.fontWeight.normal },
  pin: {
    position: "absolute",
    bottom: 0,
    left: 0,
    padding: 2,
    borderRadius: theme.borderRadius.base,
    backgroundColor: theme.colors.surface1,
  },
  name: {
    width: "100%",
    minHeight: theme.fontSize.base * 1.4 * 2,
    textAlign: "center",
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.4,
    fontWeight: theme.fontWeight.normal,
    color: theme.colors.foreground,
  },
  muted: { color: theme.colors.foregroundMuted },
  kebab: {
    position: "absolute",
    top: 0,
    right: 0,
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.base,
    // Hidden rather than unmounted, so revealing it never reflows the tile under the pointer.
    opacity: 0,
  },
  kebabVisible: { opacity: 1 },
  kebabHovered: { backgroundColor: theme.colors.surface2 },
}));
