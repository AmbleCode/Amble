import { useCallback, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { SessionOutboundMessage, PaseoScriptEntryRaw } from "@getpaseo/protocol/messages";
import { Button } from "@/components/ui/button";
import { EditingTextInput } from "@/components/ui/text-input";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { settingsStyles } from "@/styles/settings";

export type ScriptDiscovery = Extract<
  Extract<SessionOutboundMessage, { type: "read_project_config_response" }>["payload"],
  { ok: true }
>["scriptDiscovery"];

export function ScriptCatalog({
  discovery,
  selectedNames,
  onSelect,
  testID = "script-catalog",
}: {
  discovery: ScriptDiscovery;
  selectedNames: readonly string[];
  onSelect: (name: string, entry: PaseoScriptEntryRaw) => void;
  testID?: string;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  // Absence means an older host; manual Add remains available through its owner.
  if (!discovery || Object.keys(discovery.scripts).length === 0) return null;
  const selected = new Set([
    ...discovery.suggestedNames,
    ...selectedNames.map((name) => name.trim()),
  ]);
  const entries = Object.entries(discovery.scripts)
    .filter(
      ([name]) => !selected.has(name) && name.toLowerCase().includes(search.trim().toLowerCase()),
    )
    .sort(([a], [b]) => a.localeCompare(b));

  return (
    <SettingsSection
      title={t("settings.project.scripts.discovery.title")}
      info={t("settings.project.scripts.discovery.info")}
      testID={testID}
      flush
    >
      <EditingTextInput
        initialValue={search}
        onChangeText={setSearch}
        accessibilityLabel={t("settings.project.scripts.discovery.search")}
        placeholder={t("settings.project.scripts.discovery.search")}
        style={styles.search}
        testID={`${testID}-search`}
      />
      <View style={settingsStyles.card}>
        <ScrollView
          style={styles.list}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
          testID={`${testID}-list`}
        >
          {entries.length === 0 ? (
            <Text style={styles.empty}>{t("settings.project.scripts.discovery.empty")}</Text>
          ) : (
            entries.map(([name, entry], index) => (
              <CatalogRow
                key={name}
                name={name}
                entry={entry}
                first={index === 0}
                onSelect={onSelect}
                testID={`${testID}-add-${name}`}
              />
            ))
          )}
        </ScrollView>
      </View>
    </SettingsSection>
  );
}

function commandSummary(command: unknown): string {
  if (typeof command === "string") return command;
  if (Array.isArray(command))
    return command.filter((line): line is string => typeof line === "string").join(" · ");
  return "";
}

function CatalogRow({
  name,
  entry,
  first,
  onSelect,
  testID,
}: {
  name: string;
  entry: PaseoScriptEntryRaw;
  first: boolean;
  onSelect: (name: string, entry: PaseoScriptEntryRaw) => void;
  testID: string;
}) {
  const { t } = useTranslation();
  const select = useCallback(() => onSelect(name, entry), [name, entry, onSelect]);
  return (
    <View style={[settingsStyles.row, !first && settingsStyles.rowBorder]}>
      <View style={styles.details}>
        <Text style={settingsStyles.rowTitle}>{name}</Text>
        <Text style={settingsStyles.rowHint} numberOfLines={2}>
          {commandSummary(entry.command)}
        </Text>
      </View>
      <Button
        variant="outline"
        size="sm"
        onPress={select}
        testID={testID}
        accessibilityLabel={t("settings.project.scripts.discovery.addNamed", { name })}
      >
        {t("settings.project.scripts.discovery.add")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  list: { maxHeight: 320, flexGrow: 0 },
  details: { flex: 1, minWidth: 0, marginRight: theme.spacing[3] },
  search: {
    color: theme.colors.foreground,
    backgroundColor: theme.colors.surface1,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing[3],
    fontSize: theme.fontSize.base,
  },
  empty: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    padding: theme.spacing[4],
  },
}));
