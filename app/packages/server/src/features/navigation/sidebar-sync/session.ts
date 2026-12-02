import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { SidebarSyncExchangeRequest } from "@getpaseo/protocol/sidebar-sync";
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
): Promise<void> {
  try {
    if (!authorized()) throw new SidebarSyncError("permission_denied");
    if (!host) throw new SidebarSyncError("SIDEBAR_SYNC_UNAVAILABLE");
    const entries = await host.exchange(request.changes, request.seed, authorized);
    if (!authorized()) throw new SidebarSyncError("permission_denied");
    emit({
      type: "sidebar.sync.exchange.response",
      payload: { requestId: request.requestId, entries },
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
