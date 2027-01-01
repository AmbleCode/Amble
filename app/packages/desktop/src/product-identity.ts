// Amble desktop identity policy: display name, storage identity and profile directory.
import path from "node:path";
import { mkdirSync } from "node:fs";

export function prepareDesktopProfile(userDataPath: string): string {
  mkdirSync(userDataPath, { recursive: true });
  return userDataPath;
}

interface DesktopStorageHost {
  setPath(name: string, value: string): void;
  setAppLogsPath(value: string): void;
}

/** Apply before Electron readiness and before initializing file logging. */
export function configureDesktopStorage(host: DesktopStorageHost, userDataPath: string): void {
  const profile = prepareDesktopProfile(userDataPath);
  const logs = prepareDesktopProfile(path.join(profile, "logs"));
  host.setPath("userData", profile);
  host.setPath("sessionData", profile);
  host.setAppLogsPath(logs);
}

// The renderer cannot read Electron's app metadata from its sandbox, and the bundled
// amble-version.json is only as current as the last renderer export. Main hands the
// installed version over as a launch argument so the app reports what is installed.
// preload.ts inlines this prefix; preload-sandbox.test.ts guards the drift.
export const APP_VERSION_ARGUMENT_PREFIX = "--amble-app-version=";

export function appVersionArgument(version: string): string {
  return `${APP_VERSION_ARGUMENT_PREFIX}${version}`;
}

export interface DesktopProductIdentityInput {
  appDataPath: string | (() => string);
  appNameOverride?: string;
  userDataOverride?: string;
  worktreeName?: string | null;
}

/** The name people see: window titles, menus, About, dialogs. */
export const DESKTOP_DISPLAY_NAME = "Amble";

/**
 * Storage identity, not a display name. Electron derives the macOS keychain item and
 * the Linux secret-service entry ("<app name> Safe Storage") from app.setName(), after
 * main runs, so renaming it would orphan the stored account session and client identity.
 * macOS helper apps are located from the bundle's CFBundleName (productName), not from
 * this value. Show DESKTOP_DISPLAY_NAME instead.
 */
export const DESKTOP_STORAGE_APP_NAME = "Lyre Studio";

export const DESKTOP_PROFILE_NAME = "Amble Desktop";
export const PREVIOUS_DESKTOP_PROFILE_NAME = "Lyre Foundation";

export function resolveDesktopProductIdentity(input: DesktopProductIdentityInput) {
  const appNameOverride = input.appNameOverride?.trim();
  const appName = appNameOverride || DESKTOP_STORAGE_APP_NAME;
  const displayName = appNameOverride || DESKTOP_DISPLAY_NAME;
  const forcedPath = input.userDataOverride?.trim();
  if (forcedPath)
    return { appName, displayName, userDataPath: forcedPath, previousUserDataPath: null };
  const suffix = input.worktreeName ? `-${input.worktreeName}` : "";
  // Not "Amble": that folder already holds Electron's logs.
  const profileName = `${appNameOverride || DESKTOP_PROFILE_NAME}${suffix}`;
  const appDataPath =
    typeof input.appDataPath === "function" ? input.appDataPath() : input.appDataPath;
  const userDataPath = path.join(appDataPath, profileName);
  // COMPAT(ambleProfileName): profile-rename.ts moves this folder to `userDataPath`.
  const previousUserDataPath = appNameOverride
    ? null
    : path.join(appDataPath, `${PREVIOUS_DESKTOP_PROFILE_NAME}${suffix}`);
  return { appName, displayName, userDataPath, previousUserDataPath };
}
