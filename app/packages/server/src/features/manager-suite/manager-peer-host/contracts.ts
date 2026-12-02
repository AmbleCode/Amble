import type {
  ManagerPeerManagementInput,
  ManagerPeerManagementResult,
} from "@getpaseo/protocol/manager-peer-management";
import type { ManagerRequestContext } from "../manager-host/index.js";

export interface ManagerPeerManagementHost {
  /** Called only through an authenticated human Owner session, never Manager MCP or the peer lane. */
  request(
    input: ManagerPeerManagementInput,
    requestId: string,
    context: ManagerRequestContext,
  ): Promise<ManagerPeerManagementResult>;
}
