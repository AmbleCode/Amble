import { View } from "react-native";
import type { ComponentProps } from "react";
import { PortalHost } from "@gorhom/portal";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  TitlebarDragRegion,
  titlebarDragSurfaceStyle,
} from "@/components/desktop/titlebar-drag-region";
import { HEADER_INNER_HEIGHT } from "@/constants/layout";
import { WindowChromeRegion, WindowChromeSafeArea } from "@/utils/desktop-window";
import { isDetachedPanelWindow } from "./window-mode";
import { DETACHED_PANELS_RETURN_HOST } from "./detached-panels";

const ThemedWindowChromeSafeArea = withUnistyles(WindowChromeSafeArea);

/** The title bar owns caption clearance; panels below it keep their full width. */
export function DetachedPanelsContentRegion(props: ComponentProps<typeof WindowChromeRegion>) {
  return (
    <WindowChromeRegion {...props} corners={isDetachedPanelWindow() ? "none" : props.corners} />
  );
}

/** Keep native window dragging separate from the scrollable, interactive tab rail. */
export function DetachedPanelsTitlebar() {
  if (!isDetachedPanelWindow()) return null;
  return (
    <ThemedWindowChromeSafeArea
      placement="inline"
      testID="detached-panels-titlebar"
      style={[styles.titlebar, titlebarDragSurfaceStyle as never]}
    >
      <TitlebarDragRegion />
      <View style={styles.returnControl}>
        <PortalHost name={DETACHED_PANELS_RETURN_HOST} />
      </View>
      <View testID="detached-panels-drag-space" style={styles.dragSpace} />
    </ThemedWindowChromeSafeArea>
  );
}

const styles = StyleSheet.create((theme) => ({
  titlebar: {
    position: "relative",
    height: HEADER_INNER_HEIGHT,
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    backgroundColor: theme.colors.surface0,
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
    userSelect: "none",
  },
  returnControl: {
    flexShrink: 1,
    minWidth: 0,
  },
  dragSpace: { flex: 1, minWidth: theme.spacing[12], alignSelf: "stretch" },
}));
