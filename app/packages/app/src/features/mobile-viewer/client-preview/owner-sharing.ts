import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { ClientPreviewBridge } from "./contracts";

export type PreviewSharingPort = Pick<
  ClientPreviewBridge,
  "hostState" | "viewerApps" | "streamSources" | "approve"
>;

/** The selected authenticated session owns transport; no local-host bridge or credentials. */
export function createRemotePreviewSharing(
  client: Pick<DaemonClient, "getPreviewAccessState" | "approvePreviewAccess">,
): PreviewSharingPort {
  let state: Awaited<ReturnType<typeof client.getPreviewAccessState>> | null = null;
  return {
    async hostState() {
      state = await client.getPreviewAccessState();
      return state;
    },
    async viewerApps() {
      return { selections: (state ?? (await client.getPreviewAccessState())).selections };
    },
    async streamSources() {
      return (state ?? (await client.getPreviewAccessState())).streamSources;
    },
    approve: (input) => client.approvePreviewAccess(input),
  };
}
