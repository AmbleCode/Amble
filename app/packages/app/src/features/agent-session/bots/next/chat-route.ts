// Where a row of the Chats list goes: a Bot's own chat opens that Bot with that chat, and a team
// chat opens the project's Coordinator with its newest chat. Plain data in, a decision out, so the
// frame only has to carry it out.
import type { DotChat, DotsData } from "../model";
import { projectCoordinatorId } from "../project-board/model";
import type { FrameRoute } from "./frame-model";

export type ChatRoute = Extract<
  FrameRoute,
  { kind: "open-room" | "open-conversation" | "open-chat" }
>;

export type ChatRouteOutcome =
  /** The chat is not on this device, or the project is not. */
  | { kind: "missing" }
  /** The project's Coordinator is not made yet and the device holds as many Bots as it can. */
  | { kind: "limit" }
  | {
      kind: "show";
      botId: string;
      /** The chat to open in that Bot's place, when it has one. */
      chat: DotChat | null;
      /** The project whose Coordinator has to be made first, or null when it exists. */
      makeCoordinatorFor: string | null;
    };

function newestChatOf(data: DotsData, botId: string): DotChat | null {
  return (
    data.chats.filter((row) => row.dotId === botId).sort((a, b) => b.createdAt - a.createdAt)[0] ??
    null
  );
}

export function resolveChatRoute(
  route: ChatRoute,
  data: DotsData,
  botLimit: number,
): ChatRouteOutcome {
  if (route.kind === "open-chat") {
    // A row of a Bot's Activity: that Bot, and the chat when it is saved on this device.
    if (!data.dots.some((row) => row.id === route.botId)) return { kind: "missing" };
    const chat =
      data.chats.find((row) => row.dotId === route.botId && row.agentId === route.channelId) ??
      null;
    return { kind: "show", botId: route.botId, chat, makeCoordinatorFor: null };
  }
  if (route.kind === "open-conversation") {
    const chat = data.chats.find(
      (row) => row.draftId === route.channelId || row.agentId === route.channelId,
    );
    if (!chat || !data.dots.some((row) => row.id === chat.dotId)) return { kind: "missing" };
    return { kind: "show", botId: chat.dotId, chat, makeCoordinatorFor: null };
  }
  if (!(data.projects ?? []).some((project) => project.id === route.projectId)) {
    return { kind: "missing" };
  }
  const coordinatorId = projectCoordinatorId(route.projectId);
  const exists = data.dots.some((row) => row.id === coordinatorId);
  if (!exists && data.dots.length >= botLimit) return { kind: "limit" };
  return {
    kind: "show",
    botId: coordinatorId,
    chat: newestChatOf(data, coordinatorId),
    makeCoordinatorFor: exists ? null : route.projectId,
  };
}
