// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  normalizeNotificationPreferences,
  type NotificationPreferences,
} from "@getpaseo/protocol/notification-preferences";
import type { QueryClient } from "@tanstack/react-query";
import { queryClient as appQueryClient } from "@/data/query-client";
import {
  APP_SETTINGS_QUERY_KEY,
  loadAppSettingsFromStorage,
  type AppSettings,
  type SettingsDeps,
} from "@/hooks/use-settings/storage";
import { z } from "zod";
import { readValidatedJson, readValidatedString } from "@/storage/validated-storage";
import type { RevokePushNotificationsInput, StartPushNotificationsInput } from "./types";
import {
  useNotificationPreferences,
  waitForNotificationPreferences,
} from "@/features/navigation/notifications/state";
import {
  appBadgeDelivery,
  subscribeAppBadgeDelivery,
} from "@/features/navigation/app-badge/registration/index";
import {
  ensurePushKey,
  forgetPushKey,
  loadPushEncryption,
  usePushEncryption,
} from "@/features/navigation/push-encryption";

const STORAGE_PREFIX = "@paseo:expo-push-token:";
const ExpoPushTokenSchema = z.string().trim().min(1);
const MAX_REFRESH_RETRIES = 3;
const MAX_PENDING_REVOCATIONS = 32;
const PendingRevocationsSchema = z.array(ExpoPushTokenSchema).max(MAX_PENDING_REVOCATIONS);
const activeSubscriptions = new Map<string, Set<() => void>>();
const inFlightRevocations = new Map<string, number>();

function trackSubscription(serverId: string, stop: () => void): () => void {
  const owners = activeSubscriptions.get(serverId) ?? new Set<() => void>();
  activeSubscriptions.set(serverId, owners);
  owners.add(stop);
  return () => {
    owners.delete(stop);
    if (owners.size === 0 && activeSubscriptions.get(serverId) === owners) {
      activeSubscriptions.delete(serverId);
    }
  };
}

function storageKey(serverId: string): string {
  return `${STORAGE_PREFIX}${serverId}`;
}

function revocationsKey(serverId: string): string {
  return `${storageKey(serverId)}:pending-revocations`;
}

async function persistRevocations(serverId: string, tokens: ReadonlySet<string>): Promise<void> {
  if (tokens.size)
    await AsyncStorage.setItem(revocationsKey(serverId), JSON.stringify([...tokens]));
  else await AsyncStorage.removeItem(revocationsKey(serverId));
}

function getExpoProjectId(): string | null {
  const fromEas = ExpoPushTokenSchema.safeParse(Constants.easConfig?.projectId);
  if (fromEas.success) return fromEas.data;
  const fromExtra = ExpoPushTokenSchema.safeParse(Constants.expoConfig?.extra?.eas?.projectId);
  return fromExtra.success ? fromExtra.data : null;
}

async function ensurePushPermission(): Promise<boolean> {
  const existing = await Notifications.getPermissionsAsync();
  if (existing.status === Notifications.PermissionStatus.GRANTED) return true;
  if (!existing.canAskAgain) return false;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.status === Notifications.PermissionStatus.GRANTED;
}

async function resolveToken(
  cached: string | null,
): Promise<{ token: string | null; refreshed: boolean }> {
  if (!(await ensurePushPermission())) {
    return { token: null, refreshed: true };
  }

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "default",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }

  const projectId = getExpoProjectId();
  if (!projectId) {
    console.warn("[PushNotifications] Missing EAS projectId; cannot fetch Expo push token");
    return { token: cached, refreshed: true };
  }

  try {
    const result = await Notifications.getExpoPushTokenAsync({ projectId });
    const token = result.data.trim();
    return { token: token || cached, refreshed: Boolean(token) };
  } catch {
    // A transient Expo failure must not discard the last usable subscription.
    console.warn("[PushNotifications] Token refresh failed; retaining cached subscription");
    return { token: cached, refreshed: false };
  }
}

function readCachedPreferences(queryClient: QueryClient): NotificationPreferences | null {
  const cached = queryClient.getQueryData<AppSettings>(APP_SETTINGS_QUERY_KEY);
  return cached ? normalizeNotificationPreferences(cached.notifications) : null;
}

async function loadInitialPreferences(settingsDeps?: SettingsDeps) {
  const settings = settingsDeps
    ? await loadAppSettingsFromStorage(settingsDeps)
    : await (await import("@/hooks/use-settings")).loadAppSettingsFromStorage();
  return normalizeNotificationPreferences(settings.notifications);
}

export function startSubscription(input: StartPushNotificationsInput): () => void {
  if (inFlightRevocations.has(input.serverId)) return () => {};
  let stopped = false;
  let token: string | null = null;
  let cacheLoaded = false;
  let checkedPermission = false;
  let refreshing = false;
  let refreshPending = false;
  let refreshRetries = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let tokenRevision = 0;
  const pendingRevocations = new Set<string>();
  const queryClient = input.queryClient ?? appQueryClient;
  let preferences = readCachedPreferences(queryClient);
  const deliveryPreferences = () =>
    input.client.getLastServerInfoMessage()?.features?.pushNotificationPreferences === true
      ? (preferences ?? DEFAULT_NOTIFICATION_PREFERENCES)
      : undefined;
  const encryptionOn = () => usePushEncryption.getState().ring.enabled;
  const pushKey = () =>
    encryptionOn() ? usePushEncryption.getState().ring.keys[input.serverId] : undefined;
  // With encryption on, a computer that cannot seal gets no registration at all.
  const canSeal = () =>
    !encryptionOn() || input.client.getLastServerInfoMessage()?.features?.pushEncryption === true;
  const supportsPreference = () =>
    canSeal() &&
    (useNotificationPreferences.getState().mode === "all" ||
      input.client.getLastServerInfoMessage()?.features?.notificationPreferences === true);

  const updateDeliveryPreference = () => {
    if (stopped || !input.client.isConnected) return;
    if (input.client.getLastServerInfoMessage()?.features?.notificationPreferences === true) {
      for (const previous of pendingRevocations) {
        // Silence retiring leases even while an unregister acknowledgement is
        // held. Registering Off grants no new notification delivery authority.
        if (previous !== token || !canSeal())
          input.client.registerPushToken(previous, undefined, {
            notificationMode: "off",
            workspaceNotificationMutes: {},
          });
      }
    }
    // Session also records the latest registration as its heartbeat identity.
    // Keep the current token and preference last, before awaiting retirement.
    // Never register readable delivery in the moment before this computer's key exists.
    const encryption = pushKey();
    if (token && supportsPreference() && (!encryptionOn() || encryption)) {
      input.client.registerPushToken(token, deliveryPreferences(), {
        notificationMode: useNotificationPreferences.getState().mode,
        workspaceNotificationMutes:
          useNotificationPreferences.getState().workspaceMutes?.[input.serverId] ?? {},
        ...appBadgeDelivery(
          input.serverId,
          input.client.getLastServerInfoMessage()?.features?.pushAppBadge === true,
        ),
        ...(encryption ? { encryption } : {}),
      });
    }
  };

  const register = async () => {
    if (stopped || !input.client.isConnected) return;
    if (!supportsPreference()) {
      if (token) pendingRevocations.add(token);
    } else if (token) {
      pendingRevocations.delete(token);
      // Contains work by MrMohebi, Apache-2.0. Modified by Amble:
      // install a replacement before retiring the previous token.
    }
    updateDeliveryPreference();
    if (input.client.getLastServerInfoMessage()?.features?.pushTokenRevocation === true) {
      for (const previous of pendingRevocations) {
        if (stopped || !input.client.isConnected) return;
        await input.client.unregisterPushToken(previous);
        if (stopped) return;
        pendingRevocations.delete(previous);
      }
    }
    if (!stopped) await persistRevocations(input.serverId, pendingRevocations);
  };
  const needsTokenRefresh = () =>
    !checkedPermission &&
    supportsPreference() &&
    useNotificationPreferences.getState().mode !== "off";

  const refreshToken = async () => {
    const revision = tokenRevision;
    const resolved = await resolveToken(token);
    if (stopped) return;
    const retirementCount = () =>
      new Set([
        ...pendingRevocations,
        ...(token ? [token] : []),
        ...(resolved.token ? [resolved.token] : []),
      ]).size;
    if (retirementCount() > MAX_PENDING_REVOCATIONS) {
      await register();
      if (stopped) return;
      // Preserve every unacknowledged token, and leave the current cache intact
      // if this host cannot retire enough old subscriptions to accept another.
      if (retirementCount() > MAX_PENDING_REVOCATIONS) {
        throw new Error("Push token retirement capacity reached");
      }
    }
    if (token && token !== resolved.token) {
      pendingRevocations.add(token);
      // Persist the old token before changing the cache. A restart can then
      // retry retirement even if the host never acknowledged the first try.
      await persistRevocations(input.serverId, pendingRevocations);
      if (stopped) return;
    }
    if (resolved.token) await AsyncStorage.setItem(storageKey(input.serverId), resolved.token);
    else await AsyncStorage.removeItem(storageKey(input.serverId));
    if (stopped) return;
    // A token event during resolution requests another serialized refresh.
    checkedPermission = resolved.refreshed && revision === tokenRevision;
    token = resolved.token;
  };
  const synchronize = async (): Promise<boolean> => {
    await waitForNotificationPreferences();
    // Unlike other settings, an unreadable one here stops registration and is retried.
    await loadPushEncryption();
    if (canSeal()) await ensurePushKey(input.serverId);
    // A failed settings read must not block registration; defaults apply.
    if (input.client.getLastServerInfoMessage()?.features?.pushNotificationPreferences === true) {
      preferences ??= await loadInitialPreferences(input.settingsDeps).catch(() => null);
    }
    if (stopped) return false;
    if (!cacheLoaded) {
      token = await readValidatedString(
        AsyncStorage,
        storageKey(input.serverId),
        ExpoPushTokenSchema,
      );
      const pending = await readValidatedJson(
        AsyncStorage,
        revocationsKey(input.serverId),
        PendingRevocationsSchema,
      );
      pending?.forEach((previous) => pendingRevocations.add(previous));
      cacheLoaded = true;
    }
    if (stopped || !input.client.isConnected) return false;
    if (needsTokenRefresh()) await refreshToken();
    // Re-read the current preference after permission/token requests finish.
    await register();
    return needsTokenRefresh();
  };
  const refresh = async () => {
    refreshPending = true;
    if (refreshing || stopped) return;
    refreshing = true;
    let needsRetry = false;
    try {
      do {
        refreshPending = false;
        needsRetry = await synchronize();
        if (stopped) break;
      } while (refreshPending);
    } catch {
      needsRetry = true;
      console.warn("[PushNotifications] Failed to register push token");
    } finally {
      refreshing = false;
      if (!stopped && refreshPending) {
        // Apply a newer preference immediately even if older token work failed.
        void refresh();
      } else if (
        !stopped &&
        input.client.isConnected &&
        needsRetry &&
        refreshRetries < MAX_REFRESH_RETRIES
      ) {
        clearTimeout(retryTimer);
        const delay = 1000 * 2 ** refreshRetries++;
        retryTimer = setTimeout(() => {
          retryTimer = undefined;
          void refresh();
        }, delay);
      } else if (!needsRetry) {
        refreshRetries = 0;
      }
    }
  };
  const requestRefresh = () => {
    clearTimeout(retryTimer);
    retryTimer = undefined;
    refreshRetries = 0;
    void refresh();
  };
  const tokenListener = Notifications.addPushTokenListener(() => {
    tokenRevision += 1;
    checkedPermission = false;
    requestRefresh();
  });
  const unsubscribe = input.client.subscribeConnectionStatus((state) => {
    if (state.status === "connected") requestRefresh();
    else {
      clearTimeout(retryTimer);
      retryTimer = undefined;
    }
  });
  const unwatch = useNotificationPreferences.subscribe((state, previous) => {
    if (state.mode !== previous.mode || state.workspaceMutes !== previous.workspaceMutes) {
      if (refreshing) {
        try {
          updateDeliveryPreference();
        } catch {
          console.warn("[PushNotifications] Failed to update push preference");
        }
      }
      requestRefresh();
    }
  });
  const unwatchEncryption = usePushEncryption.subscribe((state, previous) => {
    if (!previous.loaded || state.ring.enabled === previous.ring.enabled) return;
    // A permission check may have been skipped while this computer could not seal.
    checkedPermission = false;
    requestRefresh();
  });
  const unsubscribeQueryCache = queryClient.getQueryCache().subscribe((event) => {
    if (event.query.queryKey[0] !== APP_SETTINGS_QUERY_KEY[0]) return;
    const next = readCachedPreferences(queryClient);
    if (!next || JSON.stringify(next) === JSON.stringify(preferences)) return;
    preferences = next;
    requestRefresh();
  });
  const unsubscribeAppBadge = subscribeAppBadgeDelivery(input.serverId, () => {
    // Only the registration changes; the token and permission are untouched. Nothing is sent
    // before the saved preferences have loaded, because there is no token until then.
    if (input.client.getLastServerInfoMessage()?.features?.pushAppBadge !== true) return;
    try {
      updateDeliveryPreference();
    } catch {
      console.warn("[PushNotifications] Failed to update the app icon number");
    }
  });
  const stopSubscription = () => {
    if (stopped) return;
    stopped = true;
    refreshPending = false;
    releaseOwnership();
    clearTimeout(retryTimer);
    tokenListener.remove();
    unsubscribe();
    unwatch();
    unwatchEncryption();
    unsubscribeQueryCache();
    unsubscribeAppBadge();
  };
  const releaseOwnership = trackSubscription(input.serverId, stopSubscription);
  void refresh();
  return stopSubscription;
}

export async function revokeSubscription(input: RevokePushNotificationsInput): Promise<void> {
  // A mounted owner must not install a rotated token while removal awaits an
  // older token's acknowledgement. Fence remounts for the entire removal scope,
  // including overlapping removals, and allow an explicit later re-add.
  const serverId = input.serverId;
  inFlightRevocations.set(serverId, (inFlightRevocations.get(serverId) ?? 0) + 1);
  try {
    for (const stop of activeSubscriptions.get(serverId) ?? []) stop();
    await revokeStoredSubscription(input);
    await forgetPushKey(serverId).catch(() => {
      console.warn("[PushNotifications] Failed to remove the notification key");
    });
  } finally {
    const remaining = inFlightRevocations.get(serverId)! - 1;
    if (remaining > 0) inFlightRevocations.set(serverId, remaining);
    else inFlightRevocations.delete(serverId);
  }
}

async function revokeStoredSubscription(input: RevokePushNotificationsInput): Promise<void> {
  const key = storageKey(input.serverId);
  const token = await readValidatedString(AsyncStorage, key, ExpoPushTokenSchema);
  const pending = new Set(
    (await readValidatedJson(
      AsyncStorage,
      revocationsKey(input.serverId),
      PendingRevocationsSchema,
    )) ?? [],
  );
  if (token) pending.add(token);
  if (
    input.client?.isConnected &&
    input.client.getLastServerInfoMessage()?.features?.pushTokenRevocation === true
  ) {
    for (const previous of pending) {
      try {
        await input.client.unregisterPushToken(previous);
        pending.delete(previous);
      } catch {
        console.warn("[PushNotifications] Failed to revoke push token");
      }
    }
  }
  if (pending.size > MAX_PENDING_REVOCATIONS)
    throw new Error("Push token retirement capacity reached");
  await persistRevocations(input.serverId, pending);
  await AsyncStorage.removeItem(key);
}
