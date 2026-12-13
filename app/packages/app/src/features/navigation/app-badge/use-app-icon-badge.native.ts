import { useEffect, useMemo } from "react";
import { AppState } from "react-native";
import * as Notifications from "expo-notifications";
import { isFdroidBuild } from "@/constants/build-profile";
import { selectActivityItems } from "@/features/navigation/activity/badge-source/index";
import {
  loadPushEncryption,
  resolveSealedPushTap,
  type PushKeyRing,
} from "@/features/navigation/push-encryption";
import { getHostRuntimeStore, useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { createAppBadgeController, type AppBadgeSources } from "./controller";
import type { DeliveredNotification } from "./model";
import { useAppBadgeStore } from "./store";

function toDelivered(
  notification: Notifications.Notification,
  ring: PushKeyRing | null,
): DeliveredNotification {
  // iOS reports seconds, Android milliseconds.
  const date = notification.date;
  return {
    id: notification.request.identifier,
    receivedAt: date > 0 && date < 100_000_000_000 ? date * 1000 : date,
    // A sealed push names its chat only inside the envelope.
    data: ring
      ? resolveSealedPushTap(
          { data: notification.request.content.data, actionIdentifier: "" },
          ring,
        ).data
      : notification.request.content.data,
  };
}

function phoneSources(): AppBadgeSources {
  return {
    readHosts() {
      const runtime = getHostRuntimeStore();
      if (!runtime.isHostRegistryLoaded()) return null;
      return runtime.getHosts().map(({ serverId }) => {
        const snapshot = runtime.getSnapshot(serverId);
        return {
          serverId,
          live:
            snapshot?.connectionStatus === "online" && snapshot.agentDirectoryStatus === "ready",
        };
      });
    },
    readItems: () => selectActivityItems(useSessionStore.getState().sessions),
    readDelivered: async () => {
      const ring = await loadPushEncryption().catch(() => null);
      const presented = await Notifications.getPresentedNotificationsAsync();
      return presented.map((notification) => toDelivered(notification, ring));
    },
    show: (count) => Notifications.setBadgeCountAsync(count),
  };
}

/**
 * The phone's app icon number. Mounted once at the root; it only reads the same agent directory
 * Activity reads, so counting acknowledges nothing.
 */
export function useAppIconBadge(): void {
  const enabled = !isFdroidBuild;
  const mode = useAppBadgeStore((state) => state.mode);
  const hosts = useHosts();
  const serverIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);

  // The number covers every saved computer, so keep their agent directories loading.
  useEffect(() => {
    if (!enabled || mode === "off") return;
    const runtime = getHostRuntimeStore();
    const releases = serverIds.map((serverId) => runtime.acquireDirectoryDemand(serverId));
    return () => releases.forEach((release) => release());
  }, [enabled, mode, serverIds]);

  useEffect(() => {
    if (!enabled) return;
    const controller = createAppBadgeController({
      sources: phoneSources(),
      store: useAppBadgeStore,
      onError: () => console.warn("[AppBadge] Failed to count the app icon number"),
    });
    let agents = useSessionStore.getState().sessions;
    const stops = [
      useSessionStore.subscribe((state) => {
        if (state.sessions === agents) return;
        agents = state.sessions;
        controller.schedule();
      }),
      getHostRuntimeStore().subscribeAll(controller.schedule),
      useAppBadgeStore.subscribe((state, previous) => {
        if (state.mode !== previous.mode) controller.reapply();
      }),
      useAppBadgeStore.persist.onFinishHydration(() => controller.reapply()),
    ];
    // While the app was away a push may have set the number, so set it again on return.
    const appState = AppState.addEventListener("change", () => controller.reapply());
    const received = Notifications.addNotificationReceivedListener(() => controller.reapply());
    controller.reapply();
    return () => {
      stops.forEach((stop) => stop());
      appState.remove();
      received.remove();
      controller.dispose();
    };
  }, [enabled]);
}
