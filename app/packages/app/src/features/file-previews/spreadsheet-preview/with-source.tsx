import { useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { RetainedPanel } from "@/components/retained-panel";
import { SpreadsheetFilePane } from "./pane";

// CSV/TSV already have source editing, drafts and conflict recovery. Keep that
// owner mounted and reachable alongside the new read-only presentation.
export function SpreadsheetWithSource({
  children,
  navigationRevision,
  ...props
}: Parameters<typeof SpreadsheetFilePane>[0] & {
  children: ReactNode;
  navigationRevision: number;
}) {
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
      { value: "preview" as const, label: t("panels.file.editor.preview") },
      { value: "source" as const, label: t("panels.file.editor.source") },
    ],
    [t],
  );
  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        <SegmentedControl options={options} value={mode} onValueChange={setMode} size="sm" />
      </View>
      <RetainedPanel active={mode === "preview"}>
        <SpreadsheetFilePane {...props} />
      </RetainedPanel>
      <RetainedPanel active={mode === "source"}>{children}</RetainedPanel>
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  container: { flex: 1, minHeight: 0 },
  toolbar: {
    alignItems: "flex-end",
    padding: theme.spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
}));
