import { useCallback, useMemo, useState, type ReactElement } from "react";
import { Image, Text, View, type PressableStateCallbackType } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { useTranslation } from "react-i18next";
import AppWindow from "lucide-react-native/icons/app-window";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { HostApp } from "@getpaseo/protocol/host-apps";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { useHostApps } from "./use-host-apps";

const ThemedAppWindow = withUnistyles(AppWindow);
const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);
const mutedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

function HostAppRow({
  app,
  onPress,
}: {
  app: HostApp;
  onPress: (app: HostApp) => void;
}): ReactElement {
  const handlePress = useCallback(() => onPress(app), [app, onPress]);
  const iconSource = useMemo(() => ({ uri: app.iconDataUrl ?? "" }), [app.iconDataUrl]);
  const rowStyle = useCallback(
    ({ pressed, hovered = false }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.row,
      (Boolean(hovered) || pressed) && styles.rowHovered,
    ],
    [],
  );
  return (
    <Pressable
      onPress={handlePress}
      style={rowStyle}
      accessibilityRole="button"
      accessibilityLabel={app.name}
      testID={`host-app-row-${app.id}`}
    >
      <View style={styles.iconFrame}>
        {app.iconDataUrl ? (
          <Image
            source={iconSource}
            style={styles.icon}
            testID={`host-app-icon-${app.id}`}
            accessibilityIgnoresInvertColors
          />
        ) : (
          <ThemedAppWindow size={ICON_SIZE.sm} uniProps={mutedIconMapping} />
        )}
      </View>
      <View style={styles.rowBody}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {app.name}
        </Text>
        <Text style={styles.rowHint} numberOfLines={1}>
          {app.target}
        </Text>
      </View>
    </Pressable>
  );
}

/**
 * Owner-facing picker for the host's installed applications. The daemon
 * enumerates them and extracts each icon; this sheet only filters and reports
 * the chosen app, so the caller decides what Target and Label become.
 */
export function HostAppPickerSheet({
  serverId,
  onClose,
  onSelect,
}: {
  serverId: string;
  onClose: () => void;
  onSelect: (app: HostApp) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { state, reload } = useHostApps(serverId);
  const [query, setQuery] = useState("");

  const handleRetry = useCallback(() => {
    void reload();
  }, [reload]);

  const header = useMemo<SheetHeader>(
    () => ({
      title: t("settings.host.remoteDesktop.apps.browseTitle"),
      search: {
        onChange: setQuery,
        placeholder: t("settings.host.remoteDesktop.apps.browseSearch"),
        autoFocus: true,
        testID: "host-app-picker-search",
      },
    }),
    [t],
  );

  const normalizedQuery = query.trim().toLowerCase();
  const visibleApps = useMemo(() => {
    const apps = state.status === "loaded" && state.supported ? state.apps : [];
    if (!normalizedQuery) return apps;
    return apps.filter(
      (app) =>
        app.name.toLowerCase().includes(normalizedQuery) ||
        app.target.toLowerCase().includes(normalizedQuery),
    );
  }, [normalizedQuery, state]);

  return (
    <AdaptiveModalSheet
      header={header}
      visible
      onClose={onClose}
      testID="host-app-picker"
      desktopMaxWidth={560}
    >
      <View style={styles.content}>
        {state.status === "loading" ? (
          <View style={styles.stateRow} testID="host-app-picker-loading">
            <ThemedLoadingSpinner size={ICON_SIZE.sm} uniProps={mutedIconMapping} />
            <Text style={styles.stateText}>
              {t("settings.host.remoteDesktop.apps.browseLoading")}
            </Text>
          </View>
        ) : null}
        {state.status === "error" ? (
          <View style={styles.stateRow} testID="host-app-picker-error">
            <Text style={styles.stateText}>
              {t("settings.host.remoteDesktop.apps.browseError")}
            </Text>
            <Button variant="ghost" size="sm" onPress={handleRetry}>
              {t("settings.host.remoteDesktop.apps.browseRetry")}
            </Button>
          </View>
        ) : null}
        {state.status === "loaded" && !state.supported ? (
          <View style={styles.stateRow} testID="host-app-picker-unsupported">
            <Text style={styles.stateText}>
              {state.reason ?? t("settings.host.remoteDesktop.apps.browseUnsupported")}
            </Text>
            <Button variant="ghost" size="sm" onPress={handleRetry}>
              {t("settings.host.remoteDesktop.apps.browseRetry")}
            </Button>
          </View>
        ) : null}
        {state.status === "loaded" && state.supported && visibleApps.length === 0 ? (
          <View style={styles.stateRow} testID="host-app-picker-empty">
            <Text style={styles.stateText}>
              {normalizedQuery
                ? t("settings.host.remoteDesktop.apps.browseNoMatches")
                : t("settings.host.remoteDesktop.apps.browseEmpty")}
            </Text>
          </View>
        ) : null}
        {visibleApps.map((app) => (
          <HostAppRow key={app.id} app={app} onPress={onSelect} />
        ))}
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  content: {
    gap: theme.spacing[0.5],
  },
  stateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[4],
  },
  stateText: {
    flexShrink: 1,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
  },
  rowHovered: {
    backgroundColor: theme.colors.surface2,
  },
  iconFrame: {
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  icon: {
    width: 24,
    height: 24,
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  rowHint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
