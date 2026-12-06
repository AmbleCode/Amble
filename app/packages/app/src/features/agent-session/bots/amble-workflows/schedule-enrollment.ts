import type { BotRuntimeRequest, BotRuntimeResult } from "@getpaseo/protocol/bot-runtime";
import type { BotsConversationTarget, BotsTargetClient } from "./target";

interface BotsScheduleClient extends BotsTargetClient {
  getLastServerInfoMessage?(): { features?: { botRuntime?: boolean } } | null;
  botRuntime?(request: BotRuntimeRequest): Promise<BotRuntimeResult>;
}

/** Register the original conversation before an explicit scheduling action. */
export async function prepareBotsSchedule(
  target: BotsConversationTarget,
  ports: { validate(): Promise<BotsScheduleClient> },
): Promise<void> {
  const client = await ports.validate();
  if (
    client.getLastServerInfoMessage?.()?.features?.botRuntime !== true ||
    typeof client.botRuntime !== "function"
  )
    throw new Error("BOT_SCHEDULE_HOST_UPDATE_REQUIRED");
  const result = await client.botRuntime({
    action: "enroll_agent",
    agentId: target.agentId,
    dotId: target.dotId,
  });
  if ((await ports.validate()) !== client) throw new Error("BOT_WORKFLOW_TARGET_CHANGED");
  if (result.durability !== "confirmed") throw new Error("BOT_SCHEDULE_RUNTIME_UNAVAILABLE");
}
