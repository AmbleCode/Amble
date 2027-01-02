// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

import { migrateAutomaticDownload } from "../features/amble-update-policy.js";
import type { AppReleaseChannel } from "../features/app-update-types.js";
import {
  coerceScreenAskPatch,
  DEFAULT_SCREEN_ASK_SETTINGS,
  ScreenAskSettingsSchema,
  type ScreenAskSettings,
} from "../features/screen-ask/settings.js";
import { DEFAULT_INTERFACE_ZOOM, isInterfaceZoomLevel } from "./interface-zoom.js";
import {
  defaultQuickAskShortcut,
  isQuickAskShortcut,
} from "../features/navigation/background/accelerator.js";

import {
  coerceDiscordPresencePatch,
  DEFAULT_DISCORD_PRESENCE_SETTINGS,
  discordPresenceAvailable,
  type DiscordPresenceSettings,
} from "../features/discord-presence/settings.js";

export type DesktopUpdateMode = "automatic" | "notify" | "off";

export interface DesktopSettings {
  releaseChannel: AppReleaseChannel;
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
    /** Off by default. Lets browser_* tools use a managed copy of the default browser's profile. */
    useRealProfile: boolean;
  };
  background: {
    /** Closing the window hides it in the tray; notifications keep arriving. */
    keepRunningWhenClosed: boolean;
    /** The global Quick Ask keys; null turns the shortcut off. */
    quickAskShortcut: string | null;
    /** The model a Quick Ask chat starts with; null is the new chat's usual model. */
    quickAskModel: QuickAskModel | null;
    /** Off by default: hold idle sleep while agents start or run. The display may still sleep. */
    keepAwakeWhileAgents: boolean;
  };
  screenAsk: ScreenAskSettings;
  discordPresence: DiscordPresenceSettings;
  interfaceZoom: number;
}

interface DesktopSettingsPatch {
  screenAsk?: Partial<ScreenAskSettings>;
  discordPresence?: Partial<DiscordPresenceSettings>;
  releaseChannel?: AppReleaseChannel;
  updates?: Partial<DesktopSettings["updates"]>;
  notifications?: Partial<DesktopSettings["notifications"]>;
  daemon?: Partial<DesktopSettings["daemon"]>;
  browser?: Partial<DesktopSettings["browser"]>;
  background?: Partial<DesktopSettings["background"]>;
  interfaceZoom?: number;
}

export interface DesktopSettingsStore {
  get(): Promise<DesktopSettings>;
  patch(patch: unknown): Promise<DesktopSettings>;
  migrateLegacyRendererSettings(legacySettings: unknown): Promise<DesktopSettings>;
  /** Called with the settings after each patch. */
  subscribe(listener: (settings: DesktopSettings) => void): () => void;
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
    quickAskShortcut: defaultQuickAskShortcut(),
    quickAskModel: null,
    keepAwakeWhileAgents: false,
  },
  screenAsk: DEFAULT_SCREEN_ASK_SETTINGS,
  discordPresence: DEFAULT_DISCORD_PRESENCE_SETTINGS,
  interfaceZoom: DEFAULT_INTERFACE_ZOOM,
};

const DESKTOP_SETTINGS_FILENAME = "desktop-settings.json";

interface StoredDesktopSettings extends DesktopSettings {
  [key: string]: unknown;
}

interface PersistedDesktopSettingsDocument {
  version: 1;
  settings: StoredDesktopSettings;
  migrations: {
    legacyRendererSettingsImported: boolean;
    daemonStopOnQuitDefaultApplied: boolean;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function coerceReleaseChannel(value: unknown): AppReleaseChannel | null {
  return value === "stable" || value === "beta" ? value : null;
}

function coerceUpdateMode(value: unknown): DesktopUpdateMode | null {
  return value === "automatic" || value === "notify" || value === "off" ? value : null;
}

function coerceBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

export interface QuickAskModel {
  provider: string;
  model: string;
  thinkingOptionId: string | null;
}

function parseQuickAskModel(raw: unknown): QuickAskModel | null {
  if (!isRecord(raw)) return null;
  const id = (value: unknown) =>
    typeof value === "string" && value.length > 0 && value.length <= 200 ? value : null;
  const provider = id(raw.provider);
  const model = id(raw.model);
  if (!provider || !model) return null;
  return { provider, model, thinkingOptionId: id(raw.thinkingOptionId) };
}

function parseBackgroundSettings(raw: unknown): StoredDesktopSettings["background"] {
  const rawBackground = isRecord(raw) ? raw : undefined;
  const keepRunningWhenClosed =
    coerceBoolean(rawBackground?.keepRunningWhenClosed) ??
    DEFAULT_DESKTOP_SETTINGS.background.keepRunningWhenClosed;
  const storedShortcut = rawBackground?.quickAskShortcut;
  const quickAskShortcut =
    storedShortcut === null || isQuickAskShortcut(storedShortcut)
      ? storedShortcut
      : DEFAULT_DESKTOP_SETTINGS.background.quickAskShortcut;
  const keepAwakeWhileAgents =
    coerceBoolean(rawBackground?.keepAwakeWhileAgents) ??
    DEFAULT_DESKTOP_SETTINGS.background.keepAwakeWhileAgents;
  return {
    ...rawBackground,
    keepRunningWhenClosed,
    quickAskShortcut,
    quickAskModel: parseQuickAskModel(rawBackground?.quickAskModel),
    keepAwakeWhileAgents,
  };
}

function parseStoredSettings(raw: unknown): StoredDesktopSettings {
  if (!isRecord(raw)) return buildDefaultSettings();
  const migratedUpdates = migrateAutomaticDownload(raw.updates);
  const rawUpdates = isRecord(migratedUpdates) ? migratedUpdates : undefined;
  const rawNotifications = isRecord(raw.notifications) ? raw.notifications : undefined;
  const rawDaemon = isRecord(raw.daemon) ? raw.daemon : undefined;
  const releaseChannel =
    coerceReleaseChannel(raw.releaseChannel) ?? DEFAULT_DESKTOP_SETTINGS.releaseChannel;
  const updateMode =
    (rawUpdates ? coerceUpdateMode(rawUpdates.mode) : null) ??
    DEFAULT_DESKTOP_SETTINGS.updates.mode;
  const playSound =
    (rawNotifications ? coerceBoolean(rawNotifications.playSound) : null) ??
    DEFAULT_DESKTOP_SETTINGS.notifications.playSound;
  const manageBuiltInDaemon =
    (rawDaemon ? coerceBoolean(rawDaemon.manageBuiltInDaemon) : null) ??
    DEFAULT_DESKTOP_SETTINGS.daemon.manageBuiltInDaemon;
  const keepRunningAfterQuit =
    (rawDaemon ? coerceBoolean(rawDaemon.keepRunningAfterQuit) : null) ??
    DEFAULT_DESKTOP_SETTINGS.daemon.keepRunningAfterQuit;

  const rawBrowser = isRecord(raw.browser) ? raw.browser : undefined;
  const useRealProfile =
    coerceBoolean(rawBrowser?.useRealProfile) ?? DEFAULT_DESKTOP_SETTINGS.browser.useRealProfile;
  return {
    ...raw,
    releaseChannel,
    browser: { ...rawBrowser, useRealProfile },
    background: parseBackgroundSettings(raw.background),
    screenAsk: ScreenAskSettingsSchema.parse(raw.screenAsk),
    discordPresence: {
      ...DEFAULT_DISCORD_PRESENCE_SETTINGS,
      ...coerceDiscordPresencePatch(raw.discordPresence),
    },
    interfaceZoom: isInterfaceZoomLevel(raw.interfaceZoom)
      ? raw.interfaceZoom
      : DEFAULT_DESKTOP_SETTINGS.interfaceZoom,
    updates: {
      ...rawUpdates,
      mode: updateMode,
    },
    notifications: {
      ...rawNotifications,
      playSound,
    },
    daemon: {
      ...rawDaemon,
      manageBuiltInDaemon,
      keepRunningAfterQuit,
    },
  };
}

function parseMigrations(raw: unknown): PersistedDesktopSettingsDocument["migrations"] {
  if (!isRecord(raw)) {
    return {
      legacyRendererSettingsImported: false,
      daemonStopOnQuitDefaultApplied: false,
    };
  }
  return {
    ...raw,
    legacyRendererSettingsImported: coerceBoolean(raw.legacyRendererSettingsImported) ?? false,
    daemonStopOnQuitDefaultApplied: coerceBoolean(raw.daemonStopOnQuitDefaultApplied) ?? false,
  };
}

function parsePersistedDocument(raw: unknown): PersistedDesktopSettingsDocument {
  if (!isRecord(raw)) return buildDefaultDocument();
  return {
    ...raw,
    version: 1,
    settings: parseStoredSettings(raw.settings),
    migrations: parseMigrations(raw.migrations),
  };
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error;
}

function buildDefaultSettings(): StoredDesktopSettings {
  return {
    releaseChannel: DEFAULT_DESKTOP_SETTINGS.releaseChannel,
    updates: { ...DEFAULT_DESKTOP_SETTINGS.updates },
    notifications: { ...DEFAULT_DESKTOP_SETTINGS.notifications },
    daemon: { ...DEFAULT_DESKTOP_SETTINGS.daemon },
    browser: { ...DEFAULT_DESKTOP_SETTINGS.browser },
    background: { ...DEFAULT_DESKTOP_SETTINGS.background },
    screenAsk: { ...DEFAULT_SCREEN_ASK_SETTINGS, excludedApps: [] },
    discordPresence: { ...DEFAULT_DISCORD_PRESENCE_SETTINGS },
    interfaceZoom: DEFAULT_DESKTOP_SETTINGS.interfaceZoom,
  };
}

function buildDefaultDocument(): PersistedDesktopSettingsDocument {
  return {
    version: 1,
    settings: buildDefaultSettings(),
    migrations: {
      legacyRendererSettingsImported: false,
      daemonStopOnQuitDefaultApplied: true,
    },
  };
}

function toDesktopSettings(stored: StoredDesktopSettings): DesktopSettings {
  return {
    releaseChannel: stored.releaseChannel,
    updates: { mode: stored.updates.mode },
    notifications: { playSound: stored.notifications.playSound },
    daemon: {
      manageBuiltInDaemon: stored.daemon.manageBuiltInDaemon,
      keepRunningAfterQuit: stored.daemon.keepRunningAfterQuit,
    },
    browser: { useRealProfile: stored.browser.useRealProfile },
    background: {
      keepRunningWhenClosed: stored.background.keepRunningWhenClosed,
      quickAskShortcut: stored.background.quickAskShortcut,
      quickAskModel: stored.background.quickAskModel,
      keepAwakeWhileAgents: stored.background.keepAwakeWhileAgents,
    },
    screenAsk: {
      enabled: stored.screenAsk.enabled,
      shortcut: stored.screenAsk.shortcut,
      excludedApps: [...stored.screenAsk.excludedApps],
      provider: stored.screenAsk.provider,
      model: stored.screenAsk.model,
      thinkingOptionId: stored.screenAsk.thinkingOptionId,
    },
    discordPresence: { ...stored.discordPresence },
    interfaceZoom: stored.interfaceZoom,
  };
}

function coerceBackgroundPatch(input: unknown): DesktopSettingsPatch["background"] | null {
  if (!isRecord(input)) return null;
  const patch: Partial<DesktopSettings["background"]> = {};
  const keepRunningWhenClosed = coerceBoolean(input.keepRunningWhenClosed);
  if (keepRunningWhenClosed !== null) patch.keepRunningWhenClosed = keepRunningWhenClosed;
  const shortcut = input.quickAskShortcut;
  if (shortcut === null || isQuickAskShortcut(shortcut)) patch.quickAskShortcut = shortcut;
  if (input.quickAskModel !== undefined) {
    const quickAskModel = parseQuickAskModel(input.quickAskModel);
    // Only null clears it: something unreadable changes nothing.
    if (quickAskModel || input.quickAskModel === null) patch.quickAskModel = quickAskModel;
  }
  const keepAwakeWhileAgents = coerceBoolean(input.keepAwakeWhileAgents);
  if (keepAwakeWhileAgents !== null) patch.keepAwakeWhileAgents = keepAwakeWhileAgents;
  return Object.keys(patch).length > 0 ? patch : null;
}

function coerceDesktopSettingsPatch(input: unknown): DesktopSettingsPatch {
  if (!isRecord(input)) {
    return {};
  }

  const patch: DesktopSettingsPatch = {};
  const releaseChannel = coerceReleaseChannel(input.releaseChannel);
  if (releaseChannel) {
    patch.releaseChannel = releaseChannel;
  }

  if (isRecord(input.updates)) {
    const mode = coerceUpdateMode(input.updates.mode);
    if (mode) {
      patch.updates = { mode };
    }
  }

  if (isRecord(input.notifications)) {
    const playSound = coerceBoolean(input.notifications.playSound);
    if (playSound !== null) {
      patch.notifications = { playSound };
    }
  }

  if (isRecord(input.daemon)) {
    const daemonPatch: Partial<DesktopSettings["daemon"]> = {};
    const manageBuiltInDaemon = coerceBoolean(input.daemon.manageBuiltInDaemon);
    if (manageBuiltInDaemon !== null) {
      daemonPatch.manageBuiltInDaemon = manageBuiltInDaemon;
    }
    const keepRunningAfterQuit = coerceBoolean(input.daemon.keepRunningAfterQuit);
    if (keepRunningAfterQuit !== null) {
      daemonPatch.keepRunningAfterQuit = keepRunningAfterQuit;
    }
    if (Object.keys(daemonPatch).length > 0) {
      patch.daemon = daemonPatch;
    }
  }

  if (isRecord(input.browser)) {
    const useRealProfile = coerceBoolean(input.browser.useRealProfile);
    if (useRealProfile !== null) {
      patch.browser = { useRealProfile };
    }
  }

  const background = coerceBackgroundPatch(input.background);
  if (background) {
    patch.background = background;
  }
  if (isRecord(input.screenAsk)) {
    const screenAsk = coerceScreenAskPatch(input.screenAsk);
    if (Object.keys(screenAsk).length > 0) patch.screenAsk = screenAsk;
  }

  if (discordPresenceAvailable) {
    const discordPresence = coerceDiscordPresencePatch(input.discordPresence);
    if (Object.keys(discordPresence).length > 0) patch.discordPresence = discordPresence;
  }

  if (isInterfaceZoomLevel(input.interfaceZoom)) {
    patch.interfaceZoom = input.interfaceZoom;
  }

  return patch;
}

function pickDesktopSettingsFromLegacyRendererSettings(
  legacySettings: unknown,
): DesktopSettingsPatch {
  if (!isRecord(legacySettings)) {
    return {};
  }

  const patch: DesktopSettingsPatch = {};
  const releaseChannel = coerceReleaseChannel(legacySettings.releaseChannel);
  if (releaseChannel) {
    patch.releaseChannel = releaseChannel;
  }

  const manageBuiltInDaemon = coerceBoolean(legacySettings.manageBuiltInDaemon);
  if (manageBuiltInDaemon !== null) {
    patch.daemon = { manageBuiltInDaemon };
  }

  return patch;
}

function mergeDesktopSettings(
  current: StoredDesktopSettings,
  patch: DesktopSettingsPatch,
): StoredDesktopSettings {
  return {
    ...current,
    releaseChannel: patch.releaseChannel ?? current.releaseChannel,
    updates: { ...current.updates, ...patch.updates },
    notifications: { ...current.notifications, ...patch.notifications },
    daemon: { ...current.daemon, ...patch.daemon },
    browser: { ...current.browser, ...patch.browser },
    background: { ...current.background, ...patch.background },
    screenAsk: { ...current.screenAsk, ...patch.screenAsk },
    discordPresence: { ...current.discordPresence, ...patch.discordPresence },
    interfaceZoom: patch.interfaceZoom ?? current.interfaceZoom,
  };
}

function hasLegacyRendererOwnedPatch(patch: DesktopSettingsPatch): boolean {
  return patch.releaseChannel !== undefined || patch.daemon?.manageBuiltInDaemon !== undefined;
}

function applyDaemonStopOnQuitDefault(
  document: PersistedDesktopSettingsDocument,
): PersistedDesktopSettingsDocument {
  return {
    ...document,
    settings: {
      ...document.settings,
      daemon: {
        ...document.settings.daemon,
        keepRunningAfterQuit: DEFAULT_DESKTOP_SETTINGS.daemon.keepRunningAfterQuit,
      },
    },
    migrations: { ...document.migrations, daemonStopOnQuitDefaultApplied: true },
  };
}

export function createDesktopSettingsStore({
  userDataPath,
}: {
  userDataPath: string;
}): DesktopSettingsStore {
  const filePath = path.join(userDataPath, DESKTOP_SETTINGS_FILENAME);
  let cachedDocument: PersistedDesktopSettingsDocument | null = null;
  let operationQueue: Promise<void> = Promise.resolve();

  const listeners = new Set<(settings: DesktopSettings) => void>();

  function enqueueOperation<T>(operation: () => Promise<T>): Promise<T> {
    const result = operationQueue.then(operation, operation);
    operationQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async function writeDocument(document: PersistedDesktopSettingsDocument): Promise<void> {
    await mkdir(userDataPath, { recursive: true });
    const tempFilePath = `${filePath}.tmp.${process.pid}.${randomUUID()}`;
    await writeFile(tempFilePath, `${JSON.stringify(document, null, 2)}\n`, "utf8");
    await rename(tempFilePath, filePath);
    cachedDocument = document;
  }

  async function loadDocumentUnlocked({
    recoverUnreadable = false,
  } = {}): Promise<PersistedDesktopSettingsDocument> {
    if (cachedDocument) {
      return cachedDocument;
    }

    let document: PersistedDesktopSettingsDocument;
    try {
      const raw = await readFile(filePath, "utf8");
      document = parsePersistedDocument(JSON.parse(raw));
    } catch (error) {
      if (!recoverUnreadable && (!isNodeError(error) || error.code !== "ENOENT")) {
        throw error;
      }
      const defaults = buildDefaultDocument();
      await writeDocument(defaults);
      return defaults;
    }

    if (!document.migrations.daemonStopOnQuitDefaultApplied) {
      const migrated = applyDaemonStopOnQuitDefault(document);
      await writeDocument(migrated);
      return migrated;
    }

    cachedDocument = document;
    return document;
  }

  return {
    async get(): Promise<DesktopSettings> {
      const document = await enqueueOperation(() => loadDocumentUnlocked());
      return toDesktopSettings(document.settings);
    },

    async patch(patch: unknown): Promise<DesktopSettings> {
      return enqueueOperation(async () => {
        const current = await loadDocumentUnlocked();
        const coercedPatch = coerceDesktopSettingsPatch(patch);
        const next = mergeDesktopSettings(current.settings, coercedPatch);
        await writeDocument({
          ...current,
          settings: next,
          migrations: {
            ...current.migrations,
            legacyRendererSettingsImported:
              current.migrations.legacyRendererSettingsImported ||
              hasLegacyRendererOwnedPatch(coercedPatch),
          },
        });
        const settings = toDesktopSettings(next);
        for (const listener of listeners) listener(settings);
        return settings;
      });
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async migrateLegacyRendererSettings(legacySettings: unknown): Promise<DesktopSettings> {
      return enqueueOperation(async () => {
        const current = await loadDocumentUnlocked({ recoverUnreadable: true });
        if (current.migrations.legacyRendererSettingsImported) {
          return toDesktopSettings(current.settings);
        }

        const next = mergeDesktopSettings(
          current.settings,
          pickDesktopSettingsFromLegacyRendererSettings(legacySettings),
        );
        await writeDocument({
          ...current,
          settings: next,
          migrations: {
            ...current.migrations,
            legacyRendererSettingsImported: true,
          },
        });
        return toDesktopSettings(next);
      });
    },
  };
}
