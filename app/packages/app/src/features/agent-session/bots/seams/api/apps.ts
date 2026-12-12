// Apps a Bot can use. Amble's apps are the host's connections (its registered tool servers). They
// are listed here as the host reports them and never changed: a connection is added, switched and
// removed in Amble's own connection settings, which the host checks, and there is no app directory.
import type {
  App,
  AppDirectoryPage,
  AppPage,
  AppSetup,
  ListAppDirectoryParams,
  ListAppsParams,
} from "../../upstream/base/mobile/src/api/generated/model";
import { ApiError, declined } from "../errors";
import { readBotAccess } from "./shared";
import { keepAsWritten } from "../../kit/strings/own-words";

/** One of the computer's connections, as Connections lists it. */
export interface HostApp {
  id: string;
  title: string;
  /** The computer has it switched on and can run it. */
  on: boolean;
}

/** The bound computer's connections; none when it has none or will not say. */
export async function listHostApps(): Promise<HostApp[]> {
  const access = await readBotAccess();
  if (!access) return [];
  keepAsWritten(...access.connections.map((connection) => connection.name));
  return access.connections
    .map((connection) => ({
      id: connection.name,
      title: connection.name,
      on: connection.allowed && connection.supported,
    }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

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
export async function createApp(..._args: unknown[]): Promise<App> {
  return declined("Adding an app from this screen")();
}
export const replaceApp = declined("Changing an app from this screen");
export const updateApp = declined("Changing an app from this screen");
export const deleteApp = declined("Removing an app from this screen");
export const refreshApp = declined("Refreshing an app from this screen");
export const setAppAccountMode = declined("App account modes");
export const setAppOAuthClient = declined("Signing in to an app");
