import {
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  useCallback,
  type ReactNode,
} from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { useSessionStore } from "@/stores/session-store";
import { useIsCompactFormFactor } from "@/constants/layout";
import { MANAGER_ENABLED } from "./availability";
import { ManagerTasksTeams } from "./tasks-teams";
import { useManagerView } from "./use-manager-view";
import { WorkspaceManagerContext } from "./composer";
import { managerStyles as styles } from "./styles";

/** Current conversation composition; selecting intent does not allocate another conversation. */
export function ManagerConversation({
  serverId,
  agentId,
  workspaceId,
  children,
}: {
  serverId: string;
  agentId: string;
  workspaceId: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const global = useContext(WorkspaceManagerContext);
  const projectId = useSessionStore(
    (state) => state.sessions[serverId]?.workspaces.get(workspaceId)?.projectId ?? "",
  );
  const [open, setOpen] = useState(false);
  const scope = useMemo(
    () => ({ kind: "project" as const, projectId, workspaceId, agentId }),
    [agentId, projectId, workspaceId],
  );
  const own = useManagerView(serverId, scope, !global && open && Boolean(projectId));
  const model = global?.model ?? own.model;
  const state = useSyncExternalStore(model.subscribe, model.getState);
  const compact = useIsCompactFormFactor();
  const reveal = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  const header = useMemo(() => ({ title: t("manager.tasksTeams") }), [t]);
  const contentStyle = useMemo(() => ({ padding: 0 }), []);
  const role = Boolean(global);
  const show =
    MANAGER_ENABLED && state.status !== "denied" && (role || Boolean(state.snapshot?.tasks.length));
  // Global task framing is composed by ManagerScreen; project tasks preserve the existing pane layout.
  return (
    <View style={styles.root}>
      {show && !global ? (
        <View style={styles.chrome} testID="manager-conversation-chrome">
          <View style={styles.between}>
            {role ? (
              <Text style={styles.title}>
                {t("manager.title")} · {t("manager.projectScope")}
              </Text>
            ) : (
              <Text style={styles.title}>{t("manager.tasks")}</Text>
            )}
            <Button size={compact ? "md" : "sm"} variant="outline" onPress={reveal}>
              {t("manager.tasksTeams")}
              {state.snapshot ? ` (${state.snapshot.tasks.length})` : ""}
            </Button>
          </View>
          {state.status === "denied" ? (
            <Text style={styles.error}>{t("manager.denied")}</Text>
          ) : null}
        </View>
      ) : null}
      {children}
      <AdaptiveModalSheet
        visible={open && show && !global}
        onClose={close}
        header={header}
        contentStyle={contentStyle}
      >
        <ManagerTasksTeams serverId={serverId} model={model} showTitle={false} />
      </AdaptiveModalSheet>
    </View>
  );
}
