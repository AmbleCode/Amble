import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { generateMessageId } from "@/types/stream";
import { isArtifactsClient, type ArtifactsPorts } from "./client";

/**
 * Reads the live host each call, so a reconnect, a revoke or an older host simply
 * stops further requests. The client method refuses unadvertised hosts.
 */
export function createArtifactsPorts(serverId: string): ArtifactsPorts {
  const read = () => {
    const runtime = getHostRuntimeStore().getSnapshot(serverId);
    const sessions =
      (useSessionStore.getState as (() => { sessions?: Record<string, unknown> }) | undefined)?.()
        ?.sessions ?? {};
    const info = (sessions[serverId] as { serverInfo?: { features?: unknown } } | undefined)
      ?.serverInfo;
    const features = info?.features as
      | { artifacts?: boolean; artifactPageData?: boolean; artifactKeptFiles?: boolean }
      | undefined;
    return {
      client: runtime?.connectionStatus === "online" ? runtime.client : null,
      supported: features?.artifacts === true,
      pageData: features?.artifactPageData === true,
      keptFiles: features?.artifactKeptFiles === true,
    };
  };
  return {
    supports: () => {
      const host = read();
      return host.supported && isArtifactsClient(host.client);
    },
    supportsPageData: () => read().pageData,
    supportsKeptFiles: () => read().keptFiles && isArtifactsClient(read().client),
    async request(request) {
      const { client } = read();
      if (!isArtifactsClient(client)) throw new Error("ARTIFACTS_UNAVAILABLE");
      return client.artifacts(request);
    },
    newRequestId: () => `artifacts_${generateMessageId()}`,
  };
}
