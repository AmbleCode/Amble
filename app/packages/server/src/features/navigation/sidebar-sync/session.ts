import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import {
  withoutSidebarListEntries,
  type SidebarSyncExchangeRequest,
} from "@getpaseo/protocol/sidebar-sync";
import {
  SidebarSyncError,
  type SidebarSyncHost,
  type SidebarSyncAuthorization,
} from "./service.js";

export async function handleSidebarSyncExchange(
  request: SidebarSyncExchangeRequest,
  host: SidebarSyncHost | undefined,
  authorized: SidebarSyncAuthorization,
  emit: (message: SessionOutboundMessage) => void,
  /** Whether this session is the host owner's. Pins and list order need it. */
  ownsLists: () => boolean,
): Promise<void> {
  try {
    if (!authorized()) throw new SidebarSyncError("permission_denied");
    if (!host) throw new SidebarSyncError("SIDEBAR_SYNC_UNAVAILABLE");
    const asked = request.lists === true && ownsLists();
    const stored = await host.exchange(
      asked ? request.changes : withoutSidebarListEntries(request.changes),
      asked || !request.seed ? request.seed : withoutSidebarListEntries(request.seed),
      authorized,
    );
    if (!authorized()) throw new SidebarSyncError("permission_denied");
    const lists = asked && ownsLists();
    const entries = lists ? stored : withoutSidebarListEntries(stored);
    emit({
      type: "sidebar.sync.exchange.response",
      payload: { requestId: request.requestId, entries, ...(lists ? { lists } : {}) },
    });
  } catch (error) {
    const code = error instanceof SidebarSyncError ? error.code : "SIDEBAR_SYNC_UNAVAILABLE";
    emit({
      type: "rpc_error",
      payload: {
        requestId: request.requestId,
        requestType: request.type,
        code,
        error: code,
      },
    });
  }
}
