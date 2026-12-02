import type { ProviderSnapshotEntry } from "../../../server/agent/agent-sdk-types.js";
import type { SessionOutboundMessage } from "../../../server/messages.js";
import type { AmbleRoutingRequest, AmbleRoutingService } from "./service.js";

/**
 * The session's routing adapter. The session keeps identity, cleanup and permission checks;
 * this module owns the request/response contract and the "only an owner may edit" refusal.
 */
export interface AmbleRoutingSessionPorts {
  /** The host routing service, absent on a computer without Amble Routing. */
  service: AmbleRoutingService | undefined;
  /** True while this session may read and edit the routing list. */
  authorized: () => boolean;
  /** True while the caller may create chats (the provider entry is for creation). */
  canCreate: () => boolean;
  emit: (message: SessionOutboundMessage) => void;
  /** A saved list can turn the picker entry on, off or unavailable. */
  refreshProviderCatalog: () => void;
}

export interface AmbleRoutingSession {
  /** True when this session may read and edit the Amble Routing list. */
  allows(): boolean;
  /** Handles one routing RPC; a refusal emits the same bounded error on the wire. */
  handle(message: AmbleRoutingRequest): void;
  /** The `amble-routing` provider-snapshot entry for sessions that may create chats. */
  providerEntry(): ProviderSnapshotEntry | null;
}

export function createAmbleRoutingSession(
  ports: AmbleRoutingSessionPorts,
): AmbleRoutingSession {
  const allows = () => !!ports.service && ports.authorized();

  return {
    allows,
    handle(message) {
      // Authorization already admitted the operation; the owner's authority is rechecked here
      // because a revoked principal must not edit the list on a still-open socket.
      const service = ports.service;
      if (!service || !allows()) {
        ports.emit({
          type: "rpc_error",
          payload: {
            requestId: message.requestId,
            requestType: message.type,
            code: "permission_denied",
            error: "Amble Routing requires computer management access.",
          },
        });
        return;
      }
      ports.emit(service.handle(message));
      // A saved list can turn the picker entry on, off or unavailable.
      if (message.type === "lyre.routing.list.save.request") ports.refreshProviderCatalog();
    },
    providerEntry() {
      if (!ports.service || !ports.canCreate()) return null;
      return ports.service.providerEntry();
    },
  };
}
