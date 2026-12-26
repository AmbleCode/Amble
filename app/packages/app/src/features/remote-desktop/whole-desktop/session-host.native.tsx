import { useCallback, useEffect, useMemo } from "react";
import { Alert, AppState, BackHandler, Platform, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useHosts } from "@/runtime/host-runtime";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import { DesktopViewer } from "./viewer";
import { useNativeDesktopSessions, type NativeDesktopSession } from "./native-session-store";
import { desktopComputerName } from "./computer-name";
import { HostIdlePreview } from "@/features/preview-lifecycle/preview-idle";
import { useSessionStore } from "@/stores/session-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { canReturnToDesktopAgent } from "./agent-return-state";
import { useStableEvent } from "@/hooks/use-stable-event";
import { hasPresentedSheetBackHandler } from "@/components/ui/isolated-bottom-sheet-modal";
import { i18n } from "@/i18n/i18next";

const BACKGROUND_TIMEOUT_MS = 60_000;

function SessionView({ session }: { session: NativeDesktopSession }) {
  const router = useRouter();
  const host = useHosts().find((entry) => entry.serverId === session.serverId);
  const title = desktopComputerName(host, session.title);
  const canReturn = useSessionStore(() =>
    canReturnToDesktopAgent(session.serverId, session.returnTarget),
  );
  const tabAvailable = useWorkspaceLayoutStore(() =>
    canReturnToDesktopAgent(session.serverId, session.returnTarget),
  );
  const attach = useNativeDesktopSessions((state) => state.attach);
  const hide = useNativeDesktopSessions((state) => state.hide);
  const stop = useNativeDesktopSessions((state) => state.stop);
  const onBack = useCallback(() => {
    const current = useNativeDesktopSessions.getState().byHost[session.serverId];
    if (!current?.visible || current.generation !== session.generation) return;
    // Only an opened desktop is kept for later. Watching an agent ends with leaving:
    // nothing keeps capturing behind the chat. A viewer that never opened a session is
    // dropped, so the next visit shows the screen chooser, not its Start viewing prompt.
    if (current.sessionId && !session.watchAgentId) hide(session.serverId);
    else stop(session.serverId, session.generation);
    if (canReturnToDesktopAgent(session.serverId, session.returnTarget) && session.returnTarget) {
      const target = session.returnTarget;
      useWorkspaceLayoutStore
        .getState()
        .focusTab(`${target.serverId}:${target.workspaceId}`, target.tabId);
      navigateToWorkspace({
        serverId: target.serverId,
        workspaceId: target.workspaceId,
        preserveFocusedTab: true,
      });
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/open-project");
    }
  }, [
    hide,
    stop,
    router,
    session.serverId,
    session.generation,
    session.returnTarget,
    session.watchAgentId,
  ]);
  const watch = useMemo(
    () => (session.watchAgentId ? { agentId: session.watchAgentId, onBack } : undefined),
    [onBack, session.watchAgentId],
  );
  const returnFromAndroidBack = useStableEvent(onBack);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    let disposed = false;
    // Keep this subscription stable for the retained generation, and yield to
    // the existing sheet owner even when this session mounted after the sheet.
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (disposed || AppState.currentState !== "active") return false;
      const current = useNativeDesktopSessions.getState().byHost[session.serverId];
      if (!current?.visible || current.generation !== session.generation) return false;
      if (hasPresentedSheetBackHandler()) return false;
      returnFromAndroidBack();
      return true;
    });
    return () => {
      disposed = true;
      subscription.remove();
    };
  }, [returnFromAndroidBack, session.serverId, session.generation]);
  const onStop = useCallback(() => {
    stop(session.serverId, session.generation);
  }, [stop, session.serverId, session.generation]);
  const onSessionOpen = useCallback(
    (sessionId: string) => attach(session.serverId, session.generation, sessionId),
    [attach, session.generation, session.serverId],
  );
  const onSessionEnded = useCallback(
    (code: string) => {
      if (!stop(session.serverId, session.generation)) return;
      Alert.alert(
        i18n.t("remoteDesktopSession.session.endedTitle"),
        i18n.t("remoteDesktopSession.session.endedBody", { code }),
      );
    },
    [session.serverId, session.generation, stop],
  );
  return (
    <View
      pointerEvents={session.visible ? "auto" : "none"}
      accessibilityElementsHidden={!session.visible}
      importantForAccessibility={session.visible ? "auto" : "no-hide-descendants"}
      style={[styles.session, !session.visible && styles.hidden]}
    >
      <HostIdlePreview
        serverId={session.serverId}
        identity={`${session.serverId}:${session.generation}`}
        onIdle={onStop}
      >
        <DesktopViewer
          serverId={session.serverId}
          title={title}
          source={session.source}
          hostPlatform={host?.platform}
          active={session.visible}
          onBack={onBack}
          backLabel={canReturn && tabAvailable ? "Return to Agent" : "Back"}
          switchScopeKey={JSON.stringify([
            session.serverId,
            session.generation,
            session.returnTarget,
          ])}
          onStop={onStop}
          onSessionOpen={onSessionOpen}
          onSessionEnded={onSessionEnded}
          watch={watch}
          returnTarget={session.returnTarget}
        />
      </HostIdlePreview>
    </View>
  );
}

/** Mounted beside the root navigator so route Back never tears down media. */
export function NativeDesktopSessionHost() {
  const byHost = useNativeDesktopSessions((state) => state.byHost);
  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout> | null = null;
    const subscription = AppState.addEventListener("change", (state) => {
      if (timeout) clearTimeout(timeout);
      timeout = null;
      if (state === "active") return;
      timeout = setTimeout(() => {
        const { byHost: sessionsAtTimeout, stop } = useNativeDesktopSessions.getState();
        for (const serverId of Object.keys(sessionsAtTimeout)) stop(serverId);
      }, BACKGROUND_TIMEOUT_MS);
    });
    return () => {
      subscription.remove();
      if (timeout) clearTimeout(timeout);
    };
  }, []);
  return (
    <>
      {Object.values(byHost).map((session) => (
        <SessionView key={`${session.serverId}:${session.generation}`} session={session} />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  session: { ...StyleSheet.absoluteFill, zIndex: 20 },
  hidden: { opacity: 0 },
});
