// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getIsElectron } from "@/constants/platform";
import { invokeDesktopCommand } from "@/desktop/electron/invoke";
import {
  useDesktopIpcErrorReporter,
  useDesktopIpcQueryErrorToast,
} from "@/desktop/hooks/desktop-ipc-error";
import type { ReleaseChannel } from "@/hooks/use-settings";
import { i18n } from "@/i18n/i18next";

const DESKTOP_SETTINGS_QUERY_KEY = ["desktop-settings"] as const;

export type DesktopUpdateMode = "automatic" | "notify" | "off";

/** The choices desktop main accepts (features/screen-ask/settings.ts). */
export type ScreenAskShortcut =
  | "CommandOrControl+Shift+Space"
  | "CommandOrControl+Shift+1"
  | "Alt+Shift+Space";

export interface DesktopSettings {
  releaseChannel: ReleaseChannel;
  updates: {
    mode: DesktopUpdateMode;
  };
  notifications: {
    playSound: boolean;
  };
  daemon: {
    manageBuiltInDaemon: boolean;
    keepRunningAfterQuit: boolean;
  };
  browser: {
    useRealProfile: boolean;
  };
  background: {
    keepRunningWhenClosed: boolean;
    quickAskShortcut: string | null;
    quickAskModel: { provider: string; model: string; thinkingOptionId: string | null } | null;
    keepAwakeWhileAgents: boolean;
  };
  screenAsk: {
    enabled: boolean;
    shortcut: ScreenAskShortcut;
    excludedApps: string[];
    /** The model that answers, also chosen in the overlay; null until one is. */
    provider: string | null;
    model: string | null;
    thinkingOptionId: string | null;
  };
  interfaceZoom: number;
  discordPresence: { enabled: boolean; shareAgentCount: boolean };
  discordPresenceAvailable: boolean;
}

export interface DesktopSettingsPatch {
  releaseChannel?: ReleaseChannel;
  updates?: Partial<DesktopSettings["updates"]>;
  notifications?: Partial<DesktopSettings["notifications"]>;
  daemon?: Partial<DesktopSettings["daemon"]>;
  browser?: Partial<DesktopSettings["browser"]>;
  background?: Partial<DesktopSettings["background"]>;
  screenAsk?: Partial<DesktopSettings["screenAsk"]>;
  interfaceZoom?: number;
  discordPresence?: Partial<DesktopSettings["discordPresence"]>;
}

export const DEFAULT_DESKTOP_SETTINGS: DesktopSettings = {
  releaseChannel: "stable",
  updates: {
    // Default: download in the background and install automatically when ready.
    mode: "automatic",
  },
  notifications: {
    playSound: true,
  },
  daemon: {
    manageBuiltInDaemon: true,
    keepRunningAfterQuit: false,
  },
  browser: {
    useRealProfile: false,
  },
  background: {
    keepRunningWhenClosed: true,
    quickAskShortcut: null,
    quickAskModel: null,
    keepAwakeWhileAgents: false,
  },
  screenAsk: {
    enabled: false,
    shortcut: "CommandOrControl+Shift+Space",
    excludedApps: [],
    provider: null,
    model: null,
    thinkingOptionId: null,
  },
  interfaceZoom: 100,
  discordPresence: { enabled: false, shareAgentCount: false },
  discordPresenceAvailable: false,
};

export function useDesktopSettings(): {
  settings: DesktopSettings;
  isLoading: boolean;
  isSaving: boolean;
  error: unknown;
  updateSettings: (updates: DesktopSettingsPatch) => Promise<void>;
} {
  const queryClient = useQueryClient();
  const reportError = useDesktopIpcErrorReporter();
  const {
    data,
    isPending,
    error: loadError,
  } = useQuery<DesktopSettings, Error>({
    queryKey: DESKTOP_SETTINGS_QUERY_KEY,
    queryFn: loadDesktopSettings,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });
  useDesktopIpcQueryErrorToast({
    error: loadError,
    message: i18n.t("desktop.settings.loadFailed"),
    logLabel: "[DesktopSettings] Failed to load settings",
  });

  const { mutateAsync: saveDesktopSettings, isPending: isSaving } = useMutation<
    DesktopSettings,
    Error,
    DesktopSettingsPatch,
    DesktopSettingsMutationContext
  >({
    mutationFn: updatePersistedDesktopSettings,
    onMutate: (updates) => {
      const previous =
        queryClient.getQueryData<DesktopSettings>(DESKTOP_SETTINGS_QUERY_KEY) ??
        DEFAULT_DESKTOP_SETTINGS;
      queryClient.setQueryData<DesktopSettings>(
        DESKTOP_SETTINGS_QUERY_KEY,
        mergeDesktopSettings(previous, updates),
      );
      return { previous };
    },
    onSuccess: (persisted) => {
      queryClient.setQueryData<DesktopSettings>(DESKTOP_SETTINGS_QUERY_KEY, persisted);
    },
    onError: (saveError, _updates, context) => {
      if (context) {
        queryClient.setQueryData<DesktopSettings>(DESKTOP_SETTINGS_QUERY_KEY, context.previous);
      }
      reportError({
        error: saveError,
        message: i18n.t("desktop.settings.saveFailed"),
        logLabel: "[DesktopSettings] Failed to save settings",
      });
    },
  });

  const updateSettings = useCallback(
    async (updates: DesktopSettingsPatch) => {
      if (!getIsElectron()) {
        return;
      }

      await saveDesktopSettings(updates);
    },
    [saveDesktopSettings],
  );

  return {
    settings: data ?? DEFAULT_DESKTOP_SETTINGS,
    isLoading: isPending,
    isSaving,
    error: loadError ?? null,
    updateSettings,
  };
}

interface DesktopSettingsMutationContext {
  previous: DesktopSettings;
}

export async function loadDesktopSettings(): Promise<DesktopSettings> {
  if (!getIsElectron()) {
    return DEFAULT_DESKTOP_SETTINGS;
  }
  return parseDesktopSettings(await invokeDesktopCommand<unknown>("get_desktop_settings"));
}

export async function updatePersistedDesktopSettings(
  updates: DesktopSettingsPatch,
): Promise<DesktopSettings> {
  if (!getIsElectron()) {
    return DEFAULT_DESKTOP_SETTINGS;
  }
  return parseDesktopSettings(
    await invokeDesktopCommand<unknown>("patch_desktop_settings", normalizePatch(updates)),
  );
}

export async function migrateLegacyDesktopSettings(input: {
  manageBuiltInDaemon?: boolean;
  releaseChannel?: ReleaseChannel;
}): Promise<void> {
  if (!getIsElectron()) {
    return;
  }
  await invokeDesktopCommand("migrate_legacy_desktop_settings", input);
}

function parseUpdateMode(value: unknown): DesktopUpdateMode {
  if (value === "automatic" || value === "notify" || value === "off") {
    return value;
  }
  return DEFAULT_DESKTOP_SETTINGS.updates.mode;
}

function parseQuickAskModel(raw: unknown): DesktopSettings["background"]["quickAskModel"] {
  if (!isRecord(raw)) return null;
  const { provider, model, thinkingOptionId } = raw;
  if (typeof provider !== "string" || typeof model !== "string" || !provider || !model) return null;
  return {
    provider,
    model,
    thinkingOptionId: typeof thinkingOptionId === "string" ? thinkingOptionId : null,
  };
}

function parseBackground(raw: unknown): DesktopSettings["background"] {
  const background = isRecord(raw) ? raw : {};
  return {
    keepRunningWhenClosed:
      typeof background.keepRunningWhenClosed === "boolean"
        ? background.keepRunningWhenClosed
        : DEFAULT_DESKTOP_SETTINGS.background.keepRunningWhenClosed,
    quickAskShortcut:
      typeof background.quickAskShortcut === "string"
        ? background.quickAskShortcut
        : DEFAULT_DESKTOP_SETTINGS.background.quickAskShortcut,
    quickAskModel: parseQuickAskModel(background.quickAskModel),
    keepAwakeWhileAgents:
      typeof background.keepAwakeWhileAgents === "boolean"
        ? background.keepAwakeWhileAgents
        : DEFAULT_DESKTOP_SETTINGS.background.keepAwakeWhileAgents,
  };
}

function parseDesktopSettings(raw: unknown): DesktopSettings {
  const record = isRecord(raw) ? raw : {};
  const updates = isRecord(record.updates) ? record.updates : {};
  const notifications = isRecord(record.notifications) ? record.notifications : {};
  const daemon = isRecord(record.daemon) ? record.daemon : {};
  const browser = isRecord(record.browser) ? record.browser : {};
  const background = parseBackground(record.background);
  const screenAsk = isRecord(record.screenAsk) ? record.screenAsk : {};
  const discordPresence = isRecord(record.discordPresence) ? record.discordPresence : {};

  return {
    releaseChannel: record.releaseChannel === "beta" ? "beta" : "stable",
    updates: {
      mode: parseUpdateMode(updates.mode),
    },
    notifications: {
      playSound:
        typeof notifications.playSound === "boolean"
          ? notifications.playSound
          : DEFAULT_DESKTOP_SETTINGS.notifications.playSound,
    },
    daemon: {
      manageBuiltInDaemon:
        typeof daemon.manageBuiltInDaemon === "boolean"
          ? daemon.manageBuiltInDaemon
          : DEFAULT_DESKTOP_SETTINGS.daemon.manageBuiltInDaemon,
      keepRunningAfterQuit:
        typeof daemon.keepRunningAfterQuit === "boolean"
          ? daemon.keepRunningAfterQuit
          : DEFAULT_DESKTOP_SETTINGS.daemon.keepRunningAfterQuit,
    },
    browser: {
      useRealProfile:
        typeof browser.useRealProfile === "boolean"
          ? browser.useRealProfile
          : DEFAULT_DESKTOP_SETTINGS.browser.useRealProfile,
    },
    background,
    screenAsk: parseScreenAsk(screenAsk),
    discordPresence: {
      enabled: discordPresence.enabled === true,
      shareAgentCount: discordPresence.shareAgentCount === true,
    },
    discordPresenceAvailable: record.discordPresenceAvailable === true,
    interfaceZoom:
      typeof record.interfaceZoom === "number"
        ? record.interfaceZoom
        : DEFAULT_DESKTOP_SETTINGS.interfaceZoom,
  };
}

function parseScreenAsk(raw: Record<string, unknown>): DesktopSettings["screenAsk"] {
  const fallback = DEFAULT_DESKTOP_SETTINGS.screenAsk;
  const shortcut =
    raw.shortcut === "CommandOrControl+Shift+1" || raw.shortcut === "Alt+Shift+Space"
      ? raw.shortcut
      : fallback.shortcut;
  return {
    enabled: raw.enabled === true,
    shortcut,
    excludedApps: Array.isArray(raw.excludedApps)
      ? raw.excludedApps.filter((name): name is string => typeof name === "string")
      : fallback.excludedApps,
    provider: typeof raw.provider === "string" ? raw.provider : null,
    model: typeof raw.model === "string" ? raw.model : null,
    thinkingOptionId: typeof raw.thinkingOptionId === "string" ? raw.thinkingOptionId : null,
  };
}

export function mergeDesktopSettings(
  current: DesktopSettings,
  updates: DesktopSettingsPatch,
): DesktopSettings {
  return {
    releaseChannel: updates.releaseChannel ?? current.releaseChannel,
    updates: {
      ...current.updates,
      ...updates.updates,
    },
    notifications: {
      ...current.notifications,
      ...updates.notifications,
    },
    daemon: {
      ...current.daemon,
      ...updates.daemon,
    },
    browser: {
      ...current.browser,
      ...updates.browser,
    },
    background: {
      ...current.background,
      ...updates.background,
    },
    screenAsk: {
      ...current.screenAsk,
      ...updates.screenAsk,
    },
    interfaceZoom: updates.interfaceZoom ?? current.interfaceZoom,
    discordPresence: { ...current.discordPresence, ...updates.discordPresence },
    discordPresenceAvailable: current.discordPresenceAvailable,
  };
}

function normalizePatch(updates: DesktopSettingsPatch): Record<string, unknown> {
  return {
    ...(updates.releaseChannel ? { releaseChannel: updates.releaseChannel } : {}),
    ...(updates.updates ? { updates: updates.updates } : {}),
    ...(updates.notifications ? { notifications: updates.notifications } : {}),
    ...(updates.daemon ? { daemon: updates.daemon } : {}),
    ...(updates.browser ? { browser: updates.browser } : {}),
    ...(updates.background ? { background: updates.background } : {}),
    ...(updates.screenAsk ? { screenAsk: updates.screenAsk } : {}),
    ...(updates.discordPresence ? { discordPresence: updates.discordPresence } : {}),
    ...(updates.interfaceZoom !== undefined ? { interfaceZoom: updates.interfaceZoom } : {}),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
