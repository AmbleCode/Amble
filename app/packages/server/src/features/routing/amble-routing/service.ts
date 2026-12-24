import {
  AMBLE_ROUTING_DIAGNOSTIC_CODES,
  type AmbleRoutingStrategy,
} from "@amble/protocol/amble-routing";
import type { RoutingStart } from "./creation.js";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import type { AmbleRoutingCoordinator } from "./coordinator.js";
import { RoutingListError } from "./list-store.js";

export type AmbleRoutingRequest = Extract<
  SessionInboundMessage,
  {
    type:
      | "amble.routing.list.get.request"
      | "amble.routing.list.save.request"
      | "amble.routing.usage.get.request";
  }
>;
export type AmbleRoutingResponse = Extract<
  SessionOutboundMessage,
  {
    type:
      | "amble.routing.list.get.response"
      | "amble.routing.list.save.response"
      | "amble.routing.usage.get.response";
  }
>;

export function isAmbleRoutingRequest(message: { type: string }): message is AmbleRoutingRequest {
  return (
    message.type === "amble.routing.list.get.request" ||
    message.type === "amble.routing.list.save.request" ||
    message.type === "amble.routing.usage.get.request"
  );
}

function activeEntryField(id: string | null): { activeEntryId?: string } {
  return id === null ? {} : { activeEntryId: id };
}

function errorOf(error: unknown): { code: string; message: string } {
  if (error instanceof RoutingListError) return { code: error.code, message: error.message };
  return {
    code: AMBLE_ROUTING_DIAGNOSTIC_CODES.UNAVAILABLE,
    message: "Amble Routing is not available right now.",
  };
}

/**
 * RPC logic for the routing list and usage. The caller (the session) has already authorized the
 * operation; nothing here reads credentials, and a failure never echoes provider output.
 */
export class AmbleRoutingService {
  constructor(private readonly coordinator: AmbleRoutingCoordinator) {}

  /** Where a new `amble-routing` chat starts. Null when no entry can run. */
  resolveCreation(strategy?: AmbleRoutingStrategy): RoutingStart | null {
    return this.coordinator.resolveCreationStart(strategy);
  }

  /** The `amble-routing` provider-snapshot entry (one model, no entry list). */
  providerEntry() {
    return this.coordinator.providerEntry();
  }

  handle(message: AmbleRoutingRequest): AmbleRoutingResponse {
    const requestId = message.requestId;
    switch (message.type) {
      case "amble.routing.list.get.request":
        return {
          type: "amble.routing.list.get.response",
          payload: { requestId, list: this.coordinator.listSnapshot(), error: null },
        };
      case "amble.routing.list.save.request":
        try {
          this.coordinator.saveList(message.list, message.expectedRevision);
          return {
            type: "amble.routing.list.save.response",
            payload: { requestId, list: this.coordinator.listSnapshot(), error: null },
          };
        } catch (error) {
          return {
            type: "amble.routing.list.save.response",
            payload: { requestId, list: null, error: errorOf(error) },
          };
        }
      case "amble.routing.usage.get.request":
        return {
          type: "amble.routing.usage.get.response",
          payload: {
            requestId,
            entries: this.coordinator.usageEntries(),
            ...activeEntryField(this.coordinator.activeEntryId()),
            health: this.coordinator.health(),
            connections: this.coordinator.connectionUsage(),
            error: null,
          },
        };
    }
  }
}
