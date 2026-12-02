import { useFetchQuery } from "@/data/query";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { workspaceProjectCapabilities } from "./model";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";

/** Read existing app metadata once per active workspace; listing never starts or shares an app. */
export function useWorkspaceAppCapabilities({
  serverId,
  workspaceId,
  scripts,
  active,
}: {
  serverId: string;
  workspaceId: string;
  scripts: readonly WorkspaceScriptPayload[];
  active: boolean;
}) {
  const configured = workspaceProjectCapabilities(scripts);
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useSessionStore((state) => {
    const info = state.sessions[serverId]?.serverInfo;
    return (
      info?.features?.viewerAppSelection === true &&
      info.permissions?.includes("workspace.write") === true
    );
  });
  const buildVersions = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.viewerAppBuildVersions === true,
  );
  const { data } = useFetchQuery({
    dataShape: "value",
    queryKey: ["workspace-app-capabilities", serverId, workspaceId, buildVersions],
    enabled: active && connected && supported && !!client && !configured.hasApp,
    queryFn: () =>
      client!.viewerApp({
        workspaceId,
        operation: "get",
        ...(buildVersions ? { includeBuildVersions: true as const } : {}),
      }),
    staleTimeMs: 15_000,
    retry: false,
  });
  const hasApp =
    configured.hasApp ||
    (supported && data?.targets.some((target) => target.workspaceId === workspaceId)) === true;
  return {
    ...configured,
    hasApp,
  };
}
