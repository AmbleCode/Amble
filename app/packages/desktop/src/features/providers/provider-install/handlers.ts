import type { ProviderInstaller } from "./installer.js";
interface Sender {
  sender: { getType(): string; mainFrame: unknown };
  senderFrame: unknown;
}
export function createProviderInstallHandler<Event extends Sender>(
  installer: ProviderInstaller,
  trusted: (event: Event) => boolean,
  owner: (event: Event) => number,
  beforeInstall: () => void = () => {},
) {
  return (event: Event, ...args: unknown[]) => {
    if (
      event.sender.getType() !== "window" ||
      !event.senderFrame ||
      event.senderFrame !== event.sender.mainFrame ||
      !trusted(event)
    )
      throw new Error("PROVIDER_INSTALL_UNTRUSTED_REQUEST");
    const request = args[0];
    if (args.length !== 1 || !request || typeof request !== "object" || Array.isArray(request))
      throw new Error("PROVIDER_INSTALL_INVALID_REQUEST");
    const input = request as Record<string, unknown>;
    const keys = Object.keys(input).sort().join(",");
    const id = owner(event);
    if (keys === "action" && input.action === "status") return installer.get(id);
    // The consent flag is the only optional key; it can only turn the question on.
    const consentCapable = keys === "action,consentCapable,providerId,serverId";
    if (consentCapable && input.consentCapable !== true)
      throw new Error("PROVIDER_INSTALL_INVALID_REQUEST");
    if (
      keys === "action,decision,providerId,serverId" &&
      input.action === "consent" &&
      (input.decision === "allow" || input.decision === "deny") &&
      typeof input.providerId === "string" &&
      typeof input.serverId === "string" &&
      /^[A-Za-z0-9_-]{1,200}$/.test(input.serverId)
    ) {
      const job = installer.get(id).job;
      return job?.providerId === input.providerId && job.serverId === input.serverId
        ? installer.respondToConsent(id, input.providerId, input.decision === "allow")
        : installer.get(id);
    }
    if (
      (keys === "action,providerId,serverId" || consentCapable) &&
      typeof input.providerId === "string" &&
      typeof input.serverId === "string" &&
      /^[A-Za-z0-9_-]{1,200}$/.test(input.serverId)
    ) {
      if (input.action === "install") {
        beforeInstall();
        return consentCapable
          ? installer.start(id, input.serverId, input.providerId, false, { consentCapable: true })
          : installer.start(id, input.serverId, input.providerId);
      }
      if (input.action === "cancel") {
        const job = installer.get(id).job;
        return job?.providerId === input.providerId && job.serverId === input.serverId
          ? installer.cancel(id)
          : installer.get(id);
      }
    }
    throw new Error("PROVIDER_INSTALL_INVALID_REQUEST");
  };
}
