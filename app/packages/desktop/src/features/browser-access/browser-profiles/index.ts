export { BrowserProfilesManager } from "./manager.js";
export { createDesktopBrowserProfilesRuntime } from "./desktop-runtime.js";
export { createBrowserProfilesCallerGate } from "./caller.js";
export {
  createBrowserProfileGuestSwitches,
  BROWSER_PROFILE_GUEST_SWITCH_CHANNEL,
} from "./guest-switch.js";
export type {
  BrowserProfilesDependencies,
  ProfileSession,
  ProfilesStore,
  ProfilesMetadata,
} from "./manager.js";
export { installBrowserProfilesIpc, BROWSER_PROFILES_CHANNEL } from "./integration.js";
export type { BrowserProfilesIpcOptions } from "./integration.js";
export { createBrowserProfilesStore, readBrowserCookieFile } from "./storage.js";
export { createBrowserProfileSessionAdapter } from "./session-adapter.js";
export type { CookieInspector, ElectronProfileSession } from "./session-adapter.js";
export { BrowserProfilesError } from "./contracts.js";
export type {
  BrowserIdentity,
  CookieImportReview,
  CookieOmission,
  BrowserProfilesRequest,
  BrowserProfilesResponse,
  BrowserProfilesBridge,
} from "./contracts.js";
export type { BrowserProfileGuestSwitchRequest } from "./contracts.js";
