import { AppRegistry, AppState } from "react-native";
import { isAgentNotificationMuted } from "@getpaseo/protocol/agent-notifications";
import { isWorkspaceNotificationMuted } from "@getpaseo/protocol/workspace-notifications";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import bridge from "../../../../../modules/amble-background-alerts/src/AmbleBackgroundAlertsModule";
import { isFdroidBuild } from "@/constants/build-profile";
import {
  deliverAgentAttentionOsNotification,
  deliverTerminalAttentionOsNotification,
  getCurrentNotificationPreferences,
  type OsNotificationSender,
} from "@/contexts/session-notifications";
import { queryClient } from "@/data/query-client";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { buildHostAgentDetailRoute, buildHostWorkspaceRoute } from "@/utils/host-routes";
import { disposeCompletionDigest, startCompletionDigest } from "../digest";
import { setCompletionDigestSender } from "../digest/delivery";
import { useNotificationPreferences } from "../preferences";

// Runs for as long as the foreground service does. It only has to exist: React Native keeps
// JavaScript timers (heartbeats, reconnects) running while a headless task is unfinished.
AppRegistry.registerHeadlessTask("AmbleBackgroundAlerts", () => () => new Promise<void>(() => {}));

const text = (data: Record<string, unknown> | undefined, key: string): string => {
  const value = data?.[key];
  return typeof value === "string" ? value : "";
};

const send: OsNotificationSender = async ({ title, body, data }) => {
  const serverId = text(data, "serverId");
  const agentId = text(data, "agentId");
  const workspaceId = text(data, "workspaceId");
  const target = agentId || text(data, "terminalId");
  if (!bridge || !serverId || !target) return false;
  const preferences = useNotificationPreferences.getState();
  if (
    (workspaceId &&
      isWorkspaceNotificationMuted(preferences.workspaceMutes[serverId], workspaceId)) ||
    (agentId && isAgentNotificationMuted(preferences.agentMutes[serverId], agentId))
  ) {
    return false;
  }
  const route = agentId
    ? buildHostAgentDetailRoute(serverId, agentId)
    : buildHostWorkspaceRoute(serverId, workspaceId);
  bridge.postAlert(title, body ?? "", `amble:/${route}`, serverId, target, text(data, "reason"));
  return true;
};

const attentionNotified = new Map<string, number>();

function observeHost(serverId: string, client: DaemonClient): () => void {
  const feeds = client.observeEvents(["agent_attention_required", "terminal_attention_required"], {
    notifications: true,
  });
  const unsubscribe = feeds.subscribe({
    snapshot: () => {},
    update: (message) => {
      if (
        message.type !== "agent_attention_required" &&
        message.type !== "terminal_attention_required"
      ) {
        return;
      }
      // On screen, the app behaves as it always has.
      if (AppState.currentState === "active") return;
      const due = message.payload.shouldNotify || message.payload.pushPlanned === true;
      if (!due) return;
      const preferences = getCurrentNotificationPreferences(queryClient);
      if (message.type === "agent_attention_required") {
        deliverAgentAttentionOsNotification({
          serverId,
          params: message.payload,
          isActivelyVisible: false,
          session: useSessionStore.getState().sessions[serverId],
          attentionNotified,
          preferences,
          sendNotification: send,
          // With push on, the same notice has already been sent; a later summary would repeat it.
          immediate: !isFdroidBuild,
        });
      } else {
        deliverTerminalAttentionOsNotification({
          serverId,
          payload: { ...message.payload, shouldNotify: true },
          preferences,
          sendNotification: send,
        });
      }
    },
  });
  return () => {
    unsubscribe();
    void feeds
      .release()
      .catch((error) => console.warn("[BackgroundAlerts] Failed to release feeds", error));
  };
}

let stopDelivery: (() => void) | null = null;

/** Listens on every paired computer, independent of any screen being mounted. */
export function startAlertDelivery(): void {
  if (stopDelivery) return;
  const store = getHostRuntimeStore();
  const observed = new Map<string, { client: DaemonClient; stop: () => void }>();
  const reconcile = () => {
    const serverIds = new Set(store.getHosts().map((host) => host.serverId));
    for (const [serverId, entry] of observed) {
      if (serverIds.has(serverId) && store.getClient(serverId) === entry.client) continue;
      entry.stop();
      observed.delete(serverId);
    }
    for (const serverId of serverIds) {
      const client = store.getClient(serverId);
      if (client && !observed.has(serverId)) {
        observed.set(serverId, { client, stop: observeHost(serverId, client) });
      }
    }
  };
  const unsubscribeAll = store.subscribeAll(reconcile);
  const unsubscribeHosts = store.subscribeHostList(reconcile);
  startCompletionDigest();
  setCompletionDigestSender(send);
  reconcile();
  stopDelivery = () => {
    unsubscribeAll();
    unsubscribeHosts();
    for (const entry of observed.values()) entry.stop();
    observed.clear();
    setCompletionDigestSender(null);
    disposeCompletionDigest();
  };
}

export function stopAlertDelivery(): void {
  stopDelivery?.();
  stopDelivery = null;
}
