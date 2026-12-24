// Amble: feature modules that pull zod, the client library or the daemon files stay out of the
// main entry's static import graph (see desktop-startup.test.ts). They load one after another, alongside
// Electron's own start-up, then main.ts reaches them through the object this returns.
//
// Each loader is a dynamic import, so a module is evaluated only once, at the point main.ts
// first needs it.
const loaders: { readonly [K in keyof Features]: () => Promise<Features[K]> } = {
  fileDownloads: () => import("./features/file-previews/file-downloads/index.js"),
  fileMedia: () => import("./features/file-previews/file-media/index.js"),
  daemonManager: () => import("./daemon/daemon-manager.js"),
  daemonControl: () => import("@getpaseo/server/daemon-control"),
  browserProfiles: () => import("./features/browser-access/browser-profiles/index.js"),
  providerInstall: () => import("./features/providers/provider-install/index.js"),
  vscodium: () => import("./features/app-development/vscodium/index.js"),
  account: () => import("./features/account-billing/account/index.js"),
  remoteAccess: () => import("./features/remote-routes/remote-access/index.js"),
  clientPreview: () => import("./features/mobile-viewer/client-preview/index.js"),
  streamRelay: () => import("./features/remote-desktop/stream-relay/index.js"),
  previewAuthentication: () => import("./features/mobile-viewer/preview-authentication/index.js"),
  localTransport: () => import("./daemon/local-transport.js"),
  notifications: () => import("./features/notifications.js"),
  menu: () => import("./features/menu.js"),
  screenAsk: () => import("./features/screen-ask/index.js"),
  floatingLiveCard: () => import("./features/agent-session/floating-live-card/index.js"),
  workOnThisComputer: () => import("./features/work-on-this-computer/desktop.js"),
  desktopSettings: () => import("./settings/desktop-settings-electron.js"),
  browserAutomationIpc: () => import("./features/browser-access/browser-automation/ipc.js"),
  browserAutomation: () => import("./features/browser-access/browser-automation/register.js"),
  browserDisplayFeature: () =>
    import("./features/app-development/browser-display-feature/index.js"),
  browserDeviceEmulation: () =>
    import("./features/browser-access/browser-device-emulation/index.js"),
  realBrowserProfile: () => import("./features/browser-access/real-browser-profile/index.js"),
  browserProxy: () => import("./features/browser-proxy/index.js"),
};

export interface Features {
  readonly fileDownloads: typeof import("./features/file-previews/file-downloads/index.js");
  readonly fileMedia: typeof import("./features/file-previews/file-media/index.js");
  readonly daemonManager: typeof import("./daemon/daemon-manager.js");
  readonly daemonControl: typeof import("@getpaseo/server/daemon-control");
  readonly browserProfiles: typeof import("./features/browser-access/browser-profiles/index.js");
  readonly providerInstall: typeof import("./features/providers/provider-install/index.js");
  readonly vscodium: typeof import("./features/app-development/vscodium/index.js");
  readonly account: typeof import("./features/account-billing/account/index.js");
  readonly remoteAccess: typeof import("./features/remote-routes/remote-access/index.js");
  readonly clientPreview: typeof import("./features/mobile-viewer/client-preview/index.js");
  readonly streamRelay: typeof import("./features/remote-desktop/stream-relay/index.js");
  readonly previewAuthentication: typeof import("./features/mobile-viewer/preview-authentication/index.js");
  readonly localTransport: typeof import("./daemon/local-transport.js");
  readonly notifications: typeof import("./features/notifications.js");
  readonly menu: typeof import("./features/menu.js");
  readonly screenAsk: typeof import("./features/screen-ask/index.js");
  readonly floatingLiveCard: typeof import("./features/agent-session/floating-live-card/index.js");
  readonly workOnThisComputer: typeof import("./features/work-on-this-computer/desktop.js");
  readonly desktopSettings: typeof import("./settings/desktop-settings-electron.js");
  readonly browserAutomationIpc: typeof import("./features/browser-access/browser-automation/ipc.js");
  readonly browserAutomation: typeof import("./features/browser-access/browser-automation/register.js");
  readonly browserDisplayFeature: typeof import("./features/app-development/browser-display-feature/index.js");
  readonly browserDeviceEmulation: typeof import("./features/browser-access/browser-device-emulation/index.js");
  readonly realBrowserProfile: typeof import("./features/browser-access/real-browser-profile/index.js");
  readonly browserProxy: typeof import("./features/browser-proxy/index.js");
}

/**
 * Evaluates every start-up feature module once. They load one after another: several of them
 * reach the same ES module (the daemon files) through `require`, and Node refuses a `require`
 * of a module that a parallel `import()` is still loading (ERR_REQUIRE_ESM_RACE_CONDITION).
 */
export async function loadFeatures(): Promise<Features> {
  const names = Object.keys(loaders) as (keyof typeof loaders)[];
  const entries: [string, unknown][] = [];
  for (const name of names) {
    entries.push([name, await loaders[name]()]);
  }
  return Object.fromEntries(entries) as unknown as Features;
}

/** Loaded after the first window is shown; nothing in that window waits for it. */
export function loadManagerPeerEnrollment() {
  return import("./features/manager-suite/manager-peer-enrollment/index.js");
}
