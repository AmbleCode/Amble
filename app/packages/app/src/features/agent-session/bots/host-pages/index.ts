import type { SongPagesRequest, SongPagesResult } from "@getpaseo/protocol/song-pages";
import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { hostSupportsFeature } from "@/runtime/host-features";
import { useSessionStore } from "@/stores/session-store";

/** The flag describes this connected peer's handlers, never a local assumption. */
export function supportsBotsPages(serverId: string): boolean {
  const session = useSessionStore.getState().sessions[serverId];
  return (
    hostSupportsFeature(session?.serverInfo, "songPages") &&
    isHostRuntimeConnected(getHostRuntimeStore().getSnapshot(serverId))
  );
}

/** Keep every operation on the explicitly chosen computer through its existing client. */
export async function requestBotsPages(
  serverId: string,
  request: SongPagesRequest,
): Promise<SongPagesResult> {
  if (!supportsBotsPages(serverId)) throw new Error("SONG_PAGES_UNAVAILABLE");
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(serverId);
  if (!client) throw new Error("SONG_PAGES_UNAVAILABLE");
  const result = await client.songPages(request);
  // A committed write may exist even if its connection disappears. The caller
  // retains its request/review identity and must recover it, never infer a retry.
  if (!supportsBotsPages(serverId) || runtime.getClient(serverId) !== client)
    throw new Error("SONG_PAGES_RESULT_UNCERTAIN");
  return result;
}
