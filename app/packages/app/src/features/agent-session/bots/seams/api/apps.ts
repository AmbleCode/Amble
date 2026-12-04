// Apps a Bot can use. Amble's apps are the host's connections; they are read here with the
// Connections screens. Until then the lists are empty and there is no app directory to browse.
import type {
  App,
  AppDirectoryPage,
  AppPage,
  AppSetup,
  ListAppDirectoryParams,
  ListAppsParams,
} from "../../upstream/base/mobile/src/api/generated/model";
import { ApiError, declined } from "../errors";

export async function listApps(
  _organizationId: string,
  _params?: ListAppsParams,
): Promise<AppPage> {
  return { apps: [], nextCursor: null };
}

export async function getApp(_organizationId: string, appId: string): Promise<App> {
  throw new ApiError(`There is no app ${appId}.`, 404, "APP_NOT_FOUND");
}

export async function listAppDirectory(
  _organizationId: string,
  _params?: ListAppDirectoryParams,
): Promise<AppDirectoryPage> {
  return { entries: [], nextCursor: null, total: 0 };
}

/** Amble connects apps as the host's connections, never through an outside directory or sign-in. */
export async function getAppSetup(_organizationId: string): Promise<AppSetup> {
  return {
    directoryAvailable: false,
    directoryProvider: null,
    redirectUri: null,
    authorizesPerAction: true,
    botsMayCallBack: false,
  };
}

// Apps are added and removed as connections in Amble's Connections settings, never from here.
export const createApp = declined("Adding an app from this screen");
export const replaceApp = declined("Changing an app from this screen");
export const updateApp = declined("Changing an app from this screen");
export const deleteApp = declined("Removing an app from this screen");
export const refreshApp = declined("Refreshing an app from this screen");
export const setAppAccountMode = declined("App account modes");
export const setAppOAuthClient = declined("Signing in to an app");
