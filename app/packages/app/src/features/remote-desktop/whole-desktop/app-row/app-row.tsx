import { useCallback, useMemo } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import { PressHighlight } from "@/components/ui/press-highlight";
import { StreamAppIcon } from "@/features/remote-desktop/remote-app/catalog";
import { remoteDesktopViewerResources } from "@/i18n/resources/remote-desktop-viewer";

export interface DesktopAppRowProps {
  apps: readonly StreamSource[];
  pendingId: string | null;
  failedId: string | null;
  onSwitch(source: StreamSource): void;
}

function useViewerText() {
  const { t } = useTranslation();
  return useCallback(
    (key: "appRow.open" | "appRow.unavailable" | "appRow.name", name?: string) => {
      const fallback = remoteDesktopViewerResources.en.appRow;
      const base = key.slice("appRow.".length) as keyof typeof fallback;
      return String(
        t(`remoteDesktopViewer.${key}`, { defaultValue: fallback[base], name: name ?? "" }),
      ).replaceAll("{{name}}", name ?? "");
    },
    [t],
  );
}

function AppRowItem({
  source,
  pending,
  failed,
  onSwitch,
}: {
  source: StreamSource;
  pending: boolean;
  failed: boolean;
  onSwitch(source: StreamSource): void;
}) {
  const text = useViewerText();
  const startable = source.launchAvailable === true;
  const onPress = useCallback(() => onSwitch(source), [onSwitch, source]);
  const state = useMemo(() => ({ disabled: !startable, busy: pending }), [startable, pending]);
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={text(startable ? "appRow.open" : "appRow.unavailable", source.title)}
      accessibilityState={state}
      disabled={!startable || pending}
      onPress={onPress}
      style={[styles.item, !startable && styles.itemDisabled, failed && styles.itemFailed]}
      testID={`desktop-app-row-${source.sourceId}`}
    >
      <StreamAppIcon source={source} />
    </PressHighlight>
  );
}

/**
 * Quick Access apps along the top of the live viewer, in their saved order. A tap asks the computer
 * to start or bring forward that saved app through the same launch the chooser uses; nothing here
 * adds input, a list of running windows or any new host request.
 */
export function DesktopAppRow({ apps, pendingId, failedId, onSwitch }: DesktopAppRowProps) {
  const text = useViewerText();
  if (apps.length === 0) return null;
  return (
    <View
      style={styles.root}
      accessibilityRole="toolbar"
      accessibilityLabel={text("appRow.name")}
      testID="desktop-app-row"
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.list}
      >
        {apps.map((source) => (
          <AppRowItem
            key={source.sourceId}
            source={source}
            pending={pendingId === source.sourceId}
            failed={failedId === source.sourceId}
            onSwitch={onSwitch}
          />
        ))}
      </ScrollView>
      {failedId ? (
        <Text style={styles.note} accessibilityLiveRegion="polite" testID="desktop-app-row-error">
          {text("appRow.unavailable", apps.find((app) => app.sourceId === failedId)?.title ?? "")}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { backgroundColor: theme.colors.surface0 },
  list: {
    flexDirection: "row",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
  },
  item: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  itemDisabled: { opacity: 0.45 },
  itemFailed: { borderWidth: 1, borderColor: theme.colors.destructive },
  note: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    paddingHorizontal: theme.spacing[3],
    paddingBottom: theme.spacing[1],
  },
}));
