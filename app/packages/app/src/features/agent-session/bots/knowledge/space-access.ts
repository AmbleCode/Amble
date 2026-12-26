// Why a Bot conversation's records are refused, and the Owner's way to change it in place. A
// computer keeps a Bot's skills and records behind a Space grant for the exact conversation. This
// reads that grant and, only on the Owner's yes, adds it through the same actions Bot settings and
// the Space page use. It decides no access itself: the computer checks every request as before.
import type { BotPagesRequest, BotPagesResult } from "@getpaseo/protocol/bot-pages";
import type { BotsPageActions } from "../actions";
import { authorizedSpaceIdsOf, canUseBotsSpace, type Dot, type DotsData } from "../model";
import type { BotsKnowledgeTarget } from "./model";

export interface SpaceChoice {
  id: string;
  name: string;
}

export type SpaceAccessState =
  /** The conversation holds a Space already, so something else refused it. */
  | { kind: "granted" }
  /** The Bot holds a Space on this computer that this conversation was not given. */
  | { kind: "conversation"; spaces: SpaceChoice[] }
  /** The Bot holds no Space on this computer. `spaces` are the ones this computer could give it. */
  | { kind: "bot"; hasSpace: boolean; spaces: SpaceChoice[] };

export interface BotsSpaceAccessPorts {
  inspect(target: BotsKnowledgeTarget): Promise<SpaceAccessState>;
  /** `spaceId` is also given to the Bot; null gives the conversation what the Bot already holds. */
  grant(target: BotsKnowledgeTarget, spaceId: string | null): Promise<void>;
}

export function createBotsSpaceAccess(ports: {
  getData(): DotsData;
  request(serverId: string, request: BotPagesRequest): Promise<BotPagesResult>;
  actions: Pick<BotsPageActions, "setSpaceAccess" | "grantChatPages">;
}): BotsSpaceAccessPorts {
  const botOf = (target: BotsKnowledgeTarget): Dot => {
    const bot = ports.getData().dots.find((dot) => dot.id === target.dotId);
    if (!bot) throw new Error("DOTS_BOT_NOT_FOUND");
    return bot;
  };
  const grantOf = async (target: BotsKnowledgeTarget) => {
    const result = await ports.request(target.serverId, { action: "list_bindings" });
    if (result.type !== "bindings") throw new Error("DOTS_HOST_RESPONSE_INVALID");
    return result.bindings.find((binding) => binding.agentId === target.agentId);
  };
  const inspect = async (target: BotsKnowledgeTarget): Promise<SpaceAccessState> => {
    if ((await grantOf(target))?.spaceIds.length) return { kind: "granted" };
    const bot = botOf(target);
    const here = ports
      .getData()
      .spaces.filter((space) => space.hostBinding?.serverId === target.serverId)
      .map((space) => ({ id: space.id, name: space.name }));
    const held = here.filter((space) => canUseBotsSpace(bot, space.id));
    if (held.length) return { kind: "conversation", spaces: held };
    return { kind: "bot", hasSpace: authorizedSpaceIdsOf(bot).length > 0, spaces: here };
  };
  return {
    inspect,
    async grant(target, spaceId) {
      const chat = ports
        .getData()
        .chats.find((entry) => entry.draftId === target.draftId && entry.dotId === target.dotId);
      if (!chat || chat.agentId !== target.agentId || chat.serverId !== target.serverId)
        throw new Error("DOTS_CHAT_UNRESOLVED");
      if (spaceId && !canUseBotsSpace(botOf(target), spaceId))
        await ports.actions.setSpaceAccess(botOf(target), spaceId, true);
      const mode = (await grantOf(target))?.mode ?? "write";
      try {
        await ports.actions.grantChatPages(chat, botOf(target), mode);
      } catch (error) {
        // The computer may have given it the Bot's new Space itself in the meantime.
        if ((await inspect(target)).kind !== "granted") throw error;
      }
    },
  };
}
