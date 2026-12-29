// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { dismissChatNotifications } from "@/features/navigation/notifications/delivered";
import { useEffect } from "react";
import { router, usePathname, useRootNavigationState, type Href } from "expo-router";
import { openPluginNotification } from "@/plugins/notification-open";
import { pluginRegistry } from "@/plugins/registry";
import { getHostRuntimeStore, useHostRegistryStatus } from "@/runtime/host-runtime";
import {
  navigateToWorkspace,
  useIsLastWorkspaceSelectionHydrated,
} from "@/stores/navigation-active-workspace-store";
import { useSidebarViewStore } from "@/stores/sidebar-view-store";
import { navigateToAgent } from "@/utils/navigate-to-agent";
import { resolveBotNotificationRoute } from "@/features/agent-session/bots/notification-route/index";
import { clearSettingsSidebarVisit } from "@/navigation/settings-presentation/session";
import { generateMessageId } from "@/types/stream";
import { createNotificationOpenRouter } from "../model";
import { deliverNotificationReply } from "../reply";
import { notifyReplyFailure } from "../reply-failure";
import { createNotificationOpenSource } from "../source";

let ready = false;
const waiters = new Set<() => void>();

function navigateFromNotification(route: string): void {
  if (!route.startsWith("/settings")) {
    clearSettingsSidebarVisit();
    if (router.canDismiss()) {
      router.dismissAll();
    }
    router.replace(route as Href);
    return;
  }
  router.navigate(route as Href);
}

const notificationRouter = createNotificationOpenRouter({
  source: createNotificationOpenSource(),
  // A Bot's notification opens its Bot workspace in the Bots tab, not the plain workspace.
  openAgent: (target) => {
    void resolveBotNotificationRoute(target).then((route) => {
      if (route) router.navigate(route as Href);
      else navigateToAgent({ ...target, pin: true });
      return undefined;
    });
  },
  openTerminal: ({ serverId, workspaceId, terminalId }) =>
    navigateToWorkspace({
      serverId,
      workspaceId,
      target: { kind: "terminal", terminalId },
    }),
  openPlugin: (target) =>
    openPluginNotification(target, {
      registry: pluginRegistry,
      openAgent: (agentTarget) => navigateToAgent({ ...agentTarget, pin: true }),
      openWorkspace: (workspaceTarget) => navigateToWorkspace(workspaceTarget),
      openRoute: navigateFromNotification,
      isHostRegistered: (targetServerId) =>
        getHostRuntimeStore()
          .getHosts()
          .some((host) => host.serverId === targetServerId),
      focusHost: (targetServerId) => useSidebarViewStore.getState().focusHost(targetServerId),
    }),
  openRoute: (route) => {
    if (!route.startsWith("/settings")) {
      clearSettingsSidebarVisit();
    }
    router.navigate(route as Href);
  },
  respondToPermission: async ({ serverId, agentId, requestId, response }) => {
    const client = getHostRuntimeStore().getClient(serverId);
    if (!client) return false;
    await client.respondToPermission(agentId, requestId, response, { answeredBy: "person" });
    void dismissChatNotifications({ serverId, agentId });
    return true;
  },
  replyToAgent: (action) =>
    deliverNotificationReply(action, {
      isHostRegistered: (serverId) =>
        getHostRuntimeStore()
          .getHosts()
          .some((host) => host.serverId === serverId),
      getClient: (serverId) => getHostRuntimeStore().getClient(serverId),
      createMessageId: generateMessageId,
      dismissChatNotifications,
      notifyFailure: notifyReplyFailure,
    }),
  whenReadyToNavigate: () =>
    ready
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          waiters.add(resolve);
        }),
});

export function NotificationOpenRouter({ startupBlocked }: { startupBlocked: boolean }) {
  const root = useRootNavigationState();
  const pathname = usePathname();
  const registryStatus = useHostRegistryStatus();
  const selectionHydrated = useIsLastWorkspaceSelectionHydrated();
  // Index routes redirect during startup. Let their final leaf commit before dispatching a tap.
  const atStartupIndex = pathname === "/" || /^\/h\/[^/]+\/?$/.test(pathname);
  const canNavigate = Boolean(
    root?.key &&
    registryStatus === "ready" &&
    selectionHydrated &&
    !startupBlocked &&
    !atStartupIndex,
  );
  useEffect(() => {
    ready = canNavigate;
    if (ready) {
      for (const resolve of waiters) resolve();
      waiters.clear();
    }
    return () => {
      ready = false;
    };
  }, [canNavigate]);
  useEffect(() => notificationRouter.start(), []);
  return null;
}
