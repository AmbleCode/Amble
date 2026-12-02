import { useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { RetainedPanel } from "@/components/retained-panel";
import { FilePanelBarSlotProvider } from "@/file-pane/bar-slot";
import { FileReaderPane } from "./pane";

/**
 * RTF source retains its existing editor, drafts and conflict recovery. One Preview / Source
 * switch is shared by the reader toolbar (Preview) and the editor's own bar (Source) through
 * the file bar slot; both panels stay mounted, so drafts, autosave, conflict state, line
 * targets and close guards are untouched by switching.
 */
export function FileReaderWithSource({
  source,
  navigationRevision,
  ...props
}: Parameters<typeof FileReaderPane>[0] & { source: ReactNode; navigationRevision: number }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<"preview" | "source">(
    props.location.lineStart ? "source" : "preview",
  );
  const [navigation, setNavigation] = useState(navigationRevision);
  if (navigation !== navigationRevision) {
    setNavigation(navigationRevision);
    if (props.location.lineStart) setMode("source");
  }
  const options = useMemo(
    () => [
      {
        value: "preview" as const,
        label: t("panels.file.editor.preview"),
        testID: "file-reader-mode-preview",
      },
      {
        value: "source" as const,
        label: t("panels.file.editor.source"),
        testID: "file-reader-mode-source",
      },
    ],
    [t],
  );
  const modeControl = useMemo(
    () => (
      <SegmentedControl
        options={options}
        value={mode}
        onValueChange={setMode}
        size="sm"
        testID="file-reader-mode"
      />
    ),
    [options, mode],
  );
  const [sourceBars, setSourceBars] = useState(0);
  return (
    <View style={styles.container}>
      {mode === "source" && sourceBars === 0 ? (
        <View style={styles.fallback}>{modeControl}</View>
      ) : null}
      <RetainedPanel active={mode === "preview"}>
        <FileReaderPane {...props} modeControl={modeControl} />
      </RetainedPanel>
      <RetainedPanel active={mode === "source"}>
        <FilePanelBarSlotProvider node={modeControl} onBarCountChange={setSourceBars}>
          {source}
        </FilePanelBarSlotProvider>
      </RetainedPanel>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { flex: 1, minHeight: 0 },
  // Shown only while the source editor has no bar yet (loading, failed): the way back stays reachable.
  fallback: {
    alignItems: "flex-end",
    padding: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
}));
