import path from "node:path";
import { app } from "electron";
import { resolveHostDistribution } from "@getpaseo/server/host-distribution";

export { PersistentFolderGrants } from "./folder-grants.js";
export { registerRecipientConsentIpc } from "./recipient-consent.js";
export {
  resolveHostDistribution,
  assertHostOperation,
  type HostDistribution,
} from "@getpaseo/server/host-distribution";

export function desktopHostDistribution() {
  return resolveHostDistribution({
    mas: process.mas === true,
    ...(app.isPackaged ? { resourcesPath: process.resourcesPath } : {}),
  });
}

/** Keep the Store host in its own container; never adopt the direct host's home. */
export function configureMacStoreHostHome(): void {
  if (desktopHostDistribution().edition !== "mac-app-store-host") return;
  const home = path.join(app.getPath("userData"), "host");
  process.env.AMBLE_HOME = home;
  process.env.PASEO_HOME = home;
}
