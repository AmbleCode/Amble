import { useCallback, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { ScreenTitle } from "@/components/headers/screen-title";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { CONTROL_HEIGHTS } from "@/components/ui/control-geometry";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  type MenuPageDefinition,
} from "@/components/ui/dropdown-menu";

/** Shared chrome for a whole desktop or one shared application. */
export function RemotePreviewToolbar({
  title,
  status,
  live,
  onFullscreen,
  fullscreenActive = false,
  onDisconnect,
  extraActions,
  options,
  optionPages,
  details,
  statusDetail,
  statusDetailTestID,
}: {
  title: string;
  status: string;
  live: boolean;
  onFullscreen(): void;
  fullscreenActive?: boolean;
  onDisconnect(): void;
  extraActions?: ReactNode;
  options?: ReactNode;
  optionPages?: readonly MenuPageDefinition[];
  details?: string;
  /** Quiet, always-visible note beside the status (for example "Software encoding"). */
  statusDetail?: string;
  statusDetailTestID?: string;
}) {
  const [narrowPane, setNarrowPane] = useState(false);
  const onToolbarLayout = useCallback(
    (event: { nativeEvent: { layout: { width: number } } }) =>
      setNarrowPane(event.nativeEvent.layout.width < 560),
    [],
  );
  return (
    <View style={previewStyles.toolbar} onLayout={onToolbarLayout}>
      <View style={previewStyles.identity}>
        <ScreenTitle numberOfLines={2}>{title}</ScreenTitle>
        <View style={previewStyles.status} accessibilityLiveRegion="polite">
          <StatusBadge label={status} variant={live ? "success" : "muted"} />
          {statusDetail ? (
            <Text style={previewStyles.statusDetail} testID={statusDetailTestID}>
              {statusDetail}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={[previewStyles.actions, narrowPane && previewStyles.actionsNarrow]}>
        {extraActions}
        <Button size="sm" variant="ghost" onPress={onFullscreen}>
          {fullscreenActive ? "Exit full screen" : "Full screen"}
        </Button>
        <DropdownMenu compactMode="sheet">
          <DropdownMenuTrigger
            accessibilityRole="button"
            accessibilityLabel="Preview options"
            style={menuTriggerStyle}
          >
            <Text style={previewStyles.menuText}>Options</Text>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" pages={optionPages}>
            {options}
            {options && details ? <DropdownMenuSeparator /> : null}
            {details ? <DropdownMenuLabel>{details}</DropdownMenuLabel> : null}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button size="sm" variant="outline" onPress={onDisconnect}>
          Disconnect
        </Button>
      </View>
    </View>
  );
}

export function RemotePreviewNotice({
  title,
  message,
  detail,
  onRetry,
  retryLabel = "Reconnect",
  testID,
}: {
  title: string;
  message: string;
  detail?: string;
  onRetry?(): void;
  retryLabel?: string;
  testID?: string;
}) {
  return (
    <View style={previewStyles.notice} testID={testID}>
      <Text style={previewStyles.noticeTitle}>{title}</Text>
      <Text style={previewStyles.noticeText} accessibilityLiveRegion="polite">
        {message}
      </Text>
      {detail ? <Text style={previewStyles.noticeDetail}>{detail}</Text> : null}
      {onRetry && (
        <Button size="sm" variant="default" onPress={onRetry}>
          {retryLabel}
        </Button>
      )}
    </View>
  );
}

export const previewStyles = StyleSheet.create((theme) => ({
  menuTrigger: {
    minHeight: CONTROL_HEIGHTS.sm,
    justifyContent: "center",
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
  },
  menuActive: { backgroundColor: theme.colors.interactionHighlight },
  menuText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.normal,
  },
  toolbar: {
    width: "100%",
    minWidth: 0,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    backgroundColor: theme.colors.surface0,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  identity: { flexGrow: 1, flexShrink: 1, flexBasis: 220, minWidth: 0, gap: theme.spacing[1] },
  status: {
    alignSelf: "flex-start",
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  statusDetail: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[1],
    flexShrink: 1,
    minWidth: 0,
    maxWidth: "100%",
  },
  actionsNarrow: { width: "100%", flexBasis: "100%" },
  stage: { flex: 1, minHeight: 200, position: "relative", backgroundColor: "#000" },
  notice: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: "center",
    justifyContent: "center",
    padding: theme.spacing[6],
    gap: theme.spacing[3],
    backgroundColor: theme.colors.surface0,
  },
  noticeTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
    textAlign: "center",
  },
  noticeText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    textAlign: "center",
  },
  noticeDetail: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    textAlign: "center",
    opacity: 0.7,
  },
}));

function menuTriggerStyle({
  hovered,
  pressed,
  open,
}: {
  hovered: boolean;
  pressed: boolean;
  open: boolean;
}) {
  return [previewStyles.menuTrigger, (hovered || pressed || open) && previewStyles.menuActive];
}
