import { Text, View, type ViewProps } from "react-native";
import type { ReactElement } from "react";
import { StyleSheet } from "react-native-unistyles";
import { CONTROL_HEIGHTS } from "@/components/ui/control-geometry";
import { WORKSPACE_SECONDARY_HEADER_HEIGHT } from "@/constants/layout";
import type { Theme } from "@/styles/theme";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useSharedPreviewHeader } from "./shared-header-context";

/**
 * The preview toolbar is thin chrome, so every control in it uses the shared `xs`
 * tier. The icon buttons, the Previews selector and the device-size selector all
 * size from this one value; that is what keeps them on a single vertical rail.
 */
export const PREVIEW_TOOLBAR_CONTROL_HEIGHT = CONTROL_HEIGHTS.sm;

/** The row's single cross-axis alignment. Controls center, none top- or bottom-pin. */
export const PREVIEW_TOOLBAR_ALIGNMENT = "center" as const;

/**
 * The container every preview-toolbar control sits in. Symmetric vertical padding
 * and centered alignment put each control's center on the row's center line.
 */
export function createPreviewToolbarRow(theme: Theme) {
  return {
    minHeight: WORKSPACE_SECONDARY_HEADER_HEIGHT,
    flexDirection: "row" as const,
    alignItems: PREVIEW_TOOLBAR_ALIGNMENT,
    // Wrapped lines also need centering within the toolbar's minimum height.
    alignContent: PREVIEW_TOOLBAR_ALIGNMENT,
    gap: theme.spacing[1],
    paddingVertical: theme.spacing[1],
    paddingHorizontal: theme.spacing[2],
  };
}

/**
 * The preview-toolbar container. The Electron preview chrome and the toolbar
 * regressions both render this, so the alignment contract has one definition.
 */
export function PreviewToolbarRow({
  style,
  shareHeader = false,
  ...props
}: ViewProps & { shareHeader?: boolean }) {
  const header = useSharedPreviewHeader(shareHeader);
  return (
    <View {...props} ref={header?.toolbarRef} style={[styles.row, style, header?.toolbarStyle]} />
  );
}

export function PreviewActionHint({ label, children }: { label: string; children: ReactElement }) {
  return (
    <Tooltip delayDuration={0} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="bottom" testID="preview-action-hint">
        <Text style={styles.hint}>{label}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: createPreviewToolbarRow(theme),
  hint: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm },
}));
