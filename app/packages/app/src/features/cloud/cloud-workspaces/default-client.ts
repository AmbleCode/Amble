import type { CloudWorkspaceBridgeRequest } from "@getpaseo/protocol/cloud-workspaces";
import {
  getAccountAccessToken,
  getAccountBridge,
  getAccountSessionGeneration,
} from "@/features/account-billing/account/session/index";
import { getElectronHost } from "@/desktop/electron/host";
import {
  createCloudWorkspacesBridgeClient,
  createCloudWorkspacesClient,
  type CloudWorkspacesClient,
} from "./client";
import { configuredCloudControlEndpoint } from "./config";

/**
 * The one account-scoped Cloud client used by the settings panel and the
 * automatic failover watcher. Desktop prefers Main's bridge so the local Web
 * Access gate and account bearer stay in Main; an older bridge stays
 * unavailable rather than bypassing that gate through direct HTTPS.
 */
export function createDefaultCloudWorkspacesClient(): CloudWorkspacesClient | null {
  const account = getAccountBridge();
  if (account && "cloudWorkspaces" in account && typeof account.cloudWorkspaces === "function") {
    const request = account.cloudWorkspaces as (
      input: CloudWorkspaceBridgeRequest,
    ) => Promise<unknown>;
    return createCloudWorkspacesBridgeClient({ request: (input) => request.call(account, input) });
  }
  if (getElectronHost()) return null;
  const endpoint = configuredCloudControlEndpoint();
  return endpoint
    ? createCloudWorkspacesClient({
        endpoint,
        getAccessToken: getAccountAccessToken,
        getSessionGeneration: getAccountSessionGeneration,
      })
    : null;
}
