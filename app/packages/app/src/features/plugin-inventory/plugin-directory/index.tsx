import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  directoryPage,
  directoryVisibleEntries,
  pluginDirectoryEntries,
  searchDirectory,
  type PluginDirectoryEntry,
} from "./model";
import { DirectoryStatus } from "./status";
import { DirectoryDetails } from "./details";

export { pluginDirectoryEntries, type PluginDirectoryEntry } from "./model";
export {
  directoryInstallationUnavailable,
  installedDirectoryIds,
  runDirectoryInstallation,
} from "./installation";
export { useDirectoryInstallation } from "./use-installation";

export interface PluginDirectoryProps {
  onInstall(entry: PluginDirectoryEntry): void;
  canInstall: boolean;
  busy: boolean;
  installUnavailableReason?: string;
  installedIds?: readonly string[];
}

function DirectoryRow({
  entry,
  installed,
  onSelect,
}: {
  entry: PluginDirectoryEntry;
  installed: boolean;
  onSelect(id: string): void;
}) {
  const compact = useIsCompactFormFactor();
  const select = useCallback(() => onSelect(entry.id), [entry.id, onSelect]);
  const space = useMemo(() => <View style={styles.statusSpace} />, []);
  const hint = useMemo(
    () => (
      <View style={styles.context}>
        <Text style={styles.muted}>
          By {entry.author.name} · {entry.license}
        </Text>
        <Text style={styles.muted}>{entry.description}</Text>
        {installed ? <Text style={styles.muted}>Installed</Text> : null}
      </View>
    ),
    [entry, installed],
  );
  return (
    <View style={styles.entry}>
      <SettingsRow
        testID={`directory-entry-${entry.id}`}
        label={entry.name}
        labelAccessory={space}
        stackOnCompact
        hint={hint}
      >
        <View style={!compact ? styles.desktopAction : undefined}>
          <Button
            variant="outline"
            size={compact ? "md" : "sm"}
            accessibilityLabel={`Details for ${entry.name}`}
            onPress={select}
          >
            Details
          </Button>
        </View>
      </SettingsRow>
      <View style={styles.corner}>
        <DirectoryStatus entry={entry} />
      </View>
    </View>
  );
}

/** Bundled metadata only. The Settings owner handles source trust and installation. */
export function PluginDirectory(props: PluginDirectoryProps) {
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  const [query, setQuery] = useState("");
  const [requestedPage, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const visible = directoryVisibleEntries(pluginDirectoryEntries);
  const selected = visible.find((entry) => entry.id === selectedId);
  const matches = searchDirectory(visible, query);
  const result = directoryPage(matches, requestedPage);
  const back = useCallback(() => setSelectedId(null), []);
  const search = useCallback((text: string) => {
    setQuery(text);
    setPage(0);
  }, []);
  const previous = useCallback(() => setPage(result.page - 1), [result.page]);
  const next = useCallback(() => setPage(result.page + 1), [result.page]);
  if (selected) return <DirectoryDetails entry={selected} options={props} onBack={back} />;
  return (
    <SettingsSection title="Community Plugins" testID="plugin-directory">
      <FormTextInput
        initialValue={query}
        onChangeText={search}
        placeholder="Search names, authors or categories"
        accessibilityLabel="Search community plugins"
        autoCapitalize="none"
        autoCorrect={false}
        size={size}
      />
      <Text style={styles.muted}>
        Original community projects. Licence review and Amble compatibility are shown separately.
      </Text>
      <Text accessibilityLiveRegion="polite" style={styles.muted}>
        {matches.length
          ? `${result.start + 1}–${result.start + result.entries.length} of ${matches.length} plugins`
          : "No matching plugins. Try another name, author or category."}
      </Text>
      {result.entries.length ? (
        <SettingsCard>
          {result.entries.map((entry) => (
            <DirectoryRow
              key={entry.id}
              entry={entry}
              installed={props.installedIds?.includes(entry.id) ?? false}
              onSelect={setSelectedId}
            />
          ))}
        </SettingsCard>
      ) : null}
      {result.pageCount > 1 ? (
        <View style={styles.pagination}>
          <Button variant="ghost" size={size} disabled={result.page === 0} onPress={previous}>
            Previous
          </Button>
          <Text style={styles.muted}>
            Page {result.page + 1} of {result.pageCount}
          </Text>
          <Button
            variant="ghost"
            size={size}
            disabled={result.page + 1 === result.pageCount}
            onPress={next}
          >
            Next
          </Button>
        </View>
      ) : null}
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  context: { gap: theme.spacing[2], minWidth: 0 },
  muted: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
    flexShrink: 1,
  },
  entry: { position: "relative" },
  corner: { position: "absolute", top: theme.spacing[1], right: theme.spacing[1] },
  statusSpace: { width: theme.spacing[12], height: theme.spacing[4] },
  desktopAction: { paddingTop: theme.spacing[8] },
  pagination: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    alignItems: "center",
    justifyContent: "space-between",
  },
}));
