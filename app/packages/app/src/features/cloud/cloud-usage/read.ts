import type { CloudWorkspaceMeter } from "@getpaseo/protocol/cloud-workspaces";
import { getAccountSessionGeneration } from "@/features/account-billing/account";
import {
  CloudClientError,
  createDefaultCloudWorkspacesClient,
} from "@/features/cloud/cloud-workspaces";

/** The one read: the account's meter through the existing Cloud client and its gates. */
export async function readCloudUsage(): Promise<CloudWorkspaceMeter> {
  const client = createDefaultCloudWorkspacesClient();
  if (!client) throw new CloudClientError("CLOUD_SETUP_REQUIRED");
  const generation = getAccountSessionGeneration();
  const meter = await client.request({ action: "meter" });
  // A reply that outlived its sign-in belongs to another account.
  if (generation !== getAccountSessionGeneration())
    throw new CloudClientError("CLOUD_SESSION_CHANGED");
  return meter;
}
