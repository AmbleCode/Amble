import { Redirect, useLocalSearchParams } from "expo-router";
import {
  buildHostRootRoute,
  buildHostWorkspaceAttentionRoute,
  decodeWorkspaceIdFromPathSegment,
} from "@/utils/host-routes";

export default function WorkspaceAttentionRoute() {
  const params = useLocalSearchParams<{ serverId?: string; workspaceId?: string }>();
  const serverId = typeof params.serverId === "string" ? params.serverId.trim() : "";
  const workspaceId =
    typeof params.workspaceId === "string"
      ? decodeWorkspaceIdFromPathSegment(params.workspaceId)
      : null;
  if (!serverId || !workspaceId) return <Redirect href={buildHostRootRoute(serverId)} />;
  return <Redirect href={buildHostWorkspaceAttentionRoute(serverId, workspaceId)} />;
}
