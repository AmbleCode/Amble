// Web push for a browser tab (never the desktop app, which has its own notifications). Each host
// signs with its own key, so each gets its own service worker registration and subscription.
// Follows CopilotKit/OpenBot's web push (MIT).
import { webPushToken } from "@getpaseo/protocol/web-push";
import { normalizeNotificationPreferences } from "@getpaseo/protocol/notification-preferences";
import { getDesktopHost } from "@/desktop/host";
import { queryClient as appQueryClient } from "@/data/query-client";
import { useNotificationPreferences } from "@/features/navigation/notifications/state";
import { APP_SETTINGS_QUERY_KEY, type AppSettings } from "@/hooks/use-settings/storage";
import { WEB_NOTIFICATION_CLICK_EVENT } from "@/notification-open";
import type { RevokePushNotificationsInput, StartPushNotificationsInput } from "./types";

/** Fired after the person allows notifications, so open sessions subscribe at once. */
export const BROWSER_PUSH_ALLOWED_EVENT = "amble-browser-push-allowed";
const WORKER_URL = "/amble-push-worker.js";

export function browserPushAvailable(): boolean {
  return (
    !getDesktopHost() &&
    typeof window !== "undefined" &&
    window.isSecureContext &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

const scopeFor = (serverId: string) => `/__amble/push/${encodeURIComponent(serverId)}/`;

function keyBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function sameKey(current: ArrayBuffer | null, wanted: Uint8Array): boolean {
  if (!current) return false;
  const bytes = new Uint8Array(current);
  return bytes.length === wanted.length && bytes.every((byte, index) => byte === wanted[index]);
}

async function subscribe(serverId: string, publicKey: string): Promise<string | null> {
  const registration = await navigator.serviceWorker.register(WORKER_URL, {
    scope: scopeFor(serverId),
  });
  // `ready` follows the page's own scope, so wait for this registration's worker instead.
  const worker = registration.installing ?? registration.waiting;
  if (!registration.active && worker) {
    await new Promise<void>((resolve) => {
      worker.addEventListener("statechange", () => {
        if (worker.state === "activated" || worker.state === "redundant") resolve();
      });
    });
  }
  const wanted = keyBytes(publicKey);
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !sameKey(subscription.options.applicationServerKey, wanted)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: wanted,
  });
  const keys = subscription.toJSON().keys;
  if (!keys?.p256dh || !keys.auth) return null;
  return webPushToken({ endpoint: subscription.endpoint, p256dh: keys.p256dh, auth: keys.auth });
}

let clickRelay = false;
/** A click on a background notification reaches the page as the usual open-notification event. */
function relayClicks(): void {
  if (clickRelay) return;
  clickRelay = true;
  navigator.serviceWorker.addEventListener("message", (event) => {
    if (event.data?.type !== "amble-push-click") return;
    window.dispatchEvent(
      new CustomEvent(WEB_NOTIFICATION_CLICK_EVENT, {
        detail: { data: event.data.data },
        cancelable: true,
      }),
    );
  });
}

export function startBrowserPush(input: StartPushNotificationsInput): () => void {
  if (!browserPushAvailable()) return () => undefined;
  const queryClient = input.queryClient ?? appQueryClient;
  let stopped = false;
  let token: string | null = null;

  const register = () => {
    if (!token || stopped || !input.client.isConnected) return;
    const settings = queryClient.getQueryData<AppSettings>(APP_SETTINGS_QUERY_KEY);
    const preferences = useNotificationPreferences.getState();
    input.client.registerPushToken(
      token,
      settings ? normalizeNotificationPreferences(settings.notifications) : undefined,
      {
        notificationMode: preferences.mode,
        workspaceNotificationMutes: preferences.workspaceMutes?.[input.serverId] ?? {},
        agentNotificationMutes: preferences.agentMutes?.[input.serverId] ?? {},
      },
    );
  };

  const refresh = async () => {
    if (stopped || !input.client.isConnected || Notification.permission !== "granted") return;
    const key = input.client.getLastServerInfoMessage()?.features?.webPushPublicKey;
    if (!key) return;
    try {
      token = await subscribe(input.serverId, key);
      relayClicks();
      register();
    } catch (error) {
      console.warn("[PushNotifications] Browser subscription failed", error);
    }
  };

  const onAllowed = () => void refresh();
  window.addEventListener(BROWSER_PUSH_ALLOWED_EVENT, onAllowed);
  const offConnection = input.client.subscribeConnectionStatus(() => void refresh());
  const offStatus = input.client.on?.("status", () => void refresh());
  const offMutes = useNotificationPreferences.subscribe(register);
  const offSettings = queryClient.getQueryCache().subscribe((event) => {
    if (event.type === "updated" && event.query.queryKey[0] === APP_SETTINGS_QUERY_KEY[0])
      register();
  });
  // The host forgets a token after two days without a renewal.
  const renew = setInterval(register, 60 * 60 * 1000);
  void refresh();

  return () => {
    stopped = true;
    clearInterval(renew);
    window.removeEventListener(BROWSER_PUSH_ALLOWED_EVENT, onAllowed);
    offConnection();
    offStatus?.();
    offMutes();
    offSettings();
  };
}

export async function stopBrowserPush(input: RevokePushNotificationsInput): Promise<void> {
  if (!browserPushAvailable()) return;
  const registration = await navigator.serviceWorker.getRegistration(scopeFor(input.serverId));
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  const keys = subscription.toJSON().keys;
  if (input.client?.isConnected && keys?.p256dh && keys.auth) {
    await input.client.unregisterPushToken(
      webPushToken({ endpoint: subscription.endpoint, p256dh: keys.p256dh, auth: keys.auth }),
    );
  }
  await subscription.unsubscribe();
}
