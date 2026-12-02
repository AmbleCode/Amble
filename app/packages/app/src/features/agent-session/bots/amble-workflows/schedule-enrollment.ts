import type { SongRuntimeRequest, SongRuntimeResult } from "@getpaseo/protocol/song-runtime";
import type { BotsConversationTarget, BotsTargetClient } from "./target";

interface BotsScheduleClient extends BotsTargetClient {
  getLastServerInfoMessage?(): { features?: { songRuntime?: boolean } } | null;
  songRuntime?(request: SongRuntimeRequest): Promise<SongRuntimeResult>;
}

/** Register the original conversation before an explicit scheduling action. */
export async function prepareBotsSchedule(
  target: BotsConversationTarget,
  ports: { validate(): Promise<BotsScheduleClient> },
): Promise<void> {
  const client = await ports.validate();
  if (
    client.getLastServerInfoMessage?.()?.features?.songRuntime !== true ||
    typeof client.songRuntime !== "function"
  )
    throw new Error("SONG_SCHEDULE_HOST_UPDATE_REQUIRED");
  const result = await client.songRuntime({
    action: "enroll_agent",
    agentId: target.agentId,
    dotId: target.dotId,
  });
  if ((await ports.validate()) !== client) throw new Error("SONG_WORKFLOW_TARGET_CHANGED");
  if (result.durability !== "confirmed") throw new Error("SONG_SCHEDULE_RUNTIME_UNAVAILABLE");
}
