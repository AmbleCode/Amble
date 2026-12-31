import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import type { DotsData } from "../model";
import { botsToolLeaf, unwrapBotsToolResult } from "./model";

export const isBotsHandoffTool = (name: string) => botsToolLeaf(name) === "handoff_to_bot";

export interface BotsHandoffCardModel {
  state: "sending" | "sent";
  /** The Bot's name on this device, or "" when this device does not know it. */
  name: string;
  task: string;
  /** Opens the other Bot's chat, when this device has it. */
  route: string | null;
}

/** What a `handoff_to_bot` call shows: who got the work and what it was. */
export function botsHandoffCard(
  call: { toolName: string; status: string; detail?: ToolCallDetail },
  data: Pick<DotsData, "dots" | "chats">,
  serverId: string,
): BotsHandoffCardModel | null {
  if (!isBotsHandoffTool(call.toolName) || call.detail?.type !== "unknown") return null;
  const input = call.detail.input as { targetAgentId?: unknown; task?: unknown } | null;
  if (typeof input?.targetAgentId !== "string" || typeof input.task !== "string") return null;
  // A refused or failed hand-off keeps its ordinary row, which says why.
  if (call.status === "completed") {
    const output = unwrapBotsToolResult(call.detail.output) as { outcome?: unknown } | null;
    if (output?.outcome !== "handed_off") return null;
  } else if (call.status !== "running") return null;
  const chat = data.chats.find(
    (row) => row.serverId === serverId && row.agentId === input.targetAgentId,
  );
  return {
    state: call.status === "completed" ? "sent" : "sending",
    name: data.dots.find((dot) => dot.id === chat?.dotId)?.name.trim() ?? "",
    task: input.task.trim(),
    route: chat
      ? `/dots?specialist=${encodeURIComponent(chat.dotId)}&conversation=${encodeURIComponent(chat.draftId)}`
      : null,
  };
}
