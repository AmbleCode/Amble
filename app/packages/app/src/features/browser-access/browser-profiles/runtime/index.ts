/** Non-UI public entry for the existing resident/automation lifecycle. */
export { resolveBrowserIdentity, switchBrowserProfile } from "../model";
export { BrowserProfilesError } from "../contracts";
export type {
  BrowserIdentity,
  BrowserProfilesBridge,
  BrowserProfileGuestSwitchRequest,
} from "../contracts";
