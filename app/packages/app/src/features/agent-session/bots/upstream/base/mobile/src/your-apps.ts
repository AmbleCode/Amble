// Stands in for the apps Connections lists. In Amble an app is one of the computer's connections:
// they are added, switched and removed in Amble's own connection settings, so this lists them as the
// computer reports them and offers nothing to add, connect, disconnect or remove, and no directory.
import { listHostApps } from "@/features/agent-session/bots/seams/bindings/apps";
import type { AppSetup } from "./api/generated/model";
import type { AppToAdd, ReturnTo, YourApp } from "./connect-app";

export type YourConnections = {
  apps: YourApp[];
  setup: AppSetup;
  returnTo: ReturnTo;
  toAdd: AppToAdd[];
  lockedDown: boolean;
  mayAdd: boolean;
  mayGiveKey: boolean;
  personal: boolean;
  directoryAvailable: boolean;
  removable: Set<string>;
  requested: Set<string>;
};

const SETUP: AppSetup = {
  directoryAvailable: false,
  directoryProvider: null,
  redirectUri: null,
  authorizesPerAction: true,
  botsMayCallBack: false,
};

/** The computer's connections: on ones need no account here, the rest read as not connected. */
export async function loadYourConnections(): Promise<YourConnections> {
  const apps = await listHostApps();
  return {
    apps: apps.map((app) => ({
      id: app.id,
      title: app.title,
      connect: null,
      standing: app.on ? "on" : "not_connected",
      logo: null,
    })),
    setup: SETUP,
    returnTo: "connections",
    toAdd: [],
    lockedDown: false,
    mayAdd: false,
    mayGiveKey: false,
    personal: true,
    directoryAvailable: false,
    removable: new Set(),
    requested: new Set(),
  };
}
