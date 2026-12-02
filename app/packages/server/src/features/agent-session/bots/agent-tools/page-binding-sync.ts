import type { SongBotDocument } from "@getpaseo/protocol/song-bots";
import type { SongAgentBinding } from "@getpaseo/protocol/song-pages";
import type { BotsPagesAccess, BotsPagesService } from "../pages/index.js";

/**
 * Space page tools do not read the Bots document. They read the host Pages store: the Space has to
 * be linked to this computer, and the conversation needs its own binding (`bind_agent`). A grant
 * that only changes `authorizedSpaceIds` therefore leaves the conversation with
 * SONG_PAGES_DENIED and an empty `list_authorized_spaces`. This module carries an exact grant or
 * revocation from the document into the Pages store.
 */
export interface PageBindingSyncPorts {
  /** This computer. A Space linked to another one is never bound here. */
  serverId: string;
  pages: Pick<BotsPagesService, "execute">;
  /** Owner-level access that is also allowed to bind this agent. */
  access: BotsPagesAccess;
}

export interface PageBindingSync {
  /** What the owner must also be told before approving a grant of these Spaces; may be empty. */
  notice(document: SongBotDocument, spaceIds: readonly string[]): string;
  /**
   * Owner approval only. Links each named Space that no computer holds yet to this one (an empty
   * page store; device-only pages stay on the device) and returns the document recording that.
   */
  link(document: SongBotDocument, spaceIds: readonly string[]): Promise<SongBotDocument>;
  /** Adds exactly the named, authorized Spaces to one conversation. Never removes access. */
  grant(input: {
    agentId: string;
    dotId: string;
    document: SongBotDocument;
    spaceIds: readonly string[];
    /** The default the owner chose with this grant, if any. */
    defaultSpaceId?: string;
  }): Promise<void>;
  /**
   * Removes the named Spaces (or all of them) from every conversation bound as this Bot, or only
   * from the named conversations when `agentIds` is given.
   */
  revoke(input: {
    dotId: string;
    document: SongBotDocument;
    spaceIds: readonly string[] | "all";
    agentIds?: readonly string[];
  }): Promise<void>;
}

const UNSET_MODE = "write" as const;

export function createPageBindingSync(ports: PageBindingSyncPorts): PageBindingSync {
  const { access, pages } = ports;

  async function bindings() {
    const listed = await pages.execute(access, { action: "list_bindings" });
    if (listed.type !== "bindings") throw new Error("SONG_PAGES_UNAVAILABLE");
    return listed.bindings;
  }

  async function hostSpaceIds() {
    const listed = await pages.execute(access, { action: "list_spaces" });
    if (listed.type !== "spaces") throw new Error("SONG_PAGES_UNAVAILABLE");
    return new Set(listed.spaces.map((space) => space.id));
  }

  /** Writes only a real change: a new binding revision cancels the conversation's running turn. */
  async function save(
    as: BotsPagesAccess,
    existing: SongAgentBinding | undefined,
    next: Omit<SongAgentBinding, "revision">,
  ) {
    if (
      existing &&
      existing.dotId === next.dotId &&
      existing.defaultSpaceId === next.defaultSpaceId &&
      existing.spaceIds.length === next.spaceIds.length &&
      existing.spaceIds.every((id) => next.spaceIds.includes(id))
    )
      return;
    await pages.execute(as, {
      action: "bind_agent",
      ...next,
      expectedRevision: existing?.revision ?? 0,
    });
  }

  return {
    notice(document, spaceIds) {
      const named = document.spaces.filter((space) => spaceIds.includes(space.id));
      const names = (rows: typeof named) => rows.map((space) => space.name || space.id).join(", ");
      const unlinked = named.filter((space) => !space.hostBinding);
      const elsewhere = named.filter(
        (space) => space.hostBinding && space.hostBinding.serverId !== ports.serverId,
      );
      return [
        unlinked.length ? `; links ${names(unlinked)} to this computer` : "",
        elsewhere.length
          ? `; no page access here to ${names(elsewhere)} (linked to another computer)`
          : "",
      ].join("");
    },

    async link(document, spaceIds) {
      const wanted = new Set(spaceIds);
      const unlinked = document.spaces.filter(
        (space) => wanted.has(space.id) && !space.hostBinding,
      );
      if (!unlinked.length) return document;
      const onHost = await hostSpaceIds();
      for (const space of unlinked) {
        if (onHost.has(space.id)) continue;
        await pages.execute(access, {
          action: "link_space",
          spaceId: space.id,
          name: space.name,
          description: space.description,
        });
      }
      return {
        ...document,
        spaces: document.spaces.map((space) =>
          unlinked.includes(space)
            ? { ...space, hostBinding: { serverId: ports.serverId, spaceId: space.id } }
            : space,
        ),
      };
    },

    async grant({ agentId, dotId, document, spaceIds, defaultSpaceId }) {
      const bot = document.bots.find((row) => row.id === dotId);
      if (!bot) return;
      const authorized = new Set(bot.authorizedSpaceIds ?? (bot.spaceId ? [bot.spaceId] : []));
      const current = (await bindings()).find((row) => row.agentId === agentId);
      const onHost = await hostSpaceIds();
      /** The page store's id for an authorized Space held by this computer. */
      const hostIdOf = (spaceId: string) => {
        const space = document.spaces.find((row) => row.id === spaceId);
        if (!authorized.has(spaceId) || space?.hostBinding?.serverId !== ports.serverId)
          return null;
        const hostId = space.hostBinding.spaceId ?? space.id;
        return onHost.has(hostId) ? hostId : null;
      };
      const kept = current?.dotId === dotId ? current : undefined;
      const added = spaceIds.map(hostIdOf).filter((id): id is string => id !== null);
      const next = [...new Set([...(kept?.spaceIds ?? []), ...added])];
      if (!current && !next.length) return;
      const chosen = defaultSpaceId ? hostIdOf(defaultSpaceId) : null;
      // A first binding takes the Bot's default when that Space is part of it.
      const initial = !current && bot.spaceId ? hostIdOf(bot.spaceId) : null;
      const fallback = chosen ?? kept?.defaultSpaceId ?? initial;
      await save(access, current, {
        agentId,
        dotId,
        spaceIds: next,
        defaultSpaceId: fallback && next.includes(fallback) ? fallback : null,
        mode: current?.mode ?? UNSET_MODE,
      });
    },

    async revoke({ dotId, document, spaceIds, agentIds }) {
      const removed =
        spaceIds === "all"
          ? null
          : new Set(
              spaceIds.map(
                (id) => document.spaces.find((row) => row.id === id)?.hostBinding?.spaceId ?? id,
              ),
            );
      // Taking access away must not depend on the conversation still being runnable: an archived
      // one would otherwise keep its Spaces and have them again when restored.
      const narrowing: BotsPagesAccess = { ...access, authorizeAgent: async () => true };
      let failure: { error: unknown } | null = null;
      for (const current of await bindings()) {
        if (current.dotId !== dotId) continue;
        if (agentIds && !agentIds.includes(current.agentId)) continue;
        const next = removed ? current.spaceIds.filter((id) => !removed.has(id)) : [];
        if (next.length === current.spaceIds.length) continue;
        try {
          await save(narrowing, current, {
            agentId: current.agentId,
            dotId,
            spaceIds: next,
            defaultSpaceId:
              current.defaultSpaceId && next.includes(current.defaultSpaceId)
                ? current.defaultSpaceId
                : null,
            mode: current.mode,
          });
        } catch (error) {
          // Keep revoking the other conversations, then report that one could not be changed.
          failure ??= { error };
        }
      }
      if (failure) throw failure.error;
    },
  };
}
