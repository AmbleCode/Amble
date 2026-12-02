import { LYRE_ROUTING_DIAGNOSTIC_CODES } from "@getpaseo/protocol/amble-routing";
import {
  AmbleRoutingError,
  type AmbleRoutingClient,
  type AmbleRoutingErrorKind,
  type AmbleRoutingList,
  type AmbleRoutingListSnapshot,
  type AmbleRoutingHealth,
  type AmbleRoutingUsageEntry,
} from "./types";

interface RoutingEnvelope<T> {
  error: { code: string; message: string } | null;
  list?: T | null;
  entries?: AmbleRoutingUsageEntry[];
  activeEntryId?: string;
  health?: AmbleRoutingHealth;
}

/** The three RPC methods the app needs from the daemon client. */
export interface AmbleRoutingDaemonClient {
  getAmbleRoutingList(): Promise<RoutingEnvelope<AmbleRoutingListSnapshot>>;
  saveAmbleRoutingList(input: {
    list: AmbleRoutingList;
    expectedRevision?: string;
  }): Promise<RoutingEnvelope<AmbleRoutingListSnapshot>>;
  getAmbleRoutingUsage(): Promise<RoutingEnvelope<never>>;
}

function kindForCode(code: string): AmbleRoutingErrorKind {
  switch (code) {
    case LYRE_ROUTING_DIAGNOSTIC_CODES.REVISION_CONFLICT:
      return "conflict";
    case "permission_denied":
      return "denied";
    default:
      return "failed";
  }
}

/** Maps a thrown transport or RPC error to the small set of states the view distinguishes. */
export function toRoutingError(error: unknown): AmbleRoutingError {
  if (error instanceof AmbleRoutingError) return error;
  const code = (error as { code?: unknown } | null)?.code;
  const name = (error as { name?: unknown } | null)?.name;
  const message = error instanceof Error ? error.message : undefined;
  if (name === "DaemonConnectionError") {
    // A timed-out save may still have reached the host, so it is not "offline".
    return code === "DAEMON_REQUEST_TIMEOUT"
      ? new AmbleRoutingError("unknown", message, code)
      : new AmbleRoutingError("offline", message);
  }
  if (typeof code === "string") return new AmbleRoutingError(kindForCode(code), message, code);
  return new AmbleRoutingError("failed", message);
}

async function call<T>(request: () => Promise<RoutingEnvelope<T>>): Promise<RoutingEnvelope<T>> {
  let response: RoutingEnvelope<T>;
  try {
    response = await request();
  } catch (error) {
    throw toRoutingError(error);
  }
  if (response.error) {
    throw new AmbleRoutingError(
      kindForCode(response.error.code),
      response.error.message,
      response.error.code,
    );
  }
  return response;
}

/** The only place the daemon RPC is mapped to the feature's client interface. */
export function createHostAmbleRoutingClient(daemon: AmbleRoutingDaemonClient): AmbleRoutingClient {
  return {
    async getList() {
      const response = await call(() => daemon.getAmbleRoutingList());
      if (!response.list) throw new AmbleRoutingError("failed");
      return response.list;
    },
    async saveList(list, expectedRevision) {
      const response = await call(() => daemon.saveAmbleRoutingList({ list, expectedRevision }));
      if (!response.list) throw new AmbleRoutingError("failed");
      return response.list;
    },
    async getUsage() {
      const response = await call(() => daemon.getAmbleRoutingUsage());
      return {
        entries: response.entries ?? [],
        activeEntryId: response.activeEntryId,
        ...(response.health ? { health: response.health } : {}),
      };
    },
  };
}
