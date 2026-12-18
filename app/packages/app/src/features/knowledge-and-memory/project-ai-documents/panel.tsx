import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { useFetchQuery } from "@/data/query";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { ScrollView } from "@/components/ui/scroll-view";
import { SettingsGroup } from "@/components/settings/headings/settings-group";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { RetainedPanelActivity, useRetainedPanelActive } from "@/components/retained-panel";
import { useAppActivelyVisible } from "@/hooks/use-app-visible";
import { useIsCompactFormFactor } from "@/constants/layout";
import { settingsStyles } from "@/styles/settings";
import { discoverAiDocuments, type DocumentClient } from "./discovery";
import { DocumentEditorSheet } from "./editor-sheet";

interface DocumentsProps {
  serverId: string;
  projectId: string;
  cwd: string;
  projectName: string;
  client: DocumentClient;
  online: boolean;
}

export function ProjectAiDocuments(props: DocumentsProps) {
  return (
    <ScopedDocuments
      key={JSON.stringify([props.serverId, props.projectId, props.cwd])}
      {...props}
    />
  );
}

function ScopedDocuments({
  serverId,
  projectId,
  cwd,
  projectName,
  client,
  online,
}: DocumentsProps) {
  const { t } = useTranslation();
  const copy = useCallback(
    (key: string, defaultValue: string) => t(`projectAiDocuments.${key}`, { defaultValue }),
    [t],
  );
  const panelActive = useRetainedPanelActive();
  const appVisible = useAppActivelyVisible();
  const active = panelActive && appVisible && online;
  const current = useRef({ client, active });
  current.current = { client, active };
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const inventory = useFetchQuery({
    queryKey: ["project-ai-documents", serverId, projectId, cwd],
    queryFn: ({ signal }) =>
      discoverAiDocuments(
        client,
        cwd,
        () =>
          !signal.aborted &&
          mounted.current &&
          current.current.active &&
          current.current.client === client,
      ),
    enabled: active,
    retry: false,
    staleTimeMs: 0,
    dataShape: "value",
  });
  const { refetch } = inventory;
  const refresh = useCallback(() => {
    void refetch();
  }, [refetch]);
  const closeEditor = useCallback(() => setSelected(null), []);
  const paths = useMemo(
    () =>
      inventory.data?.paths.filter((path) =>
        path.toLowerCase().includes(search.trim().toLowerCase()),
      ) ?? [],
    [inventory.data, search],
  );
  const unavailable = inventory.isError || inventory.data?.unavailable;
  let emptyLabel = copy("empty", "No AI instruction documents found in this project.");
  if (unavailable)
    emptyLabel = copy("notChecked", "No documents available from the locations checked.");
  if (search.trim()) emptyLabel = copy("noMatches", "No matching AI documents.");
  const rows = useMemo(
    () => paths.map((path) => ({ path, open: () => setSelected(path) })),
    [paths],
  );
  const refreshAction = useMemo(
    () => (
      <Button
        variant="ghost"
        size="sm"
        onPress={refresh}
        disabled={!active || inventory.isFetching}
      >
        {copy("refresh", "Refresh")}
      </Button>
    ),
    [refresh, active, inventory.isFetching, copy],
  );
  return (
    <SettingsGroup
      title={copy("title", "AI documents")}
      info={copy(
        "info",
        "Project instructions, rules, skills and commands. Files found here may not be loaded by your agent.",
      )}
      trailing={refreshAction}
      testID="project-ai-documents"
    >
      <SettingsSection title={copy("title", "AI documents")} heading={false} flush>
        <FormTextInput
          initialValue={search}
          onChangeText={setSearch}
          size={size}
          accessibilityLabel={copy("search", "Find an AI document")}
          placeholder={copy("search", "Find an AI document")}
          testID="ai-documents-search"
        />
        {inventory.isFetching ? (
          <Text style={styles.hint} accessibilityLiveRegion="polite">
            {copy("loading", "Finding AI documents…")}
          </Text>
        ) : null}
        {unavailable ? (
          <Text style={styles.hint} accessibilityRole="alert">
            {copy(
              "unavailable",
              "Some locations could not be checked. Reconnect to this computer and refresh. (AI_DOCUMENT_DISCOVERY_UNAVAILABLE)",
            )}
          </Text>
        ) : null}
        {inventory.data?.limited ? (
          <Text style={styles.hint}>
            {copy(
              "limited",
              "The search reached a limit or skipped files. Use Files to browse further.",
            )}
          </Text>
        ) : null}
        <View style={settingsStyles.card}>
          <ScrollView
            style={styles.list}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            testID="ai-documents-list"
          >
            {rows.map(({ path, open }, index) => (
              <View key={path} style={[settingsStyles.row, index > 0 && settingsStyles.rowBorder]}>
                <View style={styles.details}>
                  <Text style={settingsStyles.rowTitle}>{path.split("/").at(-1)}</Text>
                  <Text style={styles.path} selectable>
                    {path}
                  </Text>
                </View>
                <Button
                  variant="outline"
                  size={size}
                  onPress={open}
                  disabled={!active}
                  accessibilityLabel={t("projectAiDocuments.editNamed", {
                    defaultValue: "Edit {{path}}",
                    path,
                  })}
                >
                  {copy("edit", "Edit")}
                </Button>
              </View>
            ))}
            {paths.length === 0 && !inventory.isFetching ? (
              <Text style={styles.empty}>{emptyLabel}</Text>
            ) : null}
          </ScrollView>
        </View>
        <Text style={styles.hint}>
          {copy(
            "scope",
            "Searches this project, including nested instruction files and common agent folders. Nested search uses the same exclusions as Files.",
          )}
        </Text>
      </SettingsSection>
      {selected && panelActive && online ? (
        <RetainedPanelActivity active={active}>
          <DocumentEditorSheet
            serverId={serverId}
            projectId={projectId}
            cwd={cwd}
            projectName={projectName}
            path={selected}
            onClose={closeEditor}
            active={active}
          />
        </RetainedPanelActivity>
      ) : null}
    </SettingsGroup>
  );
}

const styles = StyleSheet.create((theme) => ({
  list: { maxHeight: 320, flexGrow: 0 },
  details: { flex: 1, minWidth: 0, marginRight: theme.spacing[3] },
  path: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  empty: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    padding: theme.spacing[4],
  },
}));
