import { useCallback, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { NativeRuntimeConsole } from "@getpaseo/protocol/native-preview-control";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { WorkspaceFileLocation } from "@/workspace/file-open";
import {
  filterNativeRuntimeRecords,
  NATIVE_RUNTIME_MESSAGES,
  type NativeRuntimeRecord,
} from "./native-runtime-console-model";

const LEVELS = ["all", "debug", "info", "warning", "error"].map((value) => ({
  id: value,
  value,
  label: value === "all" ? "All levels" : value,
}));
const SOURCES = ["all", "app-stdout", "app-stderr", "android-logcat", "flutter"].map((value) => ({
  id: value,
  value,
  label: value === "all" ? "All sources" : value,
}));
export function NativeRuntimeConsoleView({
  snapshot,
  onOpenSource,
  embedded = false,
}: {
  snapshot?: NativeRuntimeConsole;
  onOpenSource?(location: WorkspaceFileLocation): void;
  /** Shown inside a side panel: always open, with no toggle of its own. */
  embedded?: boolean;
}) {
  const compact = useIsCompactFormFactor();
  const { t } = useTranslation();
  const [open, setExpanded] = useState(false);
  const expanded = embedded || open;
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState("all"),
    [source, setSource] = useState("all");
  const toggle = useCallback(() => setExpanded((current) => !current), []);
  const expansion = useMemo(() => ({ expanded }), [expanded]);
  const levelsDisplay = useMemo(
    () => ({ label: LEVELS.find((entry) => entry.value === level)!.label }),
    [level],
  );
  const sourcesDisplay = useMemo(
    () => ({ label: SOURCES.find((entry) => entry.value === source)!.label }),
    [source],
  );
  const records = useMemo(
    () => filterNativeRuntimeRecords(snapshot?.records ?? [], query, level, source),
    [snapshot, query, level, source],
  );
  if (!snapshot)
    return embedded ? (
      <Text style={styles.note}>{t("The app console is not available yet.")}</Text>
    ) : null;
  return (
    <View style={[styles.container, embedded && styles.fill]} testID="native-runtime-console">
      {embedded ? null : (
        <Button
          variant="ghost"
          size={compact ? "md" : "sm"}
          accessibilityLabel={t("App console")}
          accessibilityState={expansion}
          onPress={toggle}
        >
          {t("App console")}
        </Button>
      )}
      {expanded ? (
        <View style={[styles.content, embedded && styles.fill]}>
          <Text style={styles.note}>
            Safe summaries only. App text may contain secrets and stays private.
          </Text>
          <Text style={styles.note} accessibilityLiveRegion="polite">
            {consoleStatus(snapshot)}
          </Text>
          <FormTextInput
            accessibilityLabel="Search app console"
            placeholder="Search summaries or source"
            initialValue={query}
            onChangeText={setQuery}
            style={styles.search}
          />
          <SelectField
            label="Console level"
            field={false}
            size={compact ? "md" : "sm"}
            value={level}
            selectedDisplay={levelsDisplay}
            options={LEVELS}
            onChange={setLevel}
            placeholder="Choose level"
            emptyText="No levels"
          />
          <SelectField
            label="Console source"
            field={false}
            size={compact ? "md" : "sm"}
            value={source}
            selectedDisplay={sourcesDisplay}
            options={SOURCES}
            onChange={setSource}
            placeholder="Choose source"
            emptyText="No sources"
          />
          <ScrollView style={embedded ? styles.fill : styles.records} nestedScrollEnabled>
            {records.map((entry) => (
              <RuntimeRow key={entry.sequence} entry={entry} onOpenSource={onOpenSource} />
            ))}
          </ScrollView>
          {!records.length ? <Text style={styles.note}>No matching app observations.</Text> : null}
          {snapshot.truncated || snapshot.code === "NATIVE_CONSOLE_LIMIT_REACHED" ? (
            <Text style={styles.note}>
              Some app observations were omitted to keep the console bounded.
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
function consoleStatus(snapshot: NativeRuntimeConsole) {
  if (snapshot.state === "unavailable") return "App console unavailable for this app process.";
  if (snapshot.state === "ended") return "This app console has ended.";
  if (snapshot.state === "starting") return "Waiting for the app console.";
  return "Observing the selected app process.";
}
function RuntimeRow({
  entry,
  onOpenSource,
}: {
  entry: NativeRuntimeRecord;
  onOpenSource?(location: WorkspaceFileLocation): void;
}) {
  const compact = useIsCompactFormFactor();
  const { location } = entry;
  const open = useCallback(() => {
    if (location)
      onOpenSource?.({
        path: location.path,
        lineStart: location.line,
        columnStart: location.column,
      });
  }, [location, onOpenSource]);
  return (
    <View style={styles.row}>
      <Text
        style={styles.message}
      >{`${entry.level} · ${NATIVE_RUNTIME_MESSAGES[entry.code]}${entry.occurrences > 1 ? ` (${entry.occurrences})` : ""}`}</Text>
      <Text style={styles.note}>{entry.source}</Text>
      {entry.location && onOpenSource ? (
        <Button
          variant="outline"
          size={compact ? "md" : "sm"}
          accessibilityLabel={`Open app source ${entry.location.path}`}
          onPress={open}
        >{`${entry.location.path}${entry.location.line ? `:${entry.location.line}` : ""}`}</Button>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[2], flexShrink: 1 },
  content: { gap: theme.spacing[2], flexShrink: 1 },
  fill: { flex: 1 },
  records: { maxHeight: theme.spacing[8] * 7, flexShrink: 1 },
  row: {
    gap: theme.spacing[1],
    paddingVertical: theme.spacing[2],
    borderTopWidth: 1,
    borderColor: theme.colors.border,
  },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
  message: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, flexShrink: 1 },
  search: {
    color: theme.colors.foreground,
    backgroundColor: theme.colors.surface1,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing[2],
    fontSize: theme.fontSize.sm,
  },
}));
