// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { startDirectoryDiagnostics } from "./features/directory-diagnostics.js";
// Modified by Amble: use Amble in product-facing text; retain compatibility identifiers.
import { protectConsoleStreams } from "./diagnostics/console-streams.js";
protectConsoleStreams();

process.emitWarning = (() => {}) as typeof process.emitWarning;

import log from "electron-log/main";
import { loadFeatures, loadManagerPeerEnrollment, type Features } from "./lazy-features.js";
import { applyRemotePlayoutDelay } from "./features/remote-desktop/stream-relay/playout-delay.js";
import type { ManagerPeerEnrollmentHandle } from "./features/manager-suite/manager-peer-enrollment/index.js";

import { inheritLoginShellEnv } from "./login-shell-env.js";
import {
  desktopHostDistribution,
  configureMacStoreHostHome,
  PersistentFolderGrants,
  registerRecipientConsentIpc,
} from "./features/host-presence/mac-app-store/index.js";

import { createBrowserProfileCatalog } from "./features/browser-profile-catalog.js";
import path from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { hostname } from "node:os";
import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import {
  app,
  autoUpdater as electronAutoUpdater,
  BrowserWindow,
  ClipboardItem,
  clipboard,
  dialog,
  Menu,
  ipcMain,
  nativeImage,
  net,
  powerSaveBlocker,
  protocol,
  safeStorage,
  screen,
  session,
  shell,
  webContents,
} from "electron";
import {
  APP_WINDOW_PERMISSION_NEEDS,
  extractOrigin,
  installAppSessionPermissions,
  resolveAppTrustedOrigin,
} from "./features/session-permissions.js";
import { refreshStaleCliInstall } from "./features/host-presence/cli-command-repair/index.js";
import {
  createScheduleKeepAwake,
  readLocalScheduleSummaries,
} from "./features/events-and-schedules/schedule-keep-awake/index.js";
import { migrateLegacyLoginItem } from "./features/navigation/open-on-startup/index.js";
import {
  BROWSER_ASK_EVENT,
  buildBrowserAskMenuItems,
} from "./features/browser-access/browser-ask/index.js";
import { registerElevatedInputIpc } from "./features/remote-desktop/elevated-input/ipc.js";
import {
  createDesktopElevatedDeviceKeyStore,
  createDesktopElevatedServicePins,
} from "./features/remote-desktop/elevated-input/device-key-store.js";
import { registerElevatedViewerIpc } from "./features/remote-desktop/elevated-input/viewer-ipc.js";
import { createDesktopAttachmentManager } from "./features/attachments.js";
import { parsePassthroughCliArgsFromArgv, runPassthroughCli } from "./daemon/cli/passthrough.js";
import {
  applyDesktopWindowChromeMode,
  registerWindowManager,
  getMainWindowChromeOptions,
  getWindowBackgroundColor,
  resolveSystemWindowTheme,
  resolveWindowBounds,
  setupWindowResizeEvents,
  setupWindowStatePersistence,
  setupDefaultContextMenu,
  setupDragDropPrevention,
  setupFrameNavigationPrevention,
  buildStandardContextMenuItems,
} from "./window/window-manager.js";
import { setupCompositorWatchdog } from "./window/compositor-watchdog/index.js";
import {
  createDesktopRecoveryRuntime,
  resolveDesktopLogDirectory,
} from "./features/safety/renderer-recovery/index.js";
import {
  isTrustedAppIpc,
  isTrustedAppWindow as hasTrustedAppWindow,
  requireTrustedAppIpc,
} from "./window/trusted-app.js";
import {
  startHostLockStateReporting,
  stopHostLockStateReporting,
} from "./features/host-presence/lock-state/index.js";
import { showWindowWhenReady } from "./window/show-when-ready.js";
import { resolveDesktopWindowChromeMode, windowChromeModeArgument } from "./window/chrome.js";
import { registerDialogHandlers, showExternalProtocolPrompt } from "./features/dialogs.js";
import { createExternalProtocolPolicy } from "./features/external-protocol-policy.js";
import { createExternalUrlOpener } from "./features/opener.js";
import { createBrowserCaptureService } from "./features/browser-capture.js";
import { registerEditorTargetHandlers } from "./features/app-development/editor-targets/ipc.js";
import { resolveAppIconPath } from "./features/stamped-icon.js";
import { startPostWindowServices } from "./post-window-services.js";
import { registerDetachedPanels } from "./features/navigation/detached-panels/index.js";
import {
  createDesktopBackground,
  type DesktopBackground,
} from "./features/navigation/background/index.js";
import { createPoppedOutWindowStore } from "./features/navigation/background/popped-out-windows.js";
import { registerDesktopPetOverlay } from "./features/agent-session/pet-overlay/index.js";
import { installWebsitePermissions } from "./features/browser-access/website-permissions/index.js";
import {
  parseInvitationDeepLink,
  parseInvitationDeepLinkFromArgv,
} from "./invitation-deep-link.js";
import { takeTestPairLink } from "./test-pair-link.js";
import {
  BROWSER_NEW_TAB_REQUEST_EVENT,
  buildBrowserPopupWebPreferences,
  getPaseoBrowserIdForWebContents,
  getAmbleBrowserWebContentsForHostWindow,
  getAmbleBrowserWebviewRegistry,
  listRegisteredAmbleBrowserIds,
  isAmbleBrowserWebviewAttach,
  prepareAmbleBrowserWebContents,
  PendingBrowserWindowOpenRequests,
  registerBrowserWebviewNavigationGuards,
  unregisterAmbleBrowserFromHost,
  registerAttachedPaseoBrowser,
  setWorkspaceActiveAmbleBrowserId,
  unregisterAmbleBrowserHost,
} from "./features/browser-access/browser-webviews/index.js";
import {
  readAttachedBrowserInput,
  type AttachedBrowserInput,
} from "./features/browser-access/browser-webviews/attached-registration.js";
import {
  buildBrowserLinkMenuItems,
  flushPendingBrowserLinks,
  installBrowserWindowOpenHandler,
  type BrowserLinkHost,
} from "./features/browser-access/browser-webviews/link-requests.js";
import { secureRendererResponse } from "./features/safety/renderer-security/index.js";
import { setupIsolatedFrames } from "./features/plugin-inventory/isolated-frame/electron.js";
import {
  bundledAddonsDirectory,
  configuredPluginFolder,
  createAddonRuntimeServer,
} from "./features/plugin-inventory/addon-runtime/index.js";
import { createAddonCapture } from "./features/plugin-inventory/addon-capture/index.js";
import {
  addonWebFrameSources,
  createAddonWebServer,
} from "./features/plugin-inventory/addon-web/index.js";
import {
  createAddonWebProfiles,
  type AddonWebProfiles,
} from "./features/plugin-inventory/addon-web/capabilities.js";
import { setupAddonWebGuests } from "./features/plugin-inventory/addon-web/electron.js";
import {
  clearPaseoBrowserProfile,
  deleteBrowserProfilePartitionDirectories,
  getLegacyAmbleBrowserProfileSession,
  getAmbleBrowserProfileSession,
  getPaseoBrowserProfileSessions,
  listBrowserPartitionDirectories,
  listRoutedBrowserProfilePartitions,
  listPaseoBrowserProfileGuests,
  pruneOrphanedBrowserProfilePartitions,
  readHostBrowserProxyPartitions,
  readLegacyAmbleBrowserIds,
} from "./features/browser-profile.js";
import {
  getBrowserPartition,
  isNamedBrowserProfileSlug,
  parseBrowserPartition,
  PASEO_BROWSER_PROFILE_PARTITION,
} from "./features/browser-partition.js";
import { parseOpenProjectPathFromArgv } from "./open-project-routing.js";
import {
  createDesktopWindowOwner,
  type DesktopWindowOwner,
  type OwnedDesktopWindow,
} from "./window/desktop-window-owner.js";
import { createOwnedWindowRegistry } from "./window/owned-window-registry.js";
import { clampWindowStateToWorkAreas, createWindowStateStore } from "./settings/window-state.js";
import {
  createQuitLifecycle,
  registerExternalQuitSignals,
  stopDesktopManagedDaemonOnQuitIfNeeded,
} from "./daemon/quit-lifecycle.js";
import {
  createSystemOutputMuteController,
  registerOutputMuteWindow,
} from "./features/output-mute/index.js";
import { runDesktopStartup } from "./desktop-startup.js";
import { BrowserKeyboard } from "./features/browser-access/browser-keyboard/index.js";
import {
  BROWSER_SIGN_IN_CHANNEL,
  handleBrowserGuestAccess,
  watchBrowserGuestAccess,
} from "./features/browser-access/browser-sign-in/index.js";
import type { AppReleaseChannel } from "./features/app-update-types.js";
import {
  buildInternalLinkRoute,
  parseInternalLink,
  type PaseoInternalLinkTarget,
} from "@getpaseo/protocol/internal-link";
import { InternalNavigationInbox, parseInternalLinkFromArgv } from "./agent-navigation.js";
import { applyProductEnvAliases } from "@getpaseo/server/product-env";
import { readLocalDaemonStatus } from "./daemon/local-status.js";
import { startDiscordPresence } from "./features/discord-presence/index.js";
import {
  appVersionArgument,
  configureDesktopStorage,
  resolveDesktopProductIdentity,
} from "./product-identity.js";
import { moveDesktopProfile } from "./profile-rename.js";
import { hasAccountReturnDeepLink, isAccountReturnDeepLink } from "./account-deep-link.js";
import { APP_PRIVILEGED_SCHEME, APP_SCHEME, createAppProtocolHandler } from "./app-scheme.js";

// Amble: AMBLE_*/LYRE_* daemon settings map onto the PASEO_* names the rest of this file reads.
applyProductEnvAliases();
// A launch that asks the window for something is never CLI passthrough.
const passthroughCliArgs =
  parseOpenProjectPathFromArgv({ argv: process.argv, isDefaultApp: process.defaultApp }) ||
  parseInternalLinkFromArgv(process.argv) ||
  parseInvitationDeepLinkFromArgv(process.argv) ||
  hasAccountReturnDeepLink(process.argv)
    ? null
    : parsePassthroughCliArgsFromArgv(process.argv);
// Electron console logs can write to stdout, which belongs to the CLI in passthrough mode.
log.transports.console.level = passthroughCliArgs === null ? "info" : false;
const hostDistribution = desktopHostDistribution();
const isMacStoreHost = hostDistribution.edition === "mac-app-store-host";
const resolvedIdentity = resolveDesktopProductIdentity({
  appDataPath: () => app.getPath("appData"),
  appNameOverride: isMacStoreHost ? undefined : process.env.PASEO_TEST_APP_NAME,
  userDataOverride: isMacStoreHost ? undefined : process.env.PASEO_ELECTRON_USER_DATA_DIR,
});
// The App Store build keeps its folder: saved folder permissions point into it by full path.
const profileMove =
  resolvedIdentity.previousUserDataPath && !isMacStoreHost
    ? moveDesktopProfile(resolvedIdentity.previousUserDataPath, resolvedIdentity.userDataPath)
    : null;
const productIdentity = {
  ...resolvedIdentity,
  userDataPath:
    profileMove?.userDataPath ??
    (isMacStoreHost ? resolvedIdentity.previousUserDataPath : null) ??
    resolvedIdentity.userDataPath,
};
const DEV_SERVER_URL = process.env.EXPO_DEV_URL ?? "http://localhost:8081";
const expectedAppUrl = app.isPackaged ? `${APP_SCHEME}://app` : DEV_SERVER_URL;
const isTrustedAppWindow = (sender: Electron.WebContents) =>
  hasTrustedAppWindow(sender, expectedAppUrl);
const isTrustedAppRequest = (event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent) =>
  isTrustedAppIpc(event, expectedAppUrl);
const requireAppRequest = (event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent) =>
  requireTrustedAppIpc(event, expectedAppUrl);
const profileOwnerWindows = new Set<number>();
/** App windows that are popped-out panels rather than a full Amble window. */
const poppedOutWindows = new Set<number>();
let desktopBackground: DesktopBackground | null = null;
// Amble: the feature modules below load one after another during Electron's start-up; see lazy-features.ts.
let features!: Features;
let featuresLoading: Promise<void> | null = null;
/** Starts loading the feature modules once; later callers share the same promise. */
function ensureFeatures(): Promise<void> {
  featuresLoading ??= (async () => {
    features = await loadFeatures();
  })();
  return featuresLoading;
}

/** Runs a task once the feature modules are loaded; tasks queued earlier run first. */
function whenFeaturesLoaded(task: () => void): void {
  void ensureFeatures().then(task);
}
let requireBrowserProfilesCaller!: ReturnType<
  Features["browserProfiles"]["createBrowserProfilesCallerGate"]
>;
// Set by initEarlyFeatures(), which runs before any window; the quit path checks features first.
let earlyFeaturesReady = false;
let browserProxy!: ReturnType<Features["browserProxy"]["createElectronBrowserProxyController"]>;
let profileGuestSwitches!: ReturnType<
  Features["browserProfiles"]["createBrowserProfileGuestSwitches"]
>;
let browserProfilesRuntime: Awaited<
  ReturnType<Features["browserProfiles"]["createDesktopBrowserProfilesRuntime"]>
> | null = null;
const PASEO_DEBUG = process.env.PASEO_DEBUG === "1";
const DISABLE_SINGLE_INSTANCE_LOCK = process.env.PASEO_DISABLE_SINGLE_INSTANCE_LOCK === "1";
const APP_NAME = productIdentity.appName;
const DESKTOP_WINDOW_CHROME_MODE = resolveDesktopWindowChromeMode({
  platform: process.platform,
  override: process.env.PASEO_DESKTOP_WINDOW_CONTROLS,
  isPackaged: app.isPackaged,
});
const UPDATE_QUIT_DEADLINE_MS = 5_000;
const pendingBrowserWindowOpenRequests = new PendingBrowserWindowOpenRequests();
const internalNavigationInbox = new InternalNavigationInbox<PaseoInternalLinkTarget>();
const desktopAttachments = createDesktopAttachmentManager();
const outputMute = createSystemOutputMuteController({ platform: process.platform });

// A second-instance launch can arrive before the packaged protocol handler,
// IPC handlers, and first window exist. Wait for full bootstrap, not just
// app.whenReady(), before delivering navigation to the renderer.
let resolveBootstrapComplete: () => void;
const bootstrapComplete = new Promise<void>((resolve) => {
  resolveBootstrapComplete = resolve;
});
let bootstrapIsComplete = false;

app.setName(APP_NAME);
app.setAboutPanelOptions({ applicationName: productIdentity.displayName });
configureDesktopStorage(app, productIdentity.userDataPath);
configureMacStoreHostHome();
const folderGrants = isMacStoreHost
  ? new PersistentFolderGrants({
      home: path.join(productIdentity.userDataPath, "host"),
      startAccessing: (bookmark) => {
        const stop = app.startAccessingSecurityScopedResource(bookmark);
        return () => {
          stop();
        };
      },
      onUnavailable: () => log.warn("MAC_APP_STORE_FOLDER_RESELECT_REQUIRED"),
    })
  : null;
log.info("[desktop] app startup", {
  version: app.getVersion(),
  platform: process.platform,
  arch: process.arch,
  isPackaged: app.isPackaged,
});

function readActiveBrowserInput(
  input: unknown,
): { serverId: string; workspaceId: string; browserId: string | null } | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return null;
  }
  const record = input as Record<string, unknown>;
  if (typeof record.serverId !== "string" || record.serverId.trim().length === 0) {
    return null;
  }
  if (typeof record.workspaceId !== "string" || record.workspaceId.trim().length === 0) {
    return null;
  }
  const browserId = typeof record.browserId === "string" ? record.browserId.trim() : null;
  return {
    serverId: record.serverId.trim(),
    workspaceId: record.workspaceId.trim(),
    browserId: browserId || null,
  };
}

const browserKeyboard = new BrowserKeyboard(getAmbleBrowserWebviewRegistry());
browserKeyboard.registerIpc(isTrustedAppRequest);

function showBrowserWebviewContextMenu(
  win: BrowserWindow,
  contents: Electron.WebContents,
  params: Electron.ContextMenuParams,
  links: { sourceContents: Electron.WebContents; host: BrowserLinkHost },
): void {
  const linkItems = buildBrowserLinkMenuItems({
    linkUrl: params.linkURL,
    sourceContents: links.sourceContents,
    host: links.host,
    openExternal: (url) => void shell.openExternal(url),
    copy: (text) => clipboard.writeText(text),
  });
  // Only a page in one of the app's own browser tabs has a message box to send it to.
  const askBrowserId = getPaseoBrowserIdForWebContents(contents);
  const askItems = askBrowserId
    ? [
        ...buildBrowserAskMenuItems({
          click: params,
          page: { browserId: askBrowserId, url: contents.getURL(), title: contents.getTitle() },
          send: (ask) => win.webContents.send(BROWSER_ASK_EVENT, ask),
        }),
        { type: "separator" as const },
      ]
    : [];
  const menu = Menu.buildFromTemplate([
    ...askItems,
    ...buildStandardContextMenuItems(contents, params, { linkItems }),
    ...(app.isPackaged
      ? []
      : [
          { type: "separator" as const },
          {
            label: "Inspect Element",
            click: () => {
              log.info("[browser-devtools] inspect-element.request", {
                webContentsId: contents.id,
                browserId: getPaseoBrowserIdForWebContents(contents),
                x: params.x,
                y: params.y,
                isDevToolsOpened: contents.isDevToolsOpened(),
              });
              contents.openDevTools({ mode: "detach" });
              contents.inspectElement(params.x, params.y);
              log.info("[browser-devtools] inspect-element.done", {
                webContentsId: contents.id,
                isDevToolsOpened: contents.isDevToolsOpened(),
              });
            },
          },
        ]),
  ]);
  menu.popup({ window: win });
}

function getBrowserPopupWindowOptions(
  mainWindow: BrowserWindow,
  openerSession: Electron.Session,
): Electron.BrowserWindowConstructorOptions {
  return {
    parent: mainWindow,
    show: true,
    autoHideMenuBar: true,
    webPreferences: buildBrowserPopupWebPreferences(openerSession),
  };
}
const browserLinkHost = {
  sessions: {
    profileForSession: (guestSession: object) =>
      browserProfilesRuntime?.profileForSession(guestSession as Electron.Session),
    defaultSession: () => getAmbleBrowserProfileSession(session),
    isProxiedSession: (guestSession: object) => browserProxy.manager.isProxiedSession(guestSession),
  },
  pending: pendingBrowserWindowOpenRequests,
};

function browserLinkHostForWindow(
  mainWindow: BrowserWindow,
  sourceContents: Electron.WebContents,
): BrowserLinkHost {
  const host: BrowserLinkHost = {
    ...browserLinkHost,
    getBrowserId: getPaseoBrowserIdForWebContents,
    send: (payload) => mainWindow.webContents.send(BROWSER_NEW_TAB_REQUEST_EVENT, payload),
    popupOptions: (openerSession) => getBrowserPopupWindowOptions(mainWindow, openerSession),
    preparePopup: (popupWindow) => {
      const popupContents = popupWindow.webContents;
      features.browserProxy.applyProxiedWebContentsPolicy(popupContents, browserProxy.manager);
      registerBrowserWebviewNavigationGuards(popupContents);
      popupContents.on("context-menu", (_event, params) => {
        showBrowserWebviewContextMenu(popupWindow, popupContents, params, {
          sourceContents,
          host,
        });
      });
    },
  };
  return host;
}

// In dev mode, detect git worktrees and isolate each instance so multiple
// Electron windows can run side-by-side (separate userData = separate lock).
let devWorktreeName: string | null = null;
const forcedUserDataDir = process.env.PASEO_ELECTRON_USER_DATA_DIR?.trim();
if (forcedUserDataDir) {
  configureDesktopStorage(app, forcedUserDataDir);
  log.info("[dev-user-data] forced userData dir:", forcedUserDataDir);
} else if (!app.isPackaged) {
  try {
    const topLevel = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      encoding: "utf-8",
      timeout: 3000,
      windowsHide: true,
    }).trim();
    devWorktreeName = path.basename(topLevel);
    // Main checkout (e.g. "paseo") gets default userData — only worktrees diverge.
    const commonDir = path.resolve(
      topLevel,
      execFileSync("git", ["rev-parse", "--git-common-dir"], {
        cwd: topLevel,
        encoding: "utf-8",
        timeout: 3000,
        windowsHide: true,
      }).trim(),
    );
    const isWorktree = path.resolve(topLevel, ".git") !== commonDir;
    if (isWorktree) {
      configureDesktopStorage(
        app,
        resolveDesktopProductIdentity({
          appDataPath: app.getPath("appData"),
          appNameOverride: APP_NAME,
          worktreeName: devWorktreeName,
        }).userDataPath,
      );
      log.info("[worktree] isolated userData for worktree:", devWorktreeName);
    } else {
      devWorktreeName = null;
    }
  } catch {
    devWorktreeName = null;
  }
}

// Modified by Amble: initialize logging only after the final profile is selected.
log.initialize({ spyRendererConsole: true });
const desktopRecovery = createDesktopRecoveryRuntime({
  app,
  autoUpdater: electronAutoUpdater,
  dialog,
  ipcMain,
  allContents: () => webContents.getAllWebContents(),
  logDirectory: () => resolveDesktopLogDirectory(() => log.transports.file.getFile()),
  appVersion: app.getVersion(),
  isStoreBuild: isMacStoreHost,
  expectedAppUrl,
  isTrustedAppRequest,
  connectionTraceEnabled:
    process.env.LYRE_CONNECTION_TRACE === "1" ||
    process.env.EXPO_PUBLIC_LYRE_CONNECTION_TRACE === "1",
  log,
});
log.info("[desktop] app startup", {
  version: app.getVersion(),
  platform: process.platform,
  arch: process.arch,
  isPackaged: app.isPackaged,
  devWorktreeName,
});
if (profileMove && profileMove.outcome !== "already" && profileMove.outcome !== "fresh")
  log.info("[desktop] profile folder", {
    outcome: profileMove.outcome,
    files: profileMove.files,
    using: profileMove.userDataPath,
    error: profileMove.error,
  });

// Allow users to pass Chromium flags via PASEO_ELECTRON_FLAGS for debugging
// rendering issues (e.g. "--disable-gpu --ozone-platform=x11").
// Must run before app.whenReady().
const electronFlags = process.env.PASEO_ELECTRON_FLAGS?.trim();
if (electronFlags) {
  for (const token of electronFlags.split(/\s+/)) {
    const [key, ...rest] = token.replace(/^--/, "").split("=");
    app.commandLine.appendSwitch(key, rest.join("=") || undefined);
  }
  log.info("[electron-flags]", electronFlags);
}
applyRemotePlayoutDelay(app.commandLine, process.env);

if (process.platform === "linux") {
  // Keep the desktop/dock identity independent of the wrapped Electron filename.
  app.setDesktopName("amble-desktop.desktop");
  if (!app.commandLine.hasSwitch("class")) app.commandLine.appendSwitch("class", "Lyre Foundation");
  log.info("[linux-sandbox]", {
    enabled: !app.commandLine.hasSwitch("no-sandbox"),
    reason:
      process.env.LYRE_DESKTOP_SANDBOX_REASON ??
      process.env.PASEO_DESKTOP_SANDBOX_REASON ??
      "Chromium default",
  });
}

const APP_TRUSTED_ORIGIN = resolveAppTrustedOrigin({
  isPackaged: app.isPackaged,
  appScheme: APP_SCHEME,
  devServerUrl: DEV_SERVER_URL,
});
const externalProtocolPolicy = createExternalProtocolPolicy({
  userDataPath: app.getPath("userData"),
  prompt: showExternalProtocolPrompt,
  onStorageError: (error) => {
    log.warn("[external-protocol] failed to read or persist allowed protocols", error);
  },
});
const externalUrlOpener = createExternalUrlOpener({
  openExternal: shell.openExternal,
  openInternal: (target, options) =>
    desktopWindowOwner.openOrFocusNavigation(target, {
      // A popped-out panel keeps what it shows; the link opens in a main window.
      preferredWindow:
        options?.parentWindow && !poppedOutWindows.has(options.parentWindow.webContents.id)
          ? ownedDesktopWindow(options.parentWindow)
          : null,
    }),
  policy: externalProtocolPolicy,
  trustedOrigin: APP_TRUSTED_ORIGIN,
});

let pendingOpenProjectPath = parseOpenProjectPathFromArgv({
  argv: process.argv,
  isDefaultApp: process.defaultApp,
});
let pendingInternalNavigation = parseInternalLinkFromArgv(process.argv);
// A relay link launched the app (cold start). Delivered to the renderer once the
// first window exists, so the existing enrollment listener owns it.
let pendingInvitationLink =
  parseInvitationDeepLinkFromArgv(process.argv) ?? takeTestPairLink(process.env);
// The sign-in browser page hands back through the app scheme once the provider
// completes, so a finished sign-in raises Amble instead of leaving the
// user in a browser tab.
let pendingAccountReturn = hasAccountReturnDeepLink(process.argv);

// Each window pulls its own pending open-project path on mount, keyed by
// webContents id, so deep-linked windows (second-instance launches, the
// in-app "Open in new window" action) land on the right project without
// racing a global.
let desktopWindowOwner: DesktopWindowOwner<PaseoInternalLinkTarget>;

if (PASEO_DEBUG) {
  log.info("[open-project] argv:", process.argv);
  log.info("[open-project] isDefaultApp:", process.defaultApp);
  log.info("[open-project] pendingOpenProjectPath:", pendingOpenProjectPath);
}

// The renderer pulls the pending path on mount via IPC — this avoids
// a race where the push event arrives before React registers its listener.
ipcMain.handle("paseo:get-pending-open-project", (event) => {
  requireAppRequest(event);
  const webContentsId = event.sender.id;
  const result = desktopWindowOwner.takePendingProject(webContentsId);
  log.info("[open-project] renderer requested pending path:", {
    webContentsId,
    pendingPath: result,
  });
  return result;
});

ipcMain.handle("paseo:agent-navigation:ready", (event) => {
  requireAppRequest(event);
  return internalNavigationInbox.windowReady(event.sender.id);
});

// Amble's browser-profile catalog (chain step 103). Amble's profiles runtime still owns the
// browser sessions; replacing it with this catalog is the browser-profiles follow-up.
const profileCatalog = createBrowserProfileCatalog(app.getPath("userData"));
let startupProfilePrune: Promise<void> = Promise.resolve();
ipcMain.handle("paseo:browser:list-profiles", () => profileCatalog.list());
ipcMain.handle("paseo:browser:create-profile", async (_event, input: unknown) => {
  await startupProfilePrune;
  return profileCatalog.create(input);
});
ipcMain.handle("paseo:browser:rename-profile", (_event, input: unknown) =>
  profileCatalog.rename(input),
);
ipcMain.handle("paseo:browser:remove-profile", async (_event, input: unknown) => {
  const slug =
    typeof input === "object" && input !== null && !Array.isArray(input)
      ? (input as { slug?: unknown }).slug
      : undefined;
  if (typeof slug !== "string") {
    return { ok: false, code: "invalid" } as const;
  }
  if (slug === "default") {
    return { ok: false, code: "reserved" } as const;
  }
  if (!isNamedBrowserProfileSlug(slug)) {
    return { ok: false, code: "invalid" } as const;
  }
  const removed = await profileCatalog.remove({ slug });
  if (!removed.ok) {
    return removed;
  }
  const userData = app.getPath("userData");
  // The profile's sessions on the local route and on every host route.
  const profileSessions = getPaseoBrowserProfileSessions(
    session,
    await listBrowserPartitionDirectories(userData),
    { slug, hostPartitions: browserProxy.manager.listKnownPartitions() },
  );
  browserProxy.manager.releaseProfile(slug);
  const openGuests = listPaseoBrowserProfileGuests({
    profileSessions,
    webContents: webContents.getAllWebContents(),
  });
  for (const guest of openGuests) {
    getAmbleBrowserWebviewRegistry().unregisterWebContents(guest.id);
    try {
      guest.close({ waitForBeforeUnload: false });
    } catch (error) {
      log.warn("[browser-profile] failed to close guest on profile removal", {
        slug,
        webContentsId: guest.id,
        error,
      });
    }
  }
  try {
    await clearPaseoBrowserProfile({
      profileSessions,
      listGuests: () => [],
      logReloadError: () => {},
    });
    for (const profileSession of profileSessions) {
      profileSession.flushStorageData();
    }
  } catch (error) {
    log.warn("[browser-profile] failed to clear session before deleting partition", {
      slug,
      error,
    });
  }
  try {
    await deleteBrowserProfilePartitionDirectories(userData, slug);
  } catch (error) {
    log.warn("[browser-profile] failed to delete profile partition directory", {
      slug,
      error,
    });
  }
  return { ok: true } as const;
});

// Cold-start relay links and any link that arrived while every window was
// closing. The renderer pulls this on mount so the event is never dropped.
ipcMain.handle("paseo:invitation-link:ready", (event) => {
  requireAppRequest(event);
  const link = pendingInvitationLink;
  pendingInvitationLink = null;
  return link;
});

function registerBrowserGuest(
  event: Electron.IpcMainInvokeEvent,
  input: AttachedBrowserInput,
): void {
  const privateProfile = features.clientPreview.privatePreviewProfile(
    event.sender.id,
    input.browserId,
    input.webContentsId,
  );
  if (!privateProfile && input.workspaceId.length === 0)
    throw new Error("Workspace browser requires a workspace");
  const registered = registerAttachedPaseoBrowser({
    ...input,
    sender: event.sender,
    profileSession:
      privateProfile ??
      (() => {
        const guest = webContents.fromId(input.webContentsId);
        if (!guest) throw new Error("BROWSER_PROFILE_UNAVAILABLE");
        const profile = browserProfilesRuntime?.profileForSession(guest.session);
        if (profile) return session.fromPartition(profile.partition);
        if (!browserProfilesRuntime && guest.session === getAmbleBrowserProfileSession(session))
          return guest.session;
        // A named profile from the app's profile list, which names its partition.
        if (
          input.partition &&
          parseBrowserPartition(input.partition)?.route === "local" &&
          guest.session === session.fromPartition(input.partition)
        )
          return guest.session;
        // A tab routed through another computer has that computer's own proxied session.
        if (browserProxy.manager.isProxiedSessionForServer(guest.session, input.serverId))
          return guest.session;
        throw new Error("BROWSER_PROFILE_UNAVAILABLE");
      })(),
    isAllowedSession: (candidate) =>
      browserProxy.manager.isProxiedSessionForServer(candidate, input.serverId),
    findWebContents: (webContentsId) => webContents.fromId(webContentsId) ?? null,
  });
  if (!registered) {
    throw new Error("Attached browser registration was rejected");
  }
  const guest = webContents.fromId(input.webContentsId);
  if (!guest) {
    throw new Error("Attached browser guest disappeared after registration");
  }
  browserKeyboard.attach({ contents: guest, hostContents: event.sender });
  if (!privateProfile) {
    let lastInteractionAt = 0;
    const interaction = () => {
      const now = Date.now();
      if (now - lastInteractionAt < 500) return;
      lastInteractionAt = now;
      if (!event.sender.isDestroyed())
        event.sender.send("paseo:browser:user-interaction", {
          browserId: input.browserId,
          workspaceId: input.workspaceId,
        });
    };
    const onKey = (_event: Electron.Event, key: Electron.Input) => {
      if (key.type === "keyDown") interaction();
    };
    const onMouse = (_event: Electron.Event, mouse: Electron.MouseInputEvent) => {
      if (["mouseDown", "mouseWheel", "mouseMove"].includes(mouse.type)) interaction();
    };
    guest.on("before-input-event", onKey);
    guest.on("before-mouse-event", onMouse);
    guest.once("destroyed", () => {
      guest.off("before-input-event", onKey);
      guest.off("before-mouse-event", onMouse);
    });
  }
  log.info("[browser-webview] registered", {
    browserId: input.browserId,
    webContentsId: input.webContentsId,
    registeredBrowserIds: listRegisteredAmbleBrowserIds(),
  });
  flushPendingBrowserLinks({
    guest,
    browserId: input.browserId,
    host: browserLinkHost,
    send: (payload) => event.sender.send(BROWSER_NEW_TAB_REQUEST_EVENT, payload),
  });
}

ipcMain.handle("paseo:browser:register-attached", (event, rawInput: unknown) => {
  requireAppRequest(event);
  const input = readAttachedBrowserInput(rawInput);
  if (!input) throw new Error("Invalid attached browser registration");
  registerBrowserGuest(event, input);
});

ipcMain.handle("paseo:browser:unregister-workspace-browser", async (event, browserId: unknown) => {
  requireAppRequest(event);
  if (typeof browserId === "string" && browserId.trim().length > 0) {
    const normalizedBrowserId = browserId.trim();
    profileGuestSwitches.forgetBrowser(event.sender.id, normalizedBrowserId);
    const hasOtherHost = getAmbleBrowserWebviewRegistry().hasBrowserInOtherHostWindow(
      event.sender.id,
      normalizedBrowserId,
    );
    unregisterAmbleBrowserFromHost(event.sender.id, normalizedBrowserId);
    // COMPAT(browserProfile): added in v0.1.108; remove after 2027-01-15.
    const legacyProfile = hasOtherHost
      ? null
      : getLegacyAmbleBrowserProfileSession(
          session,
          normalizedBrowserId,
          await listBrowserPartitionDirectories(app.getPath("userData")),
        );
    if (legacyProfile) {
      try {
        await clearPaseoBrowserProfile({
          profileSessions: [legacyProfile],
          listGuests: () => [],
          logReloadError: () => {},
        });
      } catch (error) {
        log.warn("[browser-profile] failed to clear legacy tab profile", {
          browserId: normalizedBrowserId,
          error,
        });
      }
    }
  }
});

ipcMain.handle("paseo:browser:set-workspace-active-browser", (event, rawInput: unknown) => {
  requireAppRequest(event);
  const input = readActiveBrowserInput(rawInput);
  if (input) {
    setWorkspaceActiveAmbleBrowserId({ ...input, hostWebContentsId: event.sender.id });
  }
});

ipcMain.handle("paseo:browser:focus", (event, browserId: unknown): boolean => {
  requireAppRequest(event);
  if (typeof browserId !== "string" || browserId.trim().length === 0) {
    return false;
  }
  const contents = getAmbleBrowserWebContentsForHostWindow(browserId, event.sender.id);
  if (!contents) {
    return false;
  }
  contents.focus();
  return true;
});

ipcMain.handle(BROWSER_SIGN_IN_CHANNEL, (event, input: unknown) => {
  requireAppRequest(event);
  const request = (input ?? {}) as Record<string, unknown>;
  const guest = webContents.fromId(Number(request.webContentsId));
  // A window speaks only for the pages it shows.
  if (!guest || guest.hostWebContents !== event.sender) return null;
  return handleBrowserGuestAccess(guest, request);
});

ipcMain.handle("paseo:browser:open-devtools", (event, browserId: unknown) => {
  requireAppRequest(event);
  if (typeof browserId !== "string" || browserId.trim().length === 0) {
    const result = {
      ok: false,
      reason: "invalid-browser-id",
      browserId,
      registeredBrowserIds: listRegisteredAmbleBrowserIds(),
    };
    log.warn("[browser-devtools] open-devtools.invalid", result);
    return result;
  }
  const contents = getAmbleBrowserWebContentsForHostWindow(browserId, event.sender.id);
  if (!contents) {
    const result = {
      ok: false,
      reason: "browser-webcontents-not-found",
      browserId,
      registeredBrowserIds: listRegisteredAmbleBrowserIds(),
    };
    log.warn("[browser-devtools] open-devtools.not-found", result);
    return result;
  }
  log.info("[browser-devtools] open-devtools.request", {
    browserId,
    webContentsId: contents.id,
    isDestroyed: contents.isDestroyed(),
    isDevToolsOpened: contents.isDevToolsOpened(),
    registeredBrowserIds: listRegisteredAmbleBrowserIds(),
  });
  contents.openDevTools({ mode: "detach" });
  const result = {
    ok: true,
    reason: "opened",
    browserId,
    webContentsId: contents.id,
    isDevToolsOpened: contents.isDevToolsOpened(),
  };
  log.info("[browser-devtools] open-devtools.done", result);
  return result;
});

ipcMain.handle("paseo:browser:clear-profile", async (event, rawInput?: unknown) => {
  requireAppRequest(event);
  const options =
    typeof rawInput === "object" && rawInput !== null && !Array.isArray(rawInput)
      ? (rawInput as { slug?: unknown; legacyBrowserIds?: unknown; hostServerIds?: unknown })
      : undefined;
  const slug = typeof options?.slug === "string" ? options.slug : undefined;
  const directories = await listBrowserPartitionDirectories(app.getPath("userData"));
  const legacyDirectories = readLegacyAmbleBrowserIds(options?.legacyBrowserIds).map(
    (browserId) => `paseo-browser-${browserId}`,
  );
  // A newly created profile's directory may not exist yet while its tab is open.
  const catalogDirectories = (await profileCatalog.list()).map((entry) =>
    getBrowserPartition({ kind: "local" }, entry.slug).slice("persist:".length),
  );
  const allDirectories = [
    ...new Set([...directories, ...legacyDirectories, ...catalogDirectories]),
  ];
  // Host partitions on disk arrive through `directories`.
  const hostPartitions = [
    ...browserProxy.manager.listKnownPartitions(),
    ...readHostBrowserProxyPartitions(options?.hostServerIds),
  ];
  // Amble's own named profiles are cleared through its profiles runtime, so live tab sessions
  // are not swept here.
  const profileSessions = getPaseoBrowserProfileSessions(session, allDirectories, {
    hostPartitions,
    slug,
  });
  await clearPaseoBrowserProfile({
    profileSessions,
    listGuests: () =>
      listPaseoBrowserProfileGuests({
        profileSessions,
        webContents: webContents.getAllWebContents(),
      }),
    logReloadError: (webContentsId, error) => {
      log.warn("[browser-profile] failed to reload guest", { webContentsId, error });
    },
  });
});

const browserCapture = createBrowserCaptureService<Electron.NativeImage>({
  findGuest: getAmbleBrowserWebContentsForHostWindow,
  decodeImage: (dataUrl) => nativeImage.createFromDataURL(dataUrl),
  clipboard: {
    write: async ({ text, image }) => {
      const items: Record<string, string | Blob> = {};
      if (text) items["text/plain"] = text;
      if (image) {
        const png = image.toPNG();
        const bytes = new Uint8Array(png.byteLength);
        bytes.set(png);
        items["image/png"] = new Blob([bytes], { type: "image/png" });
      }
      await clipboard.write([new ClipboardItem(items)]);
    },
  },
  warn: (event, details) => log.warn(`[browser-capture] ${event}`, details),
});

ipcMain.handle("paseo:browser:capture-element", (event, browserId: unknown, rect: unknown) => {
  requireAppRequest(event);
  return browserCapture.capture({ browserId, hostWebContentsId: event.sender.id, rect });
});

ipcMain.handle("paseo:browser:copy-element", (event, payload: unknown) => {
  requireAppRequest(event);
  return browserCapture.copy(payload);
});

protocol.registerSchemesAsPrivileged([APP_PRIVILEGED_SCHEME]);
const isolatedFrames = setupIsolatedFrames({
  ipcMain,
  app,
  appOrigin: `${APP_SCHEME}://app`,
  warn: (message) => log.warn(message),
  guestPreloadPath: path.join(
    __dirname,
    "features",
    "plugin-inventory",
    "isolated-frame",
    "guest-preload.js",
  ),
});
// The WebRTC policy of a preview frame's web view must be in force before it first navigates.
app.on("web-contents-created", (_event, contents) => isolatedFrames.configureGuest(contents));
// Isolated add-on interfaces (Amble DAW) run in their own web views; see plugin-inventory/addon-web.
// The server that answers their pages is created with the app protocol, further down.
let addonWebResponder: (url: URL) => Promise<Response> | null = () => null;
let addonWebProfiles: AddonWebProfiles | null = null;
const addonWebGuests = setupAddonWebGuests({
  scheme: APP_SCHEME,
  respond: (url) => addonWebResponder(url),
  profiles: () => addonWebProfiles,
  warn: (message) => log.warn(message),
  guestPreloadPath: path.join(
    __dirname,
    "features",
    "plugin-inventory",
    "addon-web",
    "guest-preload.js",
  ),
});
app.on("web-contents-created", (_event, contents) => addonWebGuests.configureGuest(contents));

// ---------------------------------------------------------------------------
// Window creation
// ---------------------------------------------------------------------------

function getPreloadPath(): string {
  return path.join(__dirname, "preload.js");
}

function getBrowserKeyboardPreloadPath(): string {
  return path.join(__dirname, "features", "browser-access", "browser-keyboard", "guest-preload.js");
}

function getAppDistDir(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "app-dist");
  }

  return path.resolve(__dirname, "../../app/dist");
}

function getWindowIconCandidates(): string[] {
  if (app.isPackaged) {
    if (process.platform === "win32") {
      return [
        path.join(process.resourcesPath, "icon.ico"),
        path.join(process.resourcesPath, "icon.png"),
      ];
    }
    return [path.join(process.resourcesPath, "icon.png")];
  }
  if (process.platform === "win32") {
    return [
      path.resolve(__dirname, "../assets/icon-dev.png"),
      path.resolve(__dirname, "../assets/icon.ico"),
      path.resolve(__dirname, "../assets/icon.png"),
    ];
  }
  return [
    path.resolve(__dirname, "../assets/icon-dev.png"),
    path.resolve(__dirname, "../assets/icon.png"),
  ];
}

function getWindowIconPath(): string | null {
  const candidates = getWindowIconCandidates();
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

function getDevBuildLabel(): string | null {
  if (app.isPackaged) {
    return null;
  }
  return process.env.EXPO_PUBLIC_PASEO_DEV_BUILD_LABEL?.trim() || null;
}

let cachedEffectiveIconPath: string | null = null;

async function getEffectiveAppIconPath(): Promise<string | null> {
  if (cachedEffectiveIconPath !== null) {
    return cachedEffectiveIconPath;
  }
  const baseIconPath = getWindowIconPath();
  if (app.isPackaged || !baseIconPath) {
    cachedEffectiveIconPath = baseIconPath;
    return baseIconPath;
  }
  const devLabel = getDevBuildLabel();
  cachedEffectiveIconPath = await resolveAppIconPath({
    isPackaged: false,
    baseIconPath,
    devLabel,
    cacheDir: app.getPath("userData"),
  });
  return cachedEffectiveIconPath;
}

async function applyAppIcon(): Promise<void> {
  // Packaged apps keep the bundle icon and its macOS system appearance.
  if (app.isPackaged || process.platform !== "darwin") {
    return;
  }

  const iconPath = await getEffectiveAppIconPath();
  if (!iconPath) {
    return;
  }

  const icon = nativeImage.createFromPath(iconPath);
  if (icon.isEmpty()) {
    return;
  }

  app.dock?.setIcon(icon);
}

// Work areas with the primary display first, so window-state clamping treats
// it as the fallback. getAllDisplays() order is not guaranteed to lead with it.
function getWorkAreasPrimaryFirst(): Electron.Rectangle[] {
  const primary = screen.getPrimaryDisplay();
  const others = screen.getAllDisplays().filter((display) => display.id !== primary.id);
  return [primary, ...others].map((display) => display.workArea);
}

function resolveDesktopOsVersion(): string | undefined {
  if (process.platform === "linux") {
    try {
      const content = readFileSync("/etc/os-release", "utf8");
      const match = content.match(/^PRETTY_NAME=(?:"([^"\n]+)"|'([^'\n]+)'|([^\n]+))$/m);
      const prettyName = (match?.[1] ?? match?.[2] ?? match?.[3] ?? "").trim();
      if (prettyName) {
        return prettyName.slice(0, 48);
      }
    } catch {
      // Fall through to Electron's process.getSystemVersion() when /etc/os-release is unavailable.
    }
  }
  const systemVersion =
    typeof process.getSystemVersion === "function" ? process.getSystemVersion().trim() : "";
  return systemVersion ? systemVersion.slice(0, 48) : undefined;
}

/**
 * One webview attach policy for the main window: browser guests, private previews
 * and the embedded IDE. The IDE keeps editor shortcuts and its own sandboxed session.
 */
function applyMainWindowWebviewAttachPolicy(input: {
  event: Electron.Event;
  webPreferences: Electron.WebPreferences;
  params: Record<string, string>;
  isAllowedBrowserPartition(partition: string): boolean;
  allowPrivatePreview(params: Record<string, string>): boolean;
  /** A preview document's own web view: replaces whatever the page asked for, and nothing else runs. */
  isolatedFrame: {
    allow(params: Record<string, string>): boolean;
    configure(webPreferences: Electron.WebPreferences, params: Record<string, string>): void;
  };
  /** An isolated add-on's own page (Amble DAW), in a session of its own. */
  addonWeb: {
    allow(params: Record<string, string>): boolean;
    configure(webPreferences: Electron.WebPreferences, params: Record<string, string>): void;
  };
}): void {
  const { event, webPreferences, params } = input;
  if (input.addonWeb.allow(params)) {
    input.addonWeb.configure(webPreferences, params);
    return;
  }
  if (input.isolatedFrame.allow(params)) {
    input.isolatedFrame.configure(webPreferences, params);
    return;
  }
  const ideAttach = features.vscodium.isAllowedIdeViewAttach(params);
  if (
    !ideAttach &&
    !isAmbleBrowserWebviewAttach(params, input.isAllowedBrowserPartition) &&
    !input.allowPrivatePreview(params)
  ) {
    event.preventDefault();
    return;
  }
  webPreferences.nodeIntegration = false;
  webPreferences.nodeIntegrationInSubFrames = !ideAttach;
  webPreferences.nodeIntegrationInWorker = false;
  webPreferences.contextIsolation = true;
  webPreferences.sandbox = true;
  webPreferences.webSecurity = true;
  webPreferences.webviewTag = false;
  webPreferences.allowRunningInsecureContent = false;
  delete webPreferences.preload;
  delete params.preload;
  delete (webPreferences as { preloadURL?: string }).preloadURL;
  delete (params as { preloadURL?: string }).preloadURL;
  // The sandboxed keyboard preload must run in every frame so focused iframes keep
  // the same page-first shortcut boundary. Node integration remains disabled.
  if (!ideAttach) webPreferences.preload = getBrowserKeyboardPreloadPath();
}

const browserHostComputerName =
  hostname()
    .replace(/\.local$/i, "")
    .trim()
    .slice(0, 120) || "Desktop";
const desktopOsVersion = resolveDesktopOsVersion();
const browserHostSessionCode = randomBytes(3).toString("hex").toUpperCase();
let browserHostWindowNumber = 0;
const ownedDesktopWindows = createOwnedWindowRegistry<BrowserWindow>({
  webContentsId: (win) => win.webContents.id,
  isDestroyed: (win) => win.isDestroyed(),
});

/** The saved geometry to open at, kept on a connected display. */
async function loadWindowPlacement(
  store: ReturnType<typeof createWindowStateStore> | null,
  bounds: Electron.Rectangle | undefined,
) {
  const saved = store ? await store.load() : null;
  const requested = saved ?? (bounds ? { ...bounds, isMaximized: false } : null);
  return requested ? clampWindowStateToWorkAreas(requested, getWorkAreasPrimaryFirst()) : null;
}

/** Records what kind of app window this is. Returns what to run when it closes. */
function trackAppWindow(win: BrowserWindow, detached: boolean): () => void {
  const webContentsId = win.webContents.id;
  profileOwnerWindows.add(webContentsId);
  if (detached) poppedOutWindows.add(webContentsId);
  else desktopBackground?.attachMainWindow(win);
  return () => {
    profileOwnerWindows.delete(webContentsId);
    if (!poppedOutWindows.delete(webContentsId)) desktopBackground?.mainWindowClosed();
  };
}

async function createWindow(
  options: {
    initialRoute?: string | null;
    detachedTabToken?: string | null;
    restoreWindowState?: boolean;
    /** Where a reopened popped-out window was. */
    bounds?: Electron.Rectangle;
    onCreated?: (webContentsId: number) => void;
    onClosed?: (webContentsId: number) => void;
  } = {},
): Promise<BrowserWindow> {
  const iconPath = await getEffectiveAppIconPath();
  const systemTheme = resolveSystemWindowTheme();

  // Only the first window of a session restores and persists saved geometry.
  // Additional windows (⌘N, second-instance, "Open in new window") open at the
  // default size and let the OS cascade them, so they neither stack on top of
  // the restored window nor fight over the single window-state store.
  const restoreWindowState = options.restoreWindowState ?? false;
  const windowStateStore = restoreWindowState
    ? createWindowStateStore({ userDataPath: app.getPath("userData") })
    : null;
  const restoredWindowState = await loadWindowPlacement(windowStateStore, options.bounds);

  const title = devWorktreeName
    ? `${productIdentity.displayName} (${devWorktreeName})`
    : productIdentity.displayName;
  const browserHostLabel = `${browserHostComputerName} · Window ${++browserHostWindowNumber} (${browserHostSessionCode})`;
  const mainWindow = new BrowserWindow({
    title,
    ...resolveWindowBounds(restoredWindowState),
    show: false,
    backgroundColor: getWindowBackgroundColor(systemTheme),
    ...(iconPath ? { icon: iconPath } : {}),
    ...getMainWindowChromeOptions({
      mode: DESKTOP_WINDOW_CHROME_MODE,
    }),
    webPreferences: {
      preload: getPreloadPath(),
      additionalArguments: [
        `--amble-host-edition=${hostDistribution.edition}`,
        windowChromeModeArgument(DESKTOP_WINDOW_CHROME_MODE),
        appVersionArgument(features.daemonManager.resolveDesktopAppVersion()),
        `--paseo-device-name=${browserHostComputerName}`,
        ...(desktopOsVersion ? [`--paseo-os-version=${desktopOsVersion}`] : []),
        `--paseo-browser-host-label=${browserHostLabel}`,
        `--paseo-browser-host-instance-id=${randomUUID()}`,
        ...(options.detachedTabToken ? [`--paseo-detached-tab=${options.detachedTabToken}`] : []),
      ],
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      // The authenticated daemon client's lease pings run in this renderer.
      // Keep them scheduled when its window is hidden or unfocused.
      backgroundThrottling: false,
    },
  });
  applyDesktopWindowChromeMode({ win: mainWindow, mode: DESKTOP_WINDOW_CHROME_MODE });
  startDirectoryDiagnostics(mainWindow);

  const initialUrl = app.isPackaged
    ? `${APP_SCHEME}://app${options.initialRoute ?? "/"}`
    : options.initialRoute
      ? new URL(options.initialRoute, `${DEV_SERVER_URL}/`).toString()
      : DEV_SERVER_URL;
  const recovery = desktopRecovery.attachWindow(mainWindow, initialUrl);
  isolatedFrames.attach(mainWindow.webContents);

  const webContentsId = mainWindow.webContents.id;
  const untrackWindow = trackAppWindow(mainWindow, Boolean(options.detachedTabToken));
  ownedDesktopWindows.add(mainWindow);
  desktopAttachments.registerWindow(webContentsId);
  registerOutputMuteWindow(mainWindow.webContents, outputMute);
  features.localTransport.registerTransportWindow(mainWindow.webContents);
  try {
    options.onCreated?.(webContentsId);
  } catch (error) {
    untrackWindow();
    ownedDesktopWindows.remove(webContentsId);
    desktopAttachments.unregisterWindow(webContentsId);
    mainWindow.destroy();
    throw error;
  }
  // TEMP-DIAG: forward renderer console (DIAG-CLOSE) to main.log for close-churn diagnosis.
  desktopRecovery.attachTraceConsole(mainWindow.webContents);
  mainWindow.webContents.on("did-start-navigation", (_event, url, isSameDocument, isMainFrame) => {
    if (
      isMainFrame &&
      !isSameDocument &&
      APP_TRUSTED_ORIGIN !== null &&
      extractOrigin(url) === APP_TRUSTED_ORIGIN
    ) {
      internalNavigationInbox.windowLoading(webContentsId);
      desktopAttachments.windowLoading(webContentsId);
    }
  });
  mainWindow.webContents.once("destroyed", () => {
    desktopAttachments.unregisterWindow(webContentsId);
  });
  mainWindow.on("closed", () => {
    browserProfilesRuntime?.manager.forgetCaller(webContentsId);
    profileGuestSwitches.forgetCaller(webContentsId);
    untrackWindow();
    ownedDesktopWindows.remove(webContentsId);
    options.onClosed?.(webContentsId);
    internalNavigationInbox.removeWindow(webContentsId);
    desktopAttachments.unregisterWindow(webContentsId);
    unregisterAmbleBrowserHost(webContentsId);
    browserKeyboard.detachHost(webContentsId);
  });

  if (devWorktreeName) {
    app.dock?.setBadge(devWorktreeName);
  }

  if (restoredWindowState?.isMaximized) {
    mainWindow.maximize();
  }

  setupCompositorWatchdog(mainWindow);
  setupWindowResizeEvents(mainWindow);
  if (windowStateStore) {
    setupWindowStatePersistence(mainWindow, windowStateStore);
  }
  setupDefaultContextMenu(mainWindow, {
    onOpenLink: (url) => {
      void externalUrlOpener.open(url, { parentWindow: mainWindow }).catch((error) => {
        log.warn("[window] failed to open context menu link", error);
      });
    },
  });
  setupDragDropPrevention(mainWindow, expectedAppUrl, (url) => {
    void externalUrlOpener.open(url, { parentWindow: mainWindow }).catch((error) => {
      log.warn("[window] failed to open navigation link", error);
    });
  });
  setupFrameNavigationPrevention(
    mainWindow,
    APP_SCHEME,
    addonWebFrameSources(APP_SCHEME).map((source) => `${source}/`),
  );
  // Links open through the one opener. No pop-up ever becomes an app window.
  mainWindow.webContents.setWindowOpenHandler((details) =>
    externalUrlOpener.handleWindowOpen(
      details,
      (error) => {
        log.warn("[window] failed to open external link", error);
      },
      { parentWindow: mainWindow },
    ),
  );
  mainWindow.webContents.on("will-attach-webview", (event, webPreferences, params) => {
    // A named profile from the app's profile list gets the same website permission rules.
    if (parseBrowserPartition(params.partition)?.route === "local") {
      installWebsitePermissions(session.fromPartition(params.partition));
    }
    applyMainWindowWebviewAttachPolicy({
      event,
      webPreferences,
      params,
      isAllowedBrowserPartition: (partition) =>
        (browserProfilesRuntime?.manager.isAllowedPartition(partition) ??
          partition === PASEO_BROWSER_PROFILE_PARTITION) ||
        browserProxy.manager.isAllowedHostPartition(partition),
      allowPrivatePreview: (candidate) =>
        features.clientPreview.allowPrivatePreviewAttach(mainWindow.webContents.id, candidate),
      isolatedFrame: {
        allow: (candidate) => isolatedFrames.allowAttach(mainWindow.webContents.id, candidate),
        configure: (prefs, candidate) => isolatedFrames.configureAttach(prefs, candidate),
      },
      addonWeb: {
        allow: (candidate) => addonWebGuests.allowAttach(candidate),
        configure: (prefs, candidate) => addonWebGuests.configureAttach(prefs, candidate),
      },
    });
  });
  mainWindow.webContents.on("did-attach-webview", (_event, contents) => {
    if (isolatedFrames.isGuest(contents) || addonWebGuests.isGuest(contents)) return;
    if (features.vscodium.isIdeViewGuest(contents)) {
      features.vscodium.configureIdeViewGuest(contents);
      return;
    }
    features.browserProxy.applyProxiedWebContentsPolicy(contents, browserProxy.manager);
    prepareAmbleBrowserWebContents(contents);
    contents.once("destroyed", () => {
      pendingBrowserWindowOpenRequests.delete(contents.id);
    });
    const linkHost = browserLinkHostForWindow(mainWindow, contents);
    installBrowserWindowOpenHandler({ contents, sourceContents: contents, host: linkHost });
    contents.on("context-menu", (_contextMenuEvent, params) => {
      showBrowserWebviewContextMenu(mainWindow, contents, params, {
        sourceContents: contents,
        host: linkHost,
      });
    });
    registerBrowserWebviewNavigationGuards(contents);
    watchBrowserGuestAccess(contents);
    features.clientPreview.bindPrivatePreviewGuest(mainWindow.webContents.id, contents);
  });

  showWindowWhenReady(mainWindow, {
    showOnLoad: process.platform === "linux",
  });

  if (!app.isPackaged) {
    // Modified by Amble: optional downloaded tooling must not gate application startup.
    if (process.env.PASEO_REACT_DEVTOOLS === "1") {
      const { loadReactDevTools } = await import("./features/react-devtools.js");
      void loadReactDevTools().catch((error) => {
        log.warn("[DevTools] Optional React DevTools installation failed", error);
      });
    }
    await mainWindow.loadURL(initialUrl).catch(recovery.initialLoadFailed);
    return mainWindow;
  }

  await mainWindow.loadURL(initialUrl).catch(recovery.initialLoadFailed);
  return mainWindow;
}

/** Windows made by createWindow. The pet, Quick Ask and browser pop-ups are not among them. */
function appWindows(): BrowserWindow[] {
  return ownedDesktopWindows.windows();
}

function mainAppWindows(): BrowserWindow[] {
  return appWindows().filter((win) => !poppedOutWindows.has(win.webContents.id));
}

/** Shows the main window, making one when only popped-out panels are left. */
function focusMainWindow(): Promise<void> {
  return mainAppWindows().length > 0
    ? desktopWindowOwner.focusPrimary()
    : desktopWindowOwner.openPrimary();
}

function ownedDesktopWindow(win: BrowserWindow): OwnedDesktopWindow<PaseoInternalLinkTarget> {
  return {
    webContentsId: win.webContents.id,
    isDestroyed: () => win.isDestroyed(),
    isVisible: () => win.isVisible(),
    isMinimized: () => win.isMinimized(),
    restore: () => win.restore(),
    show: () => win.show(),
    focus: () => win.focus(),
    sendNavigation: (target) => win.webContents.send("paseo:event:open-agent", target),
  };
}

function pickableWhileHidden(win: BrowserWindow): OwnedDesktopWindow<PaseoInternalLinkTarget> {
  const owned = ownedDesktopWindow(win);
  owned.isVisible = () => true;
  return owned;
}

desktopWindowOwner = createDesktopWindowOwner<PaseoInternalLinkTarget>({
  async create(input) {
    const win = await createWindow({
      initialRoute: input.initialRoute,
      restoreWindowState: input.restoreWindowState,
      onCreated: input.onCreated,
      onClosed: input.onClosed,
    });
    return ownedDesktopWindow(win);
  },
  // A hidden main window comes back before a popped-out panel is chosen.
  windows: () => [
    // A main window counts as pickable while hidden in the tray: picking it shows it.
    ...mainAppWindows().map(pickableWhileHidden),
    ...appWindows()
      .filter((win) => poppedOutWindows.has(win.webContents.id))
      .map(ownedDesktopWindow),
  ],
  focusedWindow: () => {
    const win = ownedDesktopWindows.focused(BrowserWindow.getFocusedWindow());
    return win ? ownedDesktopWindow(win) : null;
  },
  navigationRoute: buildInternalLinkRoute,
  deliverNavigation: (webContentsId, target) =>
    internalNavigationInbox.deliverOrQueue(webContentsId, target),
});

// ---------------------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------------------

function receiveInternalDeepLink(input: string): void {
  const target = parseInternalLink(input);
  if (!target) {
    return;
  }

  if (bootstrapIsComplete) {
    void desktopWindowOwner
      .openOrFocusNavigation(target)
      .catch((error) => log.error("[window] failed to route internal link", error));
    return;
  }

  pendingInternalNavigation = target;
  void bootstrapComplete.then(() => {
    if (pendingInternalNavigation !== target) {
      return undefined;
    }
    pendingInternalNavigation = null;
    void desktopWindowOwner
      .openOrFocusNavigation(target)
      .catch((error) => log.error("[window] failed to route queued internal link", error));
    return undefined;
  });
}

function invitationTargetWindow(): BrowserWindow | null {
  const focused = BrowserWindow.getFocusedWindow();
  if (focused && !focused.isDestroyed() && profileOwnerWindows.has(focused.webContents.id)) {
    return focused;
  }
  return mainAppWindows()[0] ?? appWindows()[0] ?? null;
}

function deliverInvitationLink(link: string): void {
  const win = invitationTargetWindow();
  if (!win || win.webContents.isDestroyed()) {
    pendingInvitationLink = link;
    return;
  }
  // The window may be hidden in the tray.
  win.show();
  win.webContents.send("paseo:event:invitation-link", { url: link });
}

function receiveInvitationDeepLink(input: string): void {
  const link = parseInvitationDeepLink(input);
  if (!link) {
    return;
  }
  if (!bootstrapIsComplete) {
    pendingInvitationLink = link;
    return;
  }
  deliverInvitationLink(link);
}

function focusAmbleCode(): void {
  // macOS does not raise an inactive app for a programmatic focus; a completed
  // sign-in is an explicit user action, so stealing focus is intended here.
  if (process.platform === "darwin") app.focus({ steal: true });
  void desktopWindowOwner
    .focusPrimary()
    .catch((error) => log.error("[window] failed to focus after account return", error));
}

/**
 * The sign-in browser page redirected back through the app scheme. Focus the
 * running app; a cold-start launch is already handled by bootstrap's primary
 * window.
 */
function receiveAccountReturn(): void {
  if (!bootstrapIsComplete) {
    pendingAccountReturn = true;
    return;
  }
  focusAmbleCode();
}

app.on("open-url", (event, url) => {
  event.preventDefault();
  // The preview sign-in check lives in a lazily loaded module, so every link waits for it in order.
  whenFeaturesLoaded(() => {
    if (features.previewAuthentication.receivePreviewAuthDeviceReturn(url)) return;
    if (isAccountReturnDeepLink(url)) {
      receiveAccountReturn();
      return;
    }
    if (parseInvitationDeepLink(url)) {
      receiveInvitationDeepLink(url);
      return;
    }
    receiveInternalDeepLink(url);
  });
});

function setupSingleInstanceLock(): boolean {
  if (DISABLE_SINGLE_INSTANCE_LOCK) {
    log.info("[single-instance] disabled by PASEO_DISABLE_SINGLE_INSTANCE_LOCK");
    return true;
  }

  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
    return false;
  }

  app.on("second-instance", (_event, commandLine) => {
    whenFeaturesLoaded(() => {
      // The preview sign-in check lives in a lazily loaded module.
      if (commandLine.some(features.previewAuthentication.receivePreviewAuthDeviceReturn)) return;
      const invitationLink = parseInvitationDeepLinkFromArgv(commandLine);
      if (invitationLink) {
        void bootstrapComplete.then(() => receiveInvitationDeepLink(invitationLink));
        return;
      }

      if (hasAccountReturnDeepLink(commandLine)) {
        void bootstrapComplete.then(() => receiveAccountReturn());
        return;
      }

      const internalTarget = parseInternalLinkFromArgv(commandLine);
      if (internalTarget) {
        void bootstrapComplete
          .then(() => desktopWindowOwner.openOrFocusNavigation(internalTarget))
          .catch((error) =>
            log.error("[window] failed to route second-instance internal link", error),
          );
        return;
      }

      log.info("[open-project] second-instance commandLine:", commandLine);
      const openProjectPath = parseOpenProjectPathFromArgv({
        argv: commandLine,
        isDefaultApp: false,
      });
      log.info("[open-project] second-instance openProjectPath:", openProjectPath);
      // Opening Amble again shows the window kept in the tray; otherwise it opens a new
      // window in the running app. Wait for bootstrap so the protocol + IPC handlers exist first.
      void bootstrapComplete
        .then(() => {
          if (!openProjectPath && desktopBackground?.showHiddenWindow()) return;
          return desktopWindowOwner.openAdditional({ pendingProjectPath: openProjectPath });
        })
        .catch((error) => {
          log.error("[window] failed to create window from second-instance", error);
        });
    });
  });

  return true;
}

async function runCliPassthroughIfRequested(): Promise<boolean> {
  if (!passthroughCliArgs) {
    return false;
  }

  try {
    const exitCode = await runPassthroughCli(passthroughCliArgs);
    app.exit(exitCode);
  } catch (error) {
    const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
    process.stderr.write(`${message}\n`);
    app.exit(1);
  }

  return true;
}

/** The pieces of start-up that need a feature module, run once the modules have loaded. */
function initEarlyFeatures(): void {
  earlyFeaturesReady = true;
  requireBrowserProfilesCaller = features.browserProfiles.createBrowserProfilesCallerGate({
    expectedAppUrl,
    isOwnedWindow: (id) => profileOwnerWindows.has(id),
  });
  // Amble: paired computers admit the owner before the tunnel handshake (browser-tunnel.ts).
  browserProxy = features.browserProxy.createElectronBrowserProxyController({
    openTunnelWire: features.remoteAccess.createBrowserTunnelOpener({
      ownerSocket: features.remoteAccess.createOwnerRelaySocket,
    }),
  });
  profileGuestSwitches =
    features.browserProfiles.createBrowserProfileGuestSwitches<Electron.IpcMainInvokeEvent>({
      registry: getAmbleBrowserWebviewRegistry(),
      requireCaller: requireBrowserProfilesCaller,
      validateOrdinaryGuest(event, input) {
        const guest = webContents.fromId(input.webContentsId);
        if (
          !guest ||
          guest.isDestroyed() ||
          guest.hostWebContents !== event.sender ||
          input.workspaceId.length === 0
        )
          throw new Error("BROWSER_PROFILE_CALLER_DENIED");
        const profile = browserProfilesRuntime?.profileForSession(guest.session);
        if (
          !profile &&
          (browserProfilesRuntime || guest.session !== getAmbleBrowserProfileSession(session))
        )
          throw new Error("BROWSER_PROFILE_UNAVAILABLE");
      },
      registerOrdinaryGuest: registerBrowserGuest,
    });
  ipcMain.handle(
    features.browserProfiles.BROWSER_PROFILE_GUEST_SWITCH_CHANNEL,
    (event, input: unknown) => profileGuestSwitches.handle(event, input),
  );
}

async function bootstrap(): Promise<void> {
  // Feature modules evaluate while Electron finishes starting.
  const featuresReady = ensureFeatures();
  if (!setupSingleInstanceLock()) {
    return;
  }

  await app.whenReady();
  await featuresReady;
  initEarlyFeatures();
  const addonCapture = createAddonCapture({
    session: session.defaultSession,
    appOrigin: APP_TRUSTED_ORIGIN,
    scheme: APP_SCHEME,
  });
  installAppSessionPermissions(session.defaultSession, {
    trustedOrigin: APP_TRUSTED_ORIGIN,
    ...APP_WINDOW_PERMISSION_NEEDS,
    addonFrames: addonCapture,
    externalProtocolPolicy,
    resolveParentWindow: (contents) => BrowserWindow.fromWebContents(contents),
  });
  session.defaultSession.setDisplayMediaRequestHandler(addonCapture.displayMedia);
  await folderGrants?.restore();
  if (isMacStoreHost)
    closeRecipientConsent = registerRecipientConsentIpc(
      path.join(productIdentity.userDataPath, "host"),
      isTrustedAppRequest,
    );
  installWebsitePermissions(session.fromPartition(PASEO_BROWSER_PROFILE_PARTITION));
  // The profile catalog opens (disk reads and orphan partition cleanup) while the rest of the
  // synchronous IPC and protocol setup runs. It is joined below, before the first window
  // exists, because that window's webview policy reads browserProfilesRuntime. The promise
  // never rejects: failure installs the fallback handler inside.
  const browserProfilesStarted = (async () => {
    try {
      browserProfilesRuntime = await features.browserProfiles.createDesktopBrowserProfilesRuntime({
        userDataPath: app.getPath("userData"),
        ipcMain,
        fromPartition: (partition) => session.fromPartition(partition),
        listWebContents: () => webContents.getAllWebContents(),
        createWindow: (options) => new BrowserWindow(options),
        routedPartitions: async (profileId) =>
          listRoutedBrowserProfilePartitions(
            await listBrowserPartitionDirectories(app.getPath("userData")),
            browserProxy.manager.listKnownPartitions(),
            profileId,
          ),
        releaseRouted: (profileId) => browserProxy.manager.releaseProfile(profileId),
        initializePartition: (profileSession) => {
          if (profileSession !== session.fromPartition(PASEO_BROWSER_PROFILE_PARTITION))
            installWebsitePermissions(profileSession);
        },
        requireCaller: requireBrowserProfilesCaller,
        chooseCookieFile: async (event) => {
          const owner = BrowserWindow.fromWebContents(event.sender);
          if (!owner) throw new Error("BROWSER_PROFILE_CALLER_DENIED");
          const result = await dialog.showOpenDialog(owner, {
            title: "Import cookie file",
            properties: ["openFile"],
            filters: [{ name: "Cookie exports", extensions: ["json", "txt", "cookies"] }],
          });
          return result.canceled ? null : (result.filePaths[0] ?? null);
        },
      });
    } catch {
      log.warn("[browser-profiles] BROWSER_PROFILE_STORAGE_INVALID: profile manager unavailable");
      ipcMain.handle(features.browserProfiles.BROWSER_PROFILES_CHANNEL, (event) => {
        requireBrowserProfilesCaller(event);
        return {
          ok: false,
          code: "BROWSER_PROFILE_STORAGE_INVALID",
          message:
            "Browser profiles could not be loaded. Restore the profile catalog before creating profiles.",
        };
      });
    }
  })();

  // Account discovery defaults on for installed builds; the resolved value is
  // seeded into the process environment so the spawned daemon inherits it too.
  features.account.ensureHostDirectoryEnvironment();

  // Before anything reads a path under the daemon home. An earlier daemon that is still
  // running defers this to the next daemon start.
  await features.daemonControl.migrateDefaultHome({ log: (message) => log.info(message) });
  const appDistDir = getAppDistDir();
  const pluginFolder = (id: string) =>
    configuredPluginFolder(features.daemonControl.resolvePaseoHome(process.env), id);
  const addonRuntime = createAddonRuntimeServer({
    addonsDirectory: bundledAddonsDirectory({
      isPackaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      mainDirectory: __dirname,
    }),
    // Add-ons no longer ship with the app; their official downloads live in the daemon's home.
    downloadsDirectory: features.daemonControl.resolveHomeFolder(
      features.daemonControl.resolvePaseoHome(process.env),
      "addons",
    ),
    pluginFolder,
  });
  addonWebProfiles = createAddonWebProfiles({
    pluginFolder,
    grantsFile: path.join(
      features.daemonControl.resolvePaseoHome(process.env),
      "addon-web-grants.json",
    ),
    warn: (message) => log.warn(message),
    consent: async (_id, name, wanted) => {
      const lines = [
        wanted.isolated
          ? "• Run its own page with shared memory (needed for real-time audio)."
          : "",
        wanted.scriptEval ? "• Run scripts that the plugin or its agents generate." : "",
        wanted.midi ? "• Use your MIDI devices." : "",
        "It cannot use the network or read your files, and it keeps its own storage.",
      ].filter(Boolean);
      const { response } = await dialog.showMessageBox({
        type: "question",
        buttons: ["Allow", "Don't allow"],
        defaultId: 1,
        cancelId: 1,
        title: "Plugin permissions",
        message: `Allow ${name} to open its own interface?`,
        detail: lines.join("\n"),
      });
      return response === 0;
    },
  });
  const addonWeb = createAddonWebServer({
    profiles: addonWebProfiles,
    addonsDirectory: bundledAddonsDirectory({
      isPackaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      mainDirectory: __dirname,
    }),
    downloadsDirectory: features.daemonControl.resolveHomeFolder(
      features.daemonControl.resolvePaseoHome(process.env),
      "addons",
    ),
    pluginFolder,
    ancestors: app.isPackaged ? [`${APP_SCHEME}:`] : [new URL(DEV_SERVER_URL).origin],
  });
  addonWebResponder = (url) => addonWeb.respond(url);
  addonWebGuests.prepareSessions((partition) => session.fromPartition(partition));
  await isolatedFrames.prepareSessions((partition) => session.fromPartition(partition));
  const serveApp = createAppProtocolHandler({
    appDistDir,
    fetchFile: (fileUrl) => net.fetch(fileUrl).then(secureRendererResponse),
  });
  protocol.handle(APP_SCHEME, (request) => {
    const url = new URL(request.url);
    const addonPage = addonWeb.respond(url);
    if (addonPage) return addonPage;
    if (url.hostname.toLowerCase() === "app") {
      const runtimeFile = addonRuntime.respond(decodeURIComponent(url.pathname));
      if (runtimeFile) return runtimeFile;
    }
    return serveApp(request);
  });

  await applyAppIcon();
  features.menu.setupApplicationMenu({
    isTrustedRequest: isTrustedAppRequest,
    onNewWindow: () => {
      void desktopWindowOwner.openAdditional().catch((error) => {
        log.error("[window] failed to create window from menu", error);
      });
    },
  });
  features.notifications.ensureNotificationCenterRegistration();
  // ADR-0092 and the Amble rename: re-point an existing Windows login item from Lyre.exe or
  // Lyre Foundation.exe to Amble.exe.
  migrateLegacyLoginItem({
    platform: process.platform,
    isPackaged: app.isPackaged,
    executablePath: process.execPath,
    loginItems: app,
    log,
  });
  features.daemonManager.registerDaemonManager(isTrustedAppRequest, {
    attachments: desktopAttachments,
    outputMute,
  });
  // The pet, the live card and other app windows reach the daemon too, not only main windows.
  app.on("browser-window-created", (_event, win) =>
    features.localTransport.registerTransportWindow(win.webContents),
  );
  // An installed `amble` command naming a build that is gone is repointed at this app.
  void refreshStaleCliInstall();
  features.clientPreview.registerPrivatePreviewIpc(
    isTrustedAppWindow,
    features.remoteAccess.remotePreviewConnection,
  );
  closeVscodium = features.vscodium.registerVscodiumIpc(
    isTrustedAppRequest,
    features.remoteAccess.remotePreviewConnection,
  );
  closeProviderInstall = features.providerInstall.registerProviderInstallIpc(isTrustedAppRequest);
  closeFileDownloads = features.fileDownloads.registerFileDownloadIpc(isTrustedAppRequest);
  closeFileMedia = features.fileMedia.registerFileMediaIpc(isTrustedAppRequest);
  closeStreamRelay = features.streamRelay.registerStreamRelayIpc({
    isTrustedRequest: isTrustedAppRequest,
    nativeInputAllowed: !isMacStoreHost,
    virtualDisplaysAllowed: !isMacStoreHost,
  });
  closeElevatedInput = registerElevatedInputIpc({ isTrustedRequest: isTrustedAppRequest });
  // This computer as a viewer: the device key is created on first use, never returned.
  const elevatedViewerDirectory = app.getPath("userData");
  const closeElevatedViewer = registerElevatedViewerIpc({
    isTrustedRequest: isTrustedAppRequest,
    keys: createDesktopElevatedDeviceKeyStore({
      directory: elevatedViewerDirectory,
      storage: safeStorage,
    }),
    pins: createDesktopElevatedServicePins({ directory: elevatedViewerDirectory }),
  });
  app.once("will-quit", closeElevatedViewer);
  closePreviewRtc = features.clientPreview.registerPreviewRtcIpc({
    isTrustedRequest: isTrustedAppRequest,
  });
  const workOnThisComputer = features.workOnThisComputer.registerDesktopWorkOnThisComputer({
    requireAppRequest,
  });
  app.once("will-quit", () => workOnThisComputer.close());
  const forgetWorkOnThisComputer = (serverId: string) => workOnThisComputer.forget(serverId);
  // Also mounts the safety-reporting IPC (see features/account-billing/account/mount.ts).
  const accountIpc = features.account.registerAccountIpc(isTrustedAppWindow, {
    onProviderSignedIn: () => focusAmbleCode(),
    onSignOut: () =>
      features.remoteAccess.forgetAccountOwnerHosts(
        features.clientPreview.closeRemotePreviewViewers,
        accountIpc.accountAuthorization()?.accessToken,
        forgetWorkOnThisComputer,
      ),
  });
  features.remoteAccess.registerRemoteOwnerIpc(
    isTrustedAppWindow,
    features.clientPreview.closeRemotePreviewViewers,
    accountIpc.accountAuthorization,
    accountIpc.authorizeHostAdmission,
    forgetWorkOnThisComputer,
  );
  features.localTransport.configureOwnerRelayTransport(
    features.remoteAccess.createOwnerRelaySocket,
  );
  registerWindowManager({
    mode: DESKTOP_WINDOW_CHROME_MODE,
    isTrustedRequest: isTrustedAppRequest,
  });
  registerDialogHandlers(isTrustedAppRequest, folderGrants ?? undefined);
  features.notifications.registerNotificationHandlers(isTrustedAppRequest);
  ipcMain.handle("paseo:opener:openUrl", (event, value: unknown) => {
    requireAppRequest(event);
    return externalUrlOpener
      .open(value, { parentWindow: BrowserWindow.fromWebContents(event.sender) })
      .then(() => undefined);
  });
  ipcMain.handle("paseo:opener:listAllowedProtocols", (event) => {
    requireAppRequest(event);
    return externalProtocolPolicy.listAllowedProtocols();
  });
  ipcMain.handle("paseo:opener:resetAllowedProtocols", (event) => {
    requireAppRequest(event);
    return externalProtocolPolicy.resetAllowedProtocols();
  });
  const trustedMainWindowIpc = {
    handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown) {
      ipcMain.handle(channel, (event, ...args) => {
        requireAppRequest(event);
        return listener(event, ...args);
      });
    },
  };
  registerEditorTargetHandlers({ ipc: trustedMainWindowIpc });
  features.browserAutomation.registerBrowserAutomationIpc({
    ipc: trustedMainWindowIpc,
    extraRegistry: features.realBrowserProfile.getRealProfileRuntime().registry,
  });
  features.browserDisplayFeature.registerBrowserDisplayFeatureIpc({
    ipc: trustedMainWindowIpc,
    resolveContents: getAmbleBrowserWebContentsForHostWindow,
    send: (contents, command, params) =>
      features.browserAutomationIpc.sendQueuedDebugCommand(
        contents as Electron.WebContents,
        command,
        params,
      ),
  });
  features.browserDeviceEmulation.registerBrowserDeviceEmulationIpc({
    ipc: trustedMainWindowIpc,
    resolveContents: getAmbleBrowserWebContentsForHostWindow,
    send: (contents, command, params) =>
      features.browserAutomationIpc.sendQueuedDebugCommand(
        contents as Electron.WebContents,
        command,
        params,
      ),
  });
  // Amble: only the app page may open, retarget or release another computer's browser tunnel.
  browserProxy.registerIpc(trustedMainWindowIpc);

  // In-app "Open in new window": opens a window that lands on the given project
  // via the same open-project flow as a CLI launch (no move, no ownership).
  ipcMain.handle("paseo:window:openNew", async (event, options?: unknown) => {
    requireAppRequest(event);
    const pendingPath =
      options && typeof options === "object" && "pendingOpenProjectPath" in options
        ? (options as { pendingOpenProjectPath?: unknown }).pendingOpenProjectPath
        : null;
    await desktopWindowOwner.openAdditional({
      pendingProjectPath: typeof pendingPath === "string" ? pendingPath : null,
    });
  });

  desktopBackground = createDesktopBackground({
    settingsStore: features.desktopSettings.getDesktopSettingsStore(),
    requireAppRequest,
    isQuitting: () => desktopRecovery.isQuitting(),
    mainWindows: mainAppWindows,
    focusMainWindow,
    iconPath: getEffectiveAppIconPath,
    preloadPath: getPreloadPath(),
    additionalArguments: [
      `--amble-host-edition=${hostDistribution.edition}`,
      windowChromeModeArgument(DESKTOP_WINDOW_CHROME_MODE),
      appVersionArgument(features.daemonManager.resolveDesktopAppVersion()),
    ],
    appUrl: app.isPackaged ? `${APP_SCHEME}://app/` : DEV_SERVER_URL,
    warn: (message, details) => log.warn(message, details),
  });
  // Settings and the tray are ready before the first window, whose close it guards.
  await desktopBackground.start().catch((error) => {
    log.warn("[background] failed to start", error);
  });

  const detachedPanels = registerDetachedPanels({
    remembered: createPoppedOutWindowStore(app.getPath("userData")),
    isQuitting: () => desktopRecovery.isQuitting(),
    handle: (channel, listener) => ipcMain.handle(channel, listener),
    requireAppRequest,
    createWindow,
    getWindow: (id) => {
      const contents = webContents.fromId(id);
      return contents ? BrowserWindow.fromWebContents(contents) : null;
    },
    movePrivateViewer: features.clientPreview.movePrivatePreviewViewer,
  });

  app.once(
    "will-quit",
    features.screenAsk.registerScreenAsk({
      preloadPath: getPreloadPath,
      additionalArguments: () => [
        `--amble-host-edition=${hostDistribution.edition}`,
        windowChromeModeArgument(DESKTOP_WINDOW_CHROME_MODE),
        appVersionArgument(features.daemonManager.resolveDesktopAppVersion()),
      ],
      appUrl: app.isPackaged ? `${APP_SCHEME}://app/` : DEV_SERVER_URL,
    }),
  );
  registerDesktopPetOverlay({
    preloadPath: getPreloadPath,
    additionalArguments: () => [
      `--amble-host-edition=${hostDistribution.edition}`,
      windowChromeModeArgument(DESKTOP_WINDOW_CHROME_MODE),
      appVersionArgument(features.daemonManager.resolveDesktopAppVersion()),
    ],
    appUrl: app.isPackaged ? `${APP_SCHEME}://app/` : DEV_SERVER_URL,
    requireAppRequest,
    isQuitting: () => desktopRecovery.isQuitting(),
  });
  startupProfilePrune = profileCatalog
    .list()
    .then((profiles) =>
      pruneOrphanedBrowserProfilePartitions(
        app.getPath("userData"),
        new Set(profiles.map((entry) => entry.slug)),
      ),
    )
    .then(
      () => undefined,
      (error) => {
        log.warn("[browser-profile] failed to prune orphaned profile partitions on startup", error);
      },
    );

  // The first window of the session restores and persists saved geometry.
  const initialInternalNavigation = pendingInternalNavigation;
  pendingInternalNavigation = null;
  await browserProfilesStarted;
  await desktopWindowOwner.openPrimary({
    initialRoute: initialInternalNavigation
      ? buildInternalLinkRoute(initialInternalNavigation)
      : null,
    pendingProjectPath: pendingOpenProjectPath,
  });
  pendingOpenProjectPath = null;
  app.on("before-quit", detachedPanels.remember);
  const originWindow = mainAppWindows()[0];
  if (originWindow) {
    void detachedPanels.restore(originWindow).catch((error) => {
      log.warn("[window] failed to reopen popped-out windows", error);
    });
  }

  // Nothing in the first window waits on these, so they start after it is shown. Each one
  // only begins background work (power events, passive mDNS, a timer-driven peer poll); the
  // renderer's own requests for nearby hosts and lock state start or read the same singletons.
  startPostWindowServices(
    [
      { name: "host-lock-state", start: startHostLockStateReporting },
      // Passive mDNS browsing starts with the app so the first nearby search
      // answers from a warm cache instead of waiting for the six-second scan.
      { name: "nearby-browser", start: () => features.remoteAccess.startNearbyBrowser() },
      { name: "schedule-keep-awake", start: () => scheduleKeepAwake.start() },
      {
        name: "discord-presence",
        start: () => {
          closeDiscordPresence = startDiscordPresence(
            features.desktopSettings.getDesktopSettingsStore(),
            countLocalRunningAgents,
          );
        },
      },
      {
        name: "manager-peer-enrollment",
        start: () => {
          void (async () => {
            const { startDesktopManagerPeerEnrollment } = await loadManagerPeerEnrollment();
            closeManagerPeerEnrollment = startDesktopManagerPeerEnrollment((code, cause) => {
              log.warn("[manager-peer-enrollment] administration unavailable", { code, cause });
            });
          })().catch((error) => {
            log.warn("[startup] background service failed to start", {
              name: "manager-peer-enrollment",
              error,
            });
          });
        },
      },
    ],
    {
      report: (name, error) => {
        log.warn("[startup] background service failed to start", { name, error });
      },
    },
  );

  // Turning the agent keep-awake switch on or off applies without waiting for the next poll.
  features.desktopSettings.getDesktopSettingsStore().subscribe(() => {
    void scheduleKeepAwake.refresh();
  });

  // Protocol + IPC handlers and the first window now exist: release any
  // second-instance launches that arrived during cold start.
  bootstrapIsComplete = true;
  resolveBootstrapComplete();

  void import("./features/auto-updater.js")
    .then(({ startAppUpdatePacing }) => startAppUpdatePacing())
    .catch((error) => log.warn("[auto-updater] failed to start update pacing", error));

  if (pendingInternalNavigation) {
    const target = pendingInternalNavigation;
    pendingInternalNavigation = null;
    await desktopWindowOwner.openOrFocusNavigation(target);
  }

  if (pendingAccountReturn) {
    pendingAccountReturn = false;
    focusAmbleCode();
  }

  app.on("activate", () => {
    // The Dock brings a hidden window back; a new one is made only when there is none.
    void desktopWindowOwner.focusPrimary().catch((error) => {
      console.error("Failed to restore a desktop window after activation", error);
    });
  });
}

void runDesktopStartup({
  hasPendingGuiLaunchRequest: Boolean(
    pendingOpenProjectPath ||
    pendingInternalNavigation ||
    pendingInvitationLink ||
    pendingAccountReturn,
  ),
  runCliPassthroughIfRequested,
  inheritLoginShellEnv: () => {
    if (!isMacStoreHost) inheritLoginShellEnv();
  },
  bootstrapGui: bootstrap,
}).catch((error) => {
  const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});

function showDaemonShutdownDialog(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send("paseo:event:quitting", {});
  }
}

let closeVscodium: () => Promise<void> = async () => {};
let closeFileDownloads: () => Promise<void> = async () => {};
let closeFileMedia: () => void = () => {};
async function countLocalRunningAgents(signal?: AbortSignal): Promise<number> {
  const daemon = await features.daemonManager.resolveDesktopDaemonStatus();
  if (daemon.status !== "running" || signal?.aborted) return 0;
  const local = await readLocalDaemonStatus(daemon.home);
  return typeof local.runningAgentCount === "number" ? local.runningAgentCount : 0;
}

// Holds the app awake while an enabled schedule is due, or while agents run with the switch on.
// Adapted from get-bb/bb plugins/keep-awake (MIT); the display may still sleep.
const scheduleKeepAwake = createScheduleKeepAwake({
  blocker: powerSaveBlocker,
  listSchedules: async () =>
    readLocalScheduleSummaries((await features.daemonManager.resolveDesktopDaemonStatus()).home),
  isAgentsKeepAwakeEnabled: async () =>
    (await features.desktopSettings.getDesktopSettingsStore().get()).background
      .keepAwakeWhileAgents === true,
  countRunningAgents: countLocalRunningAgents,
  now: () => new Date(),
  setInterval: (task, ms) => setInterval(task, ms),
  clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
  onError: (error) => log.warn("[schedule-keep-awake] check failed", { error }),
  pollMs: 30_000,
});
let closeManagerPeerEnrollment: ManagerPeerEnrollmentHandle = Object.assign(async () => {}, {
  drainForQuit: async () => "settled" as const,
});
let closeProviderInstall: () => Promise<void> = async () => {};
let closeStreamRelay: () => Promise<void> = async () => {};
let closeElevatedInput: () => void = () => {};
let closePreviewRtc: () => Promise<void> = async () => {};
let closeRecipientConsent: () => void = () => {};
let closeDiscordPresence: () => Promise<void> = async () => {};
app.on("will-quit", () => {
  // Nothing to dispose when the feature modules never loaded (a second instance that quits early).
  if (features) void features.realBrowserProfile.getRealProfileRuntime().dispose();
});

const quitLifecycle = createQuitLifecycle({
  requireConfirmedShutdown: isMacStoreHost,
  app,
  closeTransportSessions: () => {
    if (!features) return;
    features.localTransport.closeAllTransportSessions();
    // Unset when the modules loaded for a quit but start-up never reached initEarlyFeatures().
    if (!earlyFeaturesReady) return;
    void browserProxy.dispose().catch((error) => {
      log.warn("[browser-proxy] failed to dispose browser proxies on quit", error);
    });
  },
  stopDesktopManagedDaemonIfNeeded: async () => {
    // Quitting mid-dictation must not leave the computer muted.
    await outputMute.restoreAll();
    let confirmed = false;
    try {
      await ensureFeatures();
      await features.daemonManager.stopDaemonRecoveryForQuit();
      const drain = await closeManagerPeerEnrollment.drainForQuit(AbortSignal.timeout(5000));
      const disposition = await stopDesktopManagedDaemonOnQuitIfNeeded({
        requireOwnedShutdown: isMacStoreHost,
        settingsStore: features.desktopSettings.getDesktopSettingsStore(),
        isDesktopManagedDaemonRunning: features.daemonManager.isDesktopManagedDaemonRunningSync,
        stopDaemon: features.daemonManager.stopDesktopDaemonForQuit,
        showShutdownFeedback: showDaemonShutdownDialog,
      });
      const result =
        drain === "settled"
          ? disposition
          : { kind: "uncertain" as const, code: "MANAGER_UNAVAILABLE" as const };
      confirmed = result.kind !== "uncertain" && result.kind !== "manager_retained";
      return result;
    } finally {
      if (!isMacStoreHost || confirmed) {
        await closeDiscordPresence();
        // Main sessions are disposable; durable task grants remain with the daemon.
        await closeManagerPeerEnrollment();
        await closeStreamRelay();
        closeElevatedInput();
        await closePreviewRtc();
        await closeProviderInstall();
        await closeFileDownloads();
        closeFileMedia();
        await browserProfilesRuntime?.dispose();
        profileGuestSwitches.dispose();
        ipcMain.removeHandler(features.browserProfiles.BROWSER_PROFILE_GUEST_SWITCH_CHANNEL);
        browserProfilesRuntime = null;
        ipcMain.removeHandler(features.browserProfiles.BROWSER_PROFILES_CHANNEL);
        await closeVscodium();
        await folderGrants?.dispose();
        closeRecipientConsent();
      }
    }
  },
  installAppUpdateOnQuit: async (signal) => {
    let releaseChannel: AppReleaseChannel = "stable";
    try {
      await ensureFeatures();
      releaseChannel = (await features.desktopSettings.getDesktopSettingsStore().get())
        .releaseChannel;
    } catch (error) {
      log.warn(
        "[auto-updater] Failed to read desktop settings on quit, defaulting to stable:",
        error,
      );
    }
    const { installAppUpdateOnQuit } = await import("./features/auto-updater.js");
    return installAppUpdateOnQuit({
      currentVersion: app.getVersion(),
      releaseChannel,
      signal,
    });
  },
  createUpdateDeadlineSignal: () => AbortSignal.timeout(UPDATE_QUIT_DEADLINE_MS),
  onStopError: (error) => {
    log.error("[desktop daemon] failed to stop managed daemon on quit", error);
    if (
      isMacStoreHost &&
      error instanceof Error &&
      error.message === "MAC_APP_STORE_QUIT_STOP_UNCONFIRMED"
    ) {
      desktopRecovery.cancelQuitting();
      features?.daemonManager.resumeDaemonRecoveryAfterCancelledQuit();
      dialog.showErrorBox(
        "Amble is still running",
        "Amble could not confirm that its local host stopped. Your projects remain open. Try quitting again.",
      );
    }
  },
  onUpdateError: (error) => {
    log.error("[auto-updater] failed to validate downloaded update on quit", error);
  },
});

// electron-updater forwards this event through Electron's built-in autoUpdater.
if (!isMacStoreHost)
  electronAutoUpdater.on("before-quit-for-update", () => {
    log.info("[auto-updater] before-quit-for-update", { currentVersion: app.getVersion() });
    quitLifecycle.handleBeforeQuitForUpdate();
  });
app.on("before-quit", quitLifecycle.handleBeforeQuit);
app.on("will-quit", stopHostLockStateReporting);
app.on("will-quit", () => scheduleKeepAwake.stop());
app.on("will-quit", () => features?.remoteAccess.closeNearbyBrowser());
registerExternalQuitSignals({ signals: process, quit: () => app.quit() });

app.on("window-all-closed", () => {
  // A Mac app normally stays in the Dock; with "Keep running" off it quits like elsewhere.
  if (process.platform !== "darwin" || desktopBackground?.quitsWhenAllClosed()) {
    app.quit();
  }
});
