import { IMPORTED_CHAT_ID_PREFIX } from "@getpaseo/protocol/bots-compat-aliases";
import type { BotDocument } from "@getpaseo/protocol/bots";
import type { AgentSubscriber } from "../../../../server/agent/agent-manager.js";
import type { PageBindingSync } from "./page-binding-sync.js";

/**
 * Carries the Owner's Space grants in the Bots document to each Bot conversation's Pages binding.
 *
 * The Space page tools read the Pages binding, not the document. Without this, a Space the Owner
 * ticks in Bots settings reaches no conversation (only an approved `assign_bot` grant binds one),
 * so existing chats and every scheduled run see `[]` and BOT_PAGES_DENIED.
 *
 * A new binding revision cancels the conversation's run, so access is only added while the
 * conversation is idle: after an Owner save, at host start, and when a turn ends. It adds only the
 * Spaces the Bot is authorized for that this computer holds; it never links a Space to this
 * computer. Spaces the Owner takes away (or a removed Bot's, or a deleted or moved chat's) are
 * removed at once, running or not.
 */
export interface SpaceAccessFollowPorts {
  serverId: string;
  sync: Pick<PageBindingSync, "grant" | "revoke">;
  document(): Promise<BotDocument>;
  /** This computer's runtime enrollment of Bot conversations. */
  enrollments(): Promise<ReadonlyArray<{ agentId: string; dotId: string }>>;
  /** True for a saved, unarchived conversation with no run a binding change would cancel. */
  idle(agentId: string): Promise<boolean>;
  /** Host log; codes and ids only. */
  diagnose(code: string, detail: Record<string, string>): void;
}

/** `draftId` prefix of chats the app copied from agent labels (app `agent-discovery/reconcile.ts`). */
const LABEL_IMPORT_PREFIX = IMPORTED_CHAT_ID_PREFIX;

const authorizedOf = (bot: BotDocument["bots"][number]) =>
  bot.authorizedSpaceIds ?? (bot.spaceId ? [bot.spaceId] : []);

/** Chats the person made for a Bot on this computer; label imports are not among them. */
const madeChats = (document: BotDocument, serverId: string) =>
  document.chats.flatMap((chat) =>
    chat.agentId && chat.serverId === serverId && !chat.draftId.startsWith(LABEL_IMPORT_PREFIX)
      ? [{ agentId: chat.agentId, dotId: chat.dotId }]
      : [],
  );

/**
 * Which Bot each conversation is, for granting access: this computer's runtime enrollment, or else a
 * chat the person made for that Bot here. Agent labels are never read, because labels never
 * establish grants (protocol `bot-creation.ts`) and agent tools can set them.
 */
export async function botConversations(
  ports: Pick<SpaceAccessFollowPorts, "serverId" | "enrollments">,
  document: BotDocument,
) {
  const rows = [...madeChats(document, ports.serverId), ...(await ports.enrollments())];
  // Enrollment comes last, so it wins over a saved chat that names another Bot.
  return new Map(rows.map((row) => [row.agentId, row.dotId]));
}

/** What a Bot's conversations may be given; a save that leaves it unchanged adds nothing. */
function grantKey(document: BotDocument, serverId: string, dotId: string): string {
  const bot = document.bots.find((row) => row.id === dotId);
  if (!bot) return "";
  const spaces = authorizedOf(bot)
    .map((id) => {
      const space = document.spaces.find((row) => row.id === id);
      return `${id}@${space?.hostBinding?.serverId ?? ""}`;
    })
    .sort();
  const chats = madeChats(document, serverId)
    .flatMap((chat) => (chat.dotId === dotId ? [chat.agentId] : []))
    .sort();
  return JSON.stringify([spaces, chats]);
}

function mergeSpaces(previous: BotDocument, next: BotDocument) {
  const ids = new Set(next.spaces.map((space) => space.id));
  return [...next.spaces, ...previous.spaces.filter((space) => !ids.has(space.id))];
}

const detailOf = (error: unknown) =>
  error instanceof Error ? error.message.slice(0, 120) : "unknown";

export function createSpaceAccessFollow(ports: SpaceAccessFollowPorts) {
  /** One notice per conversation and Space: the state repeats until the Owner acts. */
  const noted = new Set<string>();
  const noteOnce = (code: string, detail: Record<string, string>) => {
    const key = `${code}:${detail.agentId ?? ""}:${detail.spaceId ?? ""}`;
    if (noted.has(key)) return;
    if (noted.size > 2000) noted.clear();
    noted.add(key);
    ports.diagnose(code, detail);
  };
  let disposed = false;
  /** One change at a time, so a grant already under way cannot land after a later removal. */
  let tail: Promise<unknown> = Promise.resolve();
  const serial = (work: () => Promise<void>) => {
    const run = tail.then(() => (disposed ? undefined : work()));
    tail = run.catch(() => {});
    return run;
  };

  /** The authorized Spaces this computer holds; the rest are explained in the host log. */
  const heldSpaces = (document: BotDocument, agentId: string, dotId: string) => {
    const bot = document.bots.find((row) => row.id === dotId);
    return (bot ? authorizedOf(bot) : []).filter((spaceId) => {
      const space = document.spaces.find((row) => row.id === spaceId);
      if (!space) return false;
      if (space.hostBinding?.serverId === ports.serverId) return true;
      const code = space.hostBinding ? "BOT_PAGES_SPACE_ELSEWHERE" : "BOT_PAGES_SPACE_NOT_LINKED";
      noteOnce(code, { agentId, dotId, spaceId });
      return false;
    });
  };

  const addOne = async (document: BotDocument, agentId: string, dotId: string) => {
    try {
      const spaceIds = heldSpaces(document, agentId, dotId);
      // A busy conversation gets them when its turn ends.
      if (!spaceIds.length || !(await ports.idle(agentId)) || disposed) return;
      await ports.sync.grant({ agentId, dotId, document, spaceIds });
    } catch (error) {
      noteOnce("BOT_PAGES_FOLLOW_FAILED", { agentId, error: detailOf(error) });
    }
  };

  /** Adds access to the chosen Bot conversations. A failure adds nothing and is logged. */
  const add = async (chosen: (agentId: string, dotId: string) => boolean) => {
    try {
      const document = await ports.document();
      for (const [agentId, dotId] of await botConversations(ports, document))
        if (chosen(agentId, dotId)) await addOne(document, agentId, dotId);
    } catch (error) {
      noteOnce("BOT_PAGES_FOLLOW_FAILED", { error: detailOf(error) });
    }
  };

  const removeOne = async (
    document: BotDocument,
    dotId: string,
    spaceIds: string[] | "all",
    agentIds?: string[],
  ) => {
    try {
      await ports.sync.revoke({ dotId, document, spaceIds, ...(agentIds ? { agentIds } : {}) });
    } catch (error) {
      ports.diagnose("BOT_PAGES_REVOKE_FAILED", { dotId, error: detailOf(error) });
    }
  };

  /** The Bot the host enrolled each agent as; unreadable enrollment revokes as if none were. */
  const enrolledBots = async () => {
    try {
      return new Map((await ports.enrollments()).map((row) => [row.agentId, row.dotId]));
    } catch (error) {
      ports.diagnose("BOT_PAGES_FOLLOW_FAILED", { error: detailOf(error) });
      return new Map<string, string>();
    }
  };

  /**
   * A person-made chat is what makes an unenrolled conversation a Bot's. When the Owner deletes
   * that chat or moves it to another Bot, the conversation loses the old Bot's Spaces at once,
   * whatever the new Bot holds here. Only enrollment as that same Bot keeps them. Rows are compared
   * as (agent, Bot) pairs because one agent can have rows for several Bots.
   */
  const removeUnlinkedChats = async (
    document: BotDocument,
    previous: BotDocument,
    next: BotDocument,
  ) => {
    const pair = (row: { agentId: string; dotId: string }) =>
      JSON.stringify([row.agentId, row.dotId]);
    const kept = new Set(madeChats(next, ports.serverId).map(pair));
    const unlinked = madeChats(previous, ports.serverId).filter((row) => !kept.has(pair(row)));
    if (!unlinked.length) return;
    const enrolled = await enrolledBots();
    const byBot = new Map<string, string[]>();
    for (const { agentId, dotId } of unlinked)
      if (enrolled.get(agentId) !== dotId) byBot.set(dotId, [...(byBot.get(dotId) ?? []), agentId]);
    for (const [dotId, agentIds] of byBot) await removeOne(document, dotId, "all", agentIds);
  };

  const remove = async (previous: BotDocument, next: BotDocument) => {
    // `previous` names the computer's id for a Space the new document dropped.
    const document = { ...next, spaces: mergeSpaces(previous, next) };
    for (const before of previous.bots) {
      const after = next.bots.find((row) => row.id === before.id);
      const kept = new Set(after ? authorizedOf(after) : []);
      const removed = after ? authorizedOf(before).filter((id) => !kept.has(id)) : "all";
      if (removed === "all" || removed.length) await removeOne(document, before.id, removed);
    }
    await removeUnlinkedChats(document, previous, next);
  };

  return {
    /** A conversation's turn ended: give it what the Owner granted its Bot meanwhile. */
    follow: (agentId: string) => serial(() => add((candidate) => candidate === agentId)),
    /** Host start: conversations whose grant predates this host or was missed while it was off. */
    followAll: () => serial(() => add(() => true)),
    afterOwnerSave: (previous: BotDocument, next: BotDocument) =>
      serial(async () => {
        await remove(previous, next);
        const key = (document: BotDocument, id: string) => grantKey(document, ports.serverId, id);
        const changed = new Set(
          next.bots.map((bot) => bot.id).filter((id) => key(previous, id) !== key(next, id)),
        );
        if (changed.size) await add((_agentId, dotId) => changed.has(dotId));
      }),
    dispose() {
      disposed = true;
    },
  };
}

/**
 * Calls back when a conversation goes from running to idle: the moment its binding can change
 * without cancelling anything.
 */
export function watchTurnEnds(
  agents: {
    subscribe(callback: AgentSubscriber, options?: { replayState?: boolean }): () => void;
  },
  ended: (agentId: string) => void,
): () => void {
  const running = new Set<string>();
  return agents.subscribe(
    (event) => {
      if (event.type !== "agent_state") return;
      const { id, lifecycle } = event.agent;
      if (lifecycle === "running") running.add(id);
      else if (running.delete(id) && lifecycle === "idle") ended(id);
    },
    { replayState: false },
  );
}
