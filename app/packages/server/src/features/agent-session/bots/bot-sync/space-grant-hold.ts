import { isDeepStrictEqual } from "node:util";
import { BotsRequestSchema, type BotDocument } from "@getpaseo/protocol/bots";
import {
  settingsSpaceGrantPayload,
  settingsSpaceGrantStamp,
  spaceHostTarget,
} from "../agent-tools/space-grant.js";
import type { OwnerApprovalService } from "../owner-approvals/index.js";
import { BOTS_MAX_BYTES, type BotsAccess, type BotsService } from "./service.js";

/** A client's access to the Bots document. */
export interface BotsClientAccess extends BotsAccess {
  /**
   * COMPAT(botSpaceGrantHold): the client understands that a save can come back without a Space it
   * added. Any other client is answered with its own document, so it does not send it again and
   * again; it reads the computer's Bots when they next change.
   */
  holdsSpaceGrants?: boolean;
}

/** The Bots document as a client's session reaches it. */
export interface BotsClientDocument {
  execute(
    access: BotsClientAccess | null,
    input: unknown,
    signal?: AbortSignal,
  ): ReturnType<BotsService["execute"]>;
}

type Bot = BotDocument["bots"][number];

const spacesOf = (bot: Bot) => bot.authorizedSpaceIds ?? (bot.spaceId ? [bot.spaceId] : []);

/**
 * A saved Space keeps pointing at the same Space on the computer, whether or not a Bot holds it
 * right now: access to it may be given back, or be waiting for the Owner.
 */
function keepHostTargets(previous: BotDocument, next: BotDocument): BotDocument["spaces"] {
  return next.spaces.map((space) => {
    const before = previous.spaces.find((row) => row.id === space.id);
    if (!before || spaceHostTarget(before) === spaceHostTarget(space)) return space;
    const { hostBinding: _next, ...rest } = space;
    return {
      ...rest,
      ...(before.hostBinding === undefined ? {} : { hostBinding: before.hostBinding }),
    };
  });
}

/**
 * The document a client's save may write at once: everything it asked for except a Space a Bot did
 * not have. A Bot that is new here had none.
 */
export function holdAddedSpaces(previous: BotDocument, next: BotDocument) {
  const added: Array<{ botId: string; spaceId: string; makeDefault: boolean }> = [];
  const bots = next.bots.map((bot) => {
    const before = previous.bots.find((row) => row.id === bot.id);
    const held = new Set(before ? spacesOf(before) : []);
    const wanted = spacesOf(bot);
    const extra = wanted.filter((spaceId) => !held.has(spaceId));
    if (!extra.length) return bot;
    for (const spaceId of extra)
      added.push({ botId: bot.id, spaceId, makeDefault: bot.spaceId === spaceId });
    const kept = wanted.filter((spaceId) => held.has(spaceId));
    const fallback = before?.spaceId && kept.includes(before.spaceId) ? before.spaceId : null;
    const spaceId = bot.spaceId !== null && !kept.includes(bot.spaceId) ? fallback : bot.spaceId;
    return { ...bot, spaceId, authorizedSpaceIds: kept };
  });
  return {
    document: { ...next, bots, spaces: keepHostTargets(previous, next) },
    added,
  };
}

/**
 * What clients are served. Adding a Space to a Bot is not applied by a save: it is raised as an
 * Owner approval (`grant_space`). Removing one applies at once. Host owners write through
 * `BotsService` itself.
 */
export function createSpaceGrantHold(
  service: Pick<BotsService, "execute">,
  ports: {
    approvals: Pick<OwnerApprovalService, "prepare">;
    /** Host log; ids only. */
    diagnose(detail: { botId: string; spaceId: string }): void;
  },
): BotsClientDocument {
  /** True when the request is waiting for the Owner. */
  async function raise(
    document: BotDocument,
    grant: ReturnType<typeof holdAddedSpaces>["added"][number],
  ): Promise<boolean> {
    const bot = document.bots.find((row) => row.id === grant.botId);
    const space = document.spaces.find((row) => row.id === grant.spaceId);
    if (!bot || !space) return false;
    // A Space whose name could stand for another one on the computer says which one it is.
    const target = spaceHostTarget(space);
    const where = target === space.id ? "" : ` (${target} on the computer)`;
    try {
      await ports.approvals.prepare({
        kind: "grant_space",
        targetBotId: bot.id,
        preparedBy: "owner",
        summary: `Let ${bot.name || bot.id} use ${space.name || space.id}${where}`,
        stamp: settingsSpaceGrantStamp(document, bot.id, space.id),
        payload: settingsSpaceGrantPayload(bot.id, space.id, grant.makeDefault),
      });
      return true;
    } catch {
      // Nothing was granted; adding the Space again raises it again.
      ports.diagnose({ botId: grant.botId, spaceId: grant.spaceId });
      return false;
    }
  }

  return {
    async execute(access: BotsClientAccess | null, input, signal) {
      const parsed = BotsRequestSchema.safeParse(input);
      // Anything else, including every refusal, is answered by the service itself.
      if (
        !parsed.success ||
        parsed.data.action !== "save" ||
        Buffer.byteLength(JSON.stringify(input)) > BOTS_MAX_BYTES
      )
        return service.execute(access, input, signal);
      const request = parsed.data;
      const current = await service.execute(access, { action: "get" }, signal);
      if (current.type !== "document") return current;
      if (current.generation !== request.expectedGeneration)
        return { type: "conflict", generation: current.generation };
      const held = holdAddedSpaces(current.document, request.document);
      if (isDeepStrictEqual(held.document, request.document))
        return service.execute(access, input, signal);
      const saved = isDeepStrictEqual(held.document, current.document)
        ? current
        : await service.execute(access, { ...request, document: held.document }, signal);
      if (saved.type !== "document") return saved;
      let waiting = true;
      for (const grant of held.added) waiting = (await raise(saved.document, grant)) && waiting;
      // Without a request for every held Space, no client is told it was saved.
      if (access?.holdsSpaceGrants || !waiting) return saved;
      return { ...saved, document: request.document };
    },
  };
}
