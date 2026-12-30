export type HostEdition = "direct" | "mac-app-store-host";

export type HostDistributionOperation =
  | "application-update"
  | "runtime-install"
  | "provider-install"
  | "external-plugin"
  | "system-input"
  | "virtual-display"
  | "external-ide"
  | "cli-install"
  | "store-publish"
  | "account-checkout";

export const MAC_APP_STORE_UNAVAILABLE = "MAC_APP_STORE_UNAVAILABLE";

const explanations: Record<HostDistributionOperation, string> = {
  "application-update": "Update Amble through the Mac App Store.",
  "runtime-install":
    "Additional executable runtimes are unavailable in this Mac App Store edition.",
  "provider-install":
    "Agent software is supplied with this Mac App Store edition. Additional CLI installation is unavailable.",
  "external-plugin":
    "Installing or running external executable plugins is unavailable in this Mac App Store edition.",
  "system-input": "System-wide desktop control is unavailable in this Mac App Store edition.",
  "virtual-display": "Virtual displays are unavailable in this Mac App Store edition.",
  "external-ide": "Downloading a separate IDE is unavailable in this Mac App Store edition.",
  "cli-install":
    "Installing a command in a shared system location is unavailable in this Mac App Store edition.",
  "store-publish":
    "Local store submission tools are unavailable in this Mac App Store edition. Select a supported connected computer.",
  "account-checkout":
    "Purchasing subscriptions is unavailable in this Mac App Store edition. Existing account access is retained.",
};

export interface HostDistribution {
  readonly edition: HostEdition;
  readonly resourcesPath: string | null;
}

export class HostDistributionError extends Error {
  readonly code = MAC_APP_STORE_UNAVAILABLE;
  constructor(readonly operation: HostDistributionOperation) {
    super(`${MAC_APP_STORE_UNAVAILABLE}: ${explanations[operation]}`);
    this.name = "HostDistributionError";
  }
}

/** An edition restriction never grants permission; existing host checks still apply. */
export function assertHostOperation(
  distribution: HostDistribution,
  operation: HostDistributionOperation,
): void {
  if (distribution.edition === "mac-app-store-host") throw new HostDistributionError(operation);
}

/** Call after the existing request authorization and shape validation. */
export function assertHostRequest(
  distribution: HostDistribution,
  request: { type: string; action?: unknown },
): void {
  const operation = restrictedRequestOperation(request.type, request.action);
  if (operation) assertHostOperation(distribution, operation);
}

export function restrictedRequestOperation(
  type: string,
  action?: unknown,
): HostDistributionOperation | null {
  if (type === "provider.install.start.request") return "provider-install";
  if (type.startsWith("daemon.update.")) return "application-update";
  if (
    [
      "plugin.source.install.request",
      "plugin.addon.install.request",
      "plugin.directory.install.request",
      "plugin.source.update.apply.request",
      "plugin.source.update.request",
      "plugin.source.update.preview.request",
      "plugin.source.install.preview.request",
    ].includes(type)
  )
    return "external-plugin";
  if (
    type === "native.preview.control.request" &&
    ["setup-install", "project-prepare"].includes(String(action))
  )
    return "runtime-install";
  if (
    [
      "publish.store.install.request",
      "publish.store.release.request",
      "publish.store.action.request",
      "publish.script.run.request",
      "publish.script.save.request",
      "publish.script.delete.request",
      "publish.script.version_step.request",
      "publish.desktop.run.request",
      "publish.web.install.request",
      "publish.web.run.request",
      "publish.web.setup.request",
      "publish.web.phone.request",
    ].includes(type)
  )
    return "store-publish";
  if (type === "stream.desktop.native-input.request") return "system-input";
  if (type === "stream.desktop.virtual.create.request") return "virtual-display";
  return null;
}
