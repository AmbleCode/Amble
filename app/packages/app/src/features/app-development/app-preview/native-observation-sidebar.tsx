import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import X from "lucide-react-native/icons/x";
import { StyleSheet } from "react-native-unistyles";
import type { NativePreviewState } from "@getpaseo/protocol/native-preview-control";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { WorkspaceFileLocation } from "@/workspace/file-open";
import { NativeBuildDiagnosticsView } from "./native-build-diagnostics";
import { NativeBuildTimelineView } from "./native-build-timeline";
import { NativeRuntimeConsoleView } from "./native-runtime-console";

export type NativeObservationKind = "issues" | "timeline" | "console";

const TITLES: Record<NativeObservationKind, { title: string; close: string }> = {
  issues: { title: "Build issues", close: "Close build issues" },
  timeline: { title: "Build timeline", close: "Close build timeline" },
  console: { title: "App console", close: "Close app console" },
};

/** Build issues, the build timeline and the app console, read and managed beside the preview. */
export function NativeObservationSidebar({
  kind,
  state,
  onClose,
  onOpenSource,
}: {
  kind: NativeObservationKind;
  state: NativePreviewState | null;
  onClose(): void;
  onOpenSource?(location: WorkspaceFileLocation): void;
}) {
  const compact = useIsCompactFormFactor();
  const { t } = useTranslation();
  return (
    <View
      style={compact ? styles.overlay : styles.side}
      accessibilityLabel={t(TITLES[kind].title)}
      testID="native-observation-sidebar"
    >
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          {t(TITLES[kind].title)}
        </Text>
        <Button
          variant="ghost"
          size="sm"
          leftIcon={X}
          accessibilityLabel={t(TITLES[kind].close)}
          onPress={onClose}
        />
      </View>
      <View style={styles.body}>
        {kind === "issues" ? (
          <NativeBuildDiagnosticsView
            snapshot={state?.buildDiagnostics}
            onOpenSource={onOpenSource}
            embedded
          />
        ) : null}
        {kind === "timeline" ? (
          <NativeBuildTimelineView snapshot={state?.buildTimeline} embedded />
        ) : null}
        {kind === "console" ? (
          <NativeRuntimeConsoleView
            snapshot={state?.runtimeConsole}
            onOpenSource={onOpenSource}
            embedded
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  side: {
    width: 360,
    maxWidth: "45%",
    minHeight: 0,
    borderLeftWidth: 1,
    borderLeftColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
  },
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 5,
    backgroundColor: theme.colors.surface0,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  body: { flex: 1, minHeight: 0, padding: theme.spacing[3] },
}));
