import { useCallback, useEffect, useRef, useState } from "react";
import { Portal } from "@gorhom/portal";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { getDesktopHost } from "@/desktop/host";
import { parseHostWorkspaceRouteFromPathname } from "@/utils/host-routes";
import { navigateToHostWorkspaceRoute } from "@/navigation/workspace-route-navigation";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { receiveReattachedWorkspaceTabs, rejectDetachedWorkspaceTab } from "./detach";
import { isDetachedPanelWindow } from "./window-mode";
import { recoverClosedDetachedWindows } from "./detached-recovery";

export const DETACHED_PANELS_RETURN_HOST = "detached-panels-return";

export function DetachedPanelsReturnButton({
  active,
  onReturn,
}: {
  active: boolean;
  onReturn: () => Promise<void>;
}) {
  if (!active || !isDetachedPanelWindow()) return null;
  return <MountedDetachedPanelsReturnButton onReturn={onReturn} />;
}

function MountedDetachedPanelsReturnButton({ onReturn }: { onReturn: () => Promise<void> }) {
  const { t } = useTranslation();
  const pending = useRef(false);
  const mounted = useRef(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const returnPanels = useCallback(() => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    void onReturn().finally(() => {
      pending.current = false;
      if (mounted.current) setBusy(false);
    });
  }, [onReturn]);
  return (
    <Portal hostName={DETACHED_PANELS_RETURN_HOST}>
      <Button
        variant="ghost"
        size="sm"
        style={styles.returnButton}
        testID="reattach-panels"
        accessibilityLabel={t("workspace.tabs.menu.reattachPanels")}
        disabled={busy}
        loading={busy}
        onPress={returnPanels}
      >
        {t("workspace.tabs.menu.reattachPanels")}
      </Button>
    </Portal>
  );
}

const styles = StyleSheet.create((theme) => ({
  returnButton: {
    paddingHorizontal: theme.spacing[2],
    justifyContent: "flex-start",
  },
}));

/** Window ancestry is authorized by main; this listener never chooses a destination. */
export function ReattachedPanelsListener() {
  useEffect(() => {
    let cancelled = false;
    void recoverClosedDetachedWindows(() => cancelled).catch(() => {
      console.warn("LYRE_DETACHED_RECOVERY_DEFERRED");
    });
    const received = new Set<string>();
    let dispose: (() => void) | undefined;
    const subscription = getDesktopHost()?.events?.on?.("workspace-tabs-reattach", (payload) => {
      const value = payload as {
        token?: unknown;
        route?: unknown;
        paneId?: string;
        index?: number;
      } | null;
      if (!value || typeof value.token !== "string" || typeof value.route !== "string") return;
      const route = parseHostWorkspaceRouteFromPathname(value.route);
      if (!route) {
        rejectDetachedWorkspaceTab(value.token);
        return;
      }
      const token = value.token;
      if (received.has(token)) return;
      received.add(token);
      if (received.size > 256) received.delete(received.values().next().value!);
      const destination = value.route;
      void (async () => {
        if (!useWorkspaceLayoutStore.persist.hasHydrated())
          await useWorkspaceLayoutStore.persist.rehydrate();
        if (cancelled) throw new Error("Original window closed");
        await receiveReattachedWorkspaceTabs({
          token,
          serverId: route.serverId,
          workspaceId: route.workspaceId,
          paneId: value.paneId,
          index: value.index,
        });
        if (!cancelled) navigateToHostWorkspaceRoute(destination);
      })().catch((error) => {
        console.warn("LYRE_TAB_RECEIVE_FAILED", error);
        rejectDetachedWorkspaceTab(token);
      });
    });
    void Promise.resolve(subscription).then((stop) => {
      if (cancelled) stop?.();
      else dispose = stop;
      if (!cancelled)
        void getDesktopHost()
          ?.window?.tabTransfersReady?.()
          .catch(() => undefined);
      return undefined;
    });
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, []);
  return null;
}
