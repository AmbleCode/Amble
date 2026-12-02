import { useCallback } from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useIsFocused } from "expo-router/react-navigation";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { buildHostRootRoute } from "@/utils/host-routes";
import { ManagerContextEditor } from "./context-editor";
import { useManagerContextRoute } from "./use-context-route";
import { managerStyles as styles } from "./styles";
import { managerContextRequestCurrent } from "./context-navigation";

function contextReady() {}

/** Focused configuration retains the current Owner/intent fences without opening a Manager page/chat. */
export function ManagerContextScreen({
  serverId,
  requestedContextId,
}: {
  serverId: string;
  requestedContextId: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const focused = useIsFocused();
  const back = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(serverId ? buildHostRootRoute(serverId) : "/");
  }, [router, serverId]);
  const { model, state, acceptedContext, contextError, closeRequestedContext } =
    useManagerContextRoute({
      serverId,
      requestedContextId,
      focused,
      onContextReady: contextReady,
      onContextClose: back,
    });
  const context =
    acceptedContext &&
    state.snapshot?.projects?.find(
      (entry) =>
        entry.hostId === acceptedContext.hostId &&
        entry.projectId === acceptedContext.projectId &&
        entry.workspaceId === acceptedContext.workspaceId,
    );
  const isCurrent = useCallback(
    () =>
      Boolean(
        focused && acceptedContext && managerContextRequestCurrent(acceptedContext, serverId),
      ),
    [acceptedContext, focused, serverId],
  );
  const unavailable =
    contextError || Boolean(acceptedContext && state.status === "ready" && !context);
  return (
    <View style={styles.panel} testID="manager-context-route">
      <Text accessibilityRole="header" style={styles.title}>
        {t("manager.projectContext")}
      </Text>
      {!context ? (
        <Text accessibilityRole={unavailable ? "alert" : undefined} style={styles.muted}>
          {t(unavailable ? "manager.noProjectContext" : "manager.loading")}
        </Text>
      ) : null}
      <Button size="sm" variant="ghost" style={styles.startButton} onPress={closeRequestedContext}>
        {t("manager.back")}
      </Button>
      {context && state.snapshot ? (
        <ManagerContextEditor
          key={`${context.hostId}:${context.projectId}:${context.workspaceId}`}
          context={context}
          managerId={state.snapshot.manager.id}
          model={model}
          visible={focused}
          canAct={state.status === "ready" && !state.pending && !state.uncertain}
          onClose={closeRequestedContext}
          isCurrent={isCurrent}
        />
      ) : null}
    </View>
  );
}
