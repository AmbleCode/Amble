import type { SongSpecialistsRequest } from "@getpaseo/protocol/song-specialists";
import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { hostSupportsFeature } from "@/runtime/host-features";
import { useSessionStore } from "@/stores/session-store";

function sharingClient(serverId: string) {
  const runtime = getHostRuntimeStore();
  const session = useSessionStore.getState().sessions[serverId];
  const client = runtime.getClient(serverId);
  if (
    !client ||
    !isHostRuntimeConnected(runtime.getSnapshot(serverId)) ||
    !hostSupportsFeature(session?.serverInfo, "songSpecialists")
  )
    throw new Error("SONG_SPECIALISTS_UNAVAILABLE");
  return client;
}
export async function requestSharedBotsSpecialists(
  serverId: string,
  request: SongSpecialistsRequest,
) {
  const client = sharingClient(serverId);
  const result = await client.songSpecialists(request);
  if (sharingClient(serverId) !== client) throw new Error("SONG_SPECIALISTS_UNAVAILABLE");
  return result;
}
export async function sharedBotsProjects(serverId: string) {
  const client = sharingClient(serverId);
  const result = await client.listProjects();
  if (sharingClient(serverId) !== client) throw new Error("SONG_SPECIALISTS_UNAVAILABLE");
  return result.projects.map((row) => ({ id: row.projectId, name: row.projectDisplayName }));
}
