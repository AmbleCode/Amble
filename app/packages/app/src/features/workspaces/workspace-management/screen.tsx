import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useIsFocused } from "expo-router/react-navigation";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { ScreenHeader } from "@/components/headers/screen-header";
import { ScreenTitle } from "@/components/headers/screen-title";
import { getHostRuntimeStore, useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { buildHostWorkspaceRoute } from "@/utils/host-routes";
import { availableWorkspaceTools, type WorkspaceTool } from "./availability";
import { WorkspaceToolsPanel } from "./panel";

/** Navigation and scope only. Feature controllers retain their drafts and own all effects. */
export function WorkspaceToolsScreen({
  serverId,
  workspaceId,
  initialTool,
}: {
  serverId: string;
  workspaceId: string;
  initialTool?: WorkspaceTool;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const focused = useIsFocused();
  const client = useHostRuntimeClient(serverId);
  const session = useSessionStore((state) => state.sessions[serverId]);
  const workspace = session?.workspaces.get(workspaceId);
  const features = session?.serverInfo?.features;
  const tools = useMemo(() => availableWorkspaceTools(features), [features]);
  const [selected, setSelected] = useState<WorkspaceTool>(initialTool ?? "board");
  const current = tools.find((tool) => tool.value === selected) ?? tools[0];
  useEffect(() => {
    if (!focused || !client || !serverId) return;
    return getHostRuntimeStore().acquireDirectoryDemand(serverId);
  }, [focused, client, serverId]);
  const back = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(buildHostWorkspaceRoute(serverId, workspaceId));
  }, [router, serverId, workspaceId]);
  const headerTitle = useMemo(
    () => <ScreenTitle>{t("workspaceChrome.chrome.workspaceTools")}</ScreenTitle>,
    [t],
  );
  const headerAction = useMemo(
    () => (
      <Button variant="ghost" size="sm" onPress={back}>
        {t("workspaceChrome.tools.backToWorkspace")}
      </Button>
    ),
    [back, t],
  );
  const toolLabel = current ? t(`workspaceChrome.tools.names.${current.value}`) : undefined;
  const selectedDisplay = useMemo(() => (toolLabel ? { label: toolLabel } : null), [toolLabel]);
  return (
    <View style={styles.root} testID="workspace-tools-screen">
      <ScreenHeader left={headerTitle} right={headerAction} />
      <View style={styles.scope}>
        {workspace ? (
          <Text style={styles.text}>
            {workspace.projectCustomName ?? workspace.projectDisplayName} ·{" "}
            {workspace.title ?? workspace.name}
          </Text>
        ) : (
          <Text style={styles.muted}>{t("workspaceChrome.tools.workspaceUnavailable")}</Text>
        )}
        {current ? (
          <SelectField
            label={t("workspaceChrome.tools.tool")}
            value={current.value}
            selectedDisplay={selectedDisplay}
            options={tools.map((tool) => ({
              id: tool.value,
              value: tool.value,
              label: t(`workspaceChrome.tools.names.${tool.value}`),
            }))}
            onChange={setSelected}
            placeholder={t("workspaceChrome.tools.selectTool")}
            emptyText={t("workspaceChrome.tools.noTools")}
            size="sm"
          />
        ) : (
          <Text style={styles.muted}>{t("workspaceChrome.tools.requiresNewer")}</Text>
        )}
      </View>
      {workspace && current ? (
        <WorkspaceToolsPanel
          serverId={serverId}
          workspaceId={workspaceId}
          tool={current.value}
          active={focused}
        />
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 },
  scope: { padding: theme.spacing[3], gap: theme.spacing[2] },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
}));
