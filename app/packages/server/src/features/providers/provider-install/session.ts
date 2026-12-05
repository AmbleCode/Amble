import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import { providerInstallFailure } from "./failures.js";
import type { HostProviderInstallation } from "./service.js";

export type ProviderInstallRequest = Extract<
  SessionInboundMessage,
  { type: `provider.install.${string}` }
>;

export type ProviderInstallResponseType =
  | "provider.install.status.response"
  | "provider.install.start.response"
  | "provider.install.consent.response"
  | "provider.install.cancel.response";

/**
 * The session-side owner of managed provider installation. The session keeps authentication and
 * the installer owner; this handler owns request routing, response shaping and error mapping.
 */
export interface ProviderInstallSessionPorts {
  /** The host installer, absent when provider installation is disabled on this host. */
  installation: HostProviderInstallation | undefined;
  /** Host-owner check, re-read for every request on a still-open socket. */
  allows: () => boolean;
  /** Per-session identity the installer uses to revoke this owner's access. */
  owner: string;
  emit: (message: SessionOutboundMessage) => void;
  warn: (context: { err: unknown; operation: string }, message: string) => void;
}

export interface ProviderInstallSession {
  /** True when this message belongs to the provider-install family. */
  handles(message: SessionInboundMessage): boolean;
  dispatch(message: SessionInboundMessage): Promise<void> | undefined;
}

function isProviderInstallRequest(
  message: SessionInboundMessage,
): message is ProviderInstallRequest {
  return message.type.startsWith("provider.install.");
}

export function createProviderInstallSession(
  ports: ProviderInstallSessionPorts,
): ProviderInstallSession {
  async function run(
    installer: HostProviderInstallation,
    message: ProviderInstallRequest,
  ): Promise<void> {
    try {
      if (!ports.allows()) throw new Error("PROVIDER_INSTALL_FORBIDDEN");
      const owner = ports.owner;
      let result;
      if (message.type === "provider.install.status.request") {
        result = await installer.status(owner, message.includeUpdates === true);
      } else if (message.type === "provider.install.start.request") {
        result = await installer.start(
          owner,
          message.providerId,
          message.update === true,
          message.consentCapable === true,
        );
      } else if (message.type === "provider.install.consent.request") {
        result = installer.respondToConsent(
          owner,
          message.providerId,
          message.decision === "allow",
        );
      } else {
        result = installer.cancel(owner, message.providerId);
      }
      const type = message.type.replace(".request", ".response") as ProviderInstallResponseType;
      ports.emit({ type, payload: { requestId: message.requestId, ...result } });
    } catch (error) {
      ports.warn({ err: error, operation: message.type }, "Provider install request failed");
      const failure = providerInstallFailure(error);
      ports.emit({
        type: "rpc_error",
        payload: {
          requestId: message.requestId,
          requestType: message.type,
          error: failure.message,
          code: failure.code,
        },
      });
    }
  }

  return {
    handles: (message) => !!ports.installation && isProviderInstallRequest(message),
    dispatch(message) {
      const installer = ports.installation;
      if (!installer || !isProviderInstallRequest(message)) return undefined;
      switch (message.type) {
        case "provider.install.status.request":
        case "provider.install.start.request":
        case "provider.install.consent.request":
        case "provider.install.cancel.request":
          return run(installer, message);
        default:
          return undefined;
      }
    },
  };
}
