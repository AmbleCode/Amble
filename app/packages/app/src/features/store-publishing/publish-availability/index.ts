/**
 * Whether a connection may publish: the host's publishing grant plus a supported destination.
 * Light on purpose, so the launcher, the Explorer tab strip and the workspace screen can ask
 * without loading the Publish flow (`@/features/store-publishing/store-publish`), which owns the sheet and tab.
 */
import { useSessionStore } from "@/stores/session-store";

export function hasPublishPermission(
  info:
    | {
        permissions?: readonly string[];
        features?: { appActionPolicy?: boolean; publishAllowed?: boolean };
      }
    | null
    | undefined,
): boolean {
  // Previous hosts authorized publishing through daemon.manage. New hosts
  // advertise the separate action policy and explicit publishing grant.
  return (
    info?.features?.publishAllowed !== false &&
    (info?.permissions?.includes("publish.manage") === true ||
      (info?.features?.appActionPolicy !== true &&
        info?.permissions?.includes("daemon.manage") === true))
  );
}

/** Whether this connection may publish the workspace; the sheet and the Explorer tab share it. */
export function useStorePublishAvailability({
  serverId,
  workspaceId,
  localOnly = false,
}: {
  serverId: string;
  workspaceId?: string;
  localOnly?: boolean;
}): boolean {
  return useSessionStore((state) => {
    const info = state.sessions[serverId]?.serverInfo;
    if (!hasPublishPermission(info)) return false;
    const features = info?.features;
    const local = !!workspaceId && features?.localPublish === true;
    return localOnly
      ? local
      : local || features?.storePublish === true || features?.storePublishWeb === true;
  });
}

/**
 * Whether this host offers publishing at all, without a workspace in hand: the grant plus any
 * supported destination. The Explorer's new-tab menu uses it to offer Publish where the Explorer has
 * lost its Publish tab.
 */
export function useStorePublishOffered(serverId: string): boolean {
  return useSessionStore((state) => {
    const info = state.sessions[serverId]?.serverInfo;
    if (!hasPublishPermission(info)) return false;
    const features = info?.features;
    return (
      features?.localPublish === true ||
      features?.storePublish === true ||
      features?.storePublishWeb === true
    );
  });
}
