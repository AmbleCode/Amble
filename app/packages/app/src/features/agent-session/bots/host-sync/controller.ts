import equal from "fast-deep-equal/es6";
import {
  type BotResetCounts,
  BotDocumentSchema,
  type BotDocument,
  type BotsRequest,
  type BotsResult,
} from "@getpaseo/protocol/bots";
import type { DotsRepository } from "../repository";
import {
  collections,
  deviceDocument,
  documentIds,
  emptyHostDocument,
  mergeHostDocument,
  rebaseHostDocument,
  resolveHostDocument,
  rowId,
  composeForComputer,
  onlyOwned,
  withLingeringRows,
  type Tracked,
} from "./document";
import { homeOf, type Owns } from "./ownership";

export interface HostSyncCache {
  generation: number;
  document: BotDocument;
  tracked: Tracked;
  migrated: boolean;
  /**
   * The rows this device held when it last looked. A row that is not among them is new here, even
   * when it was made while no sync was running. Absent in records from earlier releases.
   */
  seen?: Tracked;
}
export interface HostSyncSnapshot {
  phase: "loading" | "ready" | "syncing" | "conflict" | "unavailable";
  remote: BotDocument | null;
  migrated: boolean;
  /** Why the last attempt failed, for the person and for support. Null until something fails. */
  detail?: string | null;
}
const POLL_MS = 15_000;

export function createHostSyncController(ports: {
  repository: DotsRepository;
  current(): boolean;
  request(input: BotsRequest): Promise<BotsResult>;
  load(): Promise<HostSyncCache | null>;
  save(cache: HostSyncCache): Promise<void>;
  backup(): Promise<void>;
  serverId: string;
  /** Which rows this computer speaks for. */
  owns: Owns;
  /** The one-time reset of a device whose Bots were merged from several computers. */
  adoption?: { needed(): Promise<boolean>; backup(): Promise<void>; done(): Promise<void> };
}) {
  let state: HostSyncSnapshot = { phase: "loading", remote: null, migrated: false };
  let cache: HostSyncCache = {
    generation: 0,
    document: emptyHostDocument(),
    tracked: documentIds(emptyHostDocument()),
    migrated: false,
  };
  let known = documentIds(deviceDocument(ports.repository.getSnapshot().data));
  /** Which computer each row on this device named last time, to notice a move. */
  const namedHomes = (document: BotDocument) =>
    new Map(
      collections.flatMap((key) =>
        document[key].map((row) => [`${key}:${rowId(row)}`, homeOf(key, row, document)] as const),
      ),
    );
  let homes = namedHomes(deviceDocument(ports.repository.getSnapshot().data));
  /** Whether the saved record has been read; changes before then are found by `seen`. */
  let loaded = false;
  /** Keeps the record, so a restart before the send still knows what has to go up. */
  const keepSeen = () => {
    cache.seen = known;
    void ports.save(cache).catch(() => {});
  };
  /** The rows now on this device, so a later change can be told apart from what was synced in. */
  const remember = () => {
    const local = deviceDocument(ports.repository.getSnapshot().data);
    known = documentIds(local);
    homes = namedHomes(local);
    if (loaded && !closed && !equal(cache.seen, known)) keepSeen();
  };
  /** Marks rows that are new here, or that the person moved to this computer, to be sent. */
  const noteArrivals = () => {
    const local = deviceDocument(ports.repository.getSnapshot().data);
    const ids = documentIds(local);
    const named = namedHomes(local);
    let marked = false;
    for (const key of collections) {
      const arrived = ids[key].filter((id) => {
        const before = homes.get(`${key}:${id}`);
        const moved = named.get(`${key}:${id}`) === ports.serverId && before !== ports.serverId;
        return !known[key].includes(id) || (before !== undefined && moved);
      });
      const added = arrived.filter((id) => !cache.tracked[key].includes(id));
      marked ||= added.length > 0;
      cache.tracked[key] = [...cache.tracked[key], ...added];
    }
    known = ids;
    homes = named;
    if (marked || !equal(cache.seen, known)) keepSeen();
  };
  let closed = false;
  let busy = false;
  let applying = false;
  let migrationPending = false;
  let adoptionPending = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  let retries = 0;
  let conflicts = 0;
  const listeners = new Set<() => void>();
  const current = () => !closed && ports.current();
  const publish = (patch: Partial<HostSyncSnapshot>) => {
    if (patch.phase === "ready") retries = 0;
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  /** The last synced and the incoming document, reduced to the rows this computer speaks for. */
  const owned = (
    data: Parameters<typeof deviceDocument>[0],
    remote: BotDocument,
    since: BotDocument,
  ) => {
    const [, incoming, base] = onlyOwned(ports.owns, [deviceDocument(data), remote, since]);
    return { base, incoming };
  };
  const outgoing = () =>
    composeForComputer({
      data: ports.repository.getSnapshot().data,
      tracked: cache.tracked,
      remote: cache.document,
      serverId: ports.serverId,
      owns: ports.owns,
    });
  /** Once: the computer replaces whatever this device holds for the rows that are its own. */
  const adopt = async (generation: number, document: BotDocument) => {
    await ports.adoption!.backup();
    if (!current()) return;
    const data = ports.repository.getSnapshot().data;
    const base = withLingeringRows(data, cache.document, cache.tracked, ports.serverId);
    const [incoming, previous] = onlyOwned(ports.owns, [document, base]);
    applying = true;
    try {
      const next = resolveHostDocument(data, previous, incoming, cache.tracked, false);
      if (!ports.repository.change(() => next)) throw new Error();
      await ports.repository.flush();
      if (!current()) return;
      if (ports.repository.getSnapshot().status !== "saved") throw new Error();
      cache = { ...cache, generation, document, tracked: documentIds(document) };
      await ports.save(cache);
      await ports.adoption!.done();
      adoptionPending = false;
      if (current()) publish({ phase: "ready", remote: document, migrated: cache.migrated });
    } finally {
      remember();
      applying = false;
    }
  };
  /** `since` is what this device last agreed with the computer. */
  const applyRemote = async (
    generation: number,
    document: BotDocument,
    since: BotDocument = cache.document,
  ) => {
    if (!current()) return;
    if (adoptionPending) return adopt(generation, document);
    const data = ports.repository.getSnapshot().data;
    const { base, incoming } = owned(data, document, since);
    const merged = mergeHostDocument(data, base, incoming);
    if (!merged) {
      await rebase(generation, document, since);
      if (current()) publish({ phase: "ready", remote: document, migrated: cache.migrated });
      return;
    }
    applying = true;
    try {
      if (!ports.repository.change(() => merged)) throw new Error();
      await ports.repository.flush();
      if (!current()) return;
      if (ports.repository.getSnapshot().status !== "saved") throw new Error();
      const remoteIds = documentIds(document);
      for (const key of collections) {
        const removed = new Set(base[key].map(rowId).filter((id) => !remoteIds[key].includes(id)));
        cache.tracked[key] = [
          ...new Set([...cache.tracked[key].filter((id) => !removed.has(id)), ...remoteIds[key]]),
        ];
      }
      cache = { ...cache, generation, document };
      await ports.save(cache);
      if (current()) publish({ phase: "ready", remote: document, migrated: cache.migrated });
    } finally {
      remember();
      applying = false;
    }
  };
  const rebase = async (
    generation: number,
    document: BotDocument,
    since: BotDocument = cache.document,
  ) => {
    await ports.backup();
    if (!current()) return;
    const data = ports.repository.getSnapshot().data;
    const { base, incoming } = owned(data, document, since);
    const rebased = rebaseHostDocument(data, base, incoming);
    applying = true;
    try {
      if (!ports.repository.change(() => rebased)) throw new Error();
      await ports.repository.flush();
      if (!current()) return;
      if (ports.repository.getSnapshot().status !== "saved") throw new Error();
      const ids = documentIds(document);
      cache = {
        ...cache,
        generation,
        document,
        tracked: Object.fromEntries(
          collections.map((key) => [key, [...new Set([...cache.tracked[key], ...ids[key]])]]),
        ) as Tracked,
      };
      await ports.save(cache);
    } finally {
      remember();
      applying = false;
    }
  };
  const fail = (error: unknown) => {
    const detail = error instanceof Error && error.message ? error.message.slice(0, 200) : null;
    console.warn("[bots-sync] sync failed", error);
    publish({ phase: "unavailable", detail });
    retryLater();
  };
  const retryLater = () => {
    clearTimeout(retryTimer);
    const delay = Math.min(60_000, 5_000 * 2 ** retries++);
    retryTimer = setTimeout(() => {
      if (current() && state.phase === "unavailable") void refresh();
    }, delay);
  };
  const refresh = async () => {
    if (busy || !current()) return;
    busy = true;
    publish({ phase: "loading" });
    try {
      const result = await ports.request({ action: "get" });
      if (!current()) return;
      if (result.type !== "document") throw new Error();
      await applyRemote(result.generation, result.document);
      if (current() && state.phase === "ready") schedule();
    } catch (error) {
      if (current()) fail(error);
    } finally {
      busy = false;
    }
  };
  /** Keeps what the computer answered to a save of `sent`. */
  const settleSave = async (generation: number, saved: BotDocument, sent: BotDocument) => {
    cache = { ...cache, migrated: cache.migrated || migrationPending };
    migrationPending = false;
    // The computer can save less than was sent: a Space added to a Bot waits for the Owner. What
    // it kept replaces what was sent here, or this device would send it again and again.
    if (!equal(saved, sent)) return applyRemote(generation, saved, sent);
    cache = { ...cache, generation, document: saved };
    await ports.save(cache);
    if (current()) publish({ phase: "ready", remote: saved, migrated: cache.migrated });
  };
  const sync = async () => {
    if (busy || !current() || state.phase !== "ready") return;
    const snapshot = ports.repository.getSnapshot();
    if (!snapshot.ready || snapshot.status !== "saved") return;
    const parsed = BotDocumentSchema.safeParse(outgoing());
    if (!parsed.success) {
      fail(new Error("The Bots on this device do not match the sync format."));
      return;
    }
    const document = parsed.data;
    if (equal(document, cache.document)) {
      if (migrationPending) {
        cache = { ...cache, migrated: true };
        await ports.save(cache);
        if (current()) publish({ migrated: true });
        migrationPending = false;
      }
      return;
    }
    busy = true;
    publish({ phase: "syncing" });
    try {
      await ports.save(cache);
      if (!current()) return;
      const result = await ports.request({
        action: "save",
        expectedGeneration: cache.generation,
        document,
      });
      if (!current()) return;
      if (result.type === "conflict") {
        // The computer changed first. Replay this device's edits on its latest Bots, then save again.
        const remote = await ports.request({ action: "get" });
        if (!current() || remote.type !== "document" || ++conflicts > 3) throw new Error();
        await rebase(remote.generation, remote.document);
        publish({ phase: "ready", remote: remote.document });
        return;
      }
      // The look has its own action and its own service; a save here always answers with a document.
      if (result.type !== "document") throw new Error();
      conflicts = 0;
      await settleSave(result.generation, result.document, document);
    } catch (error) {
      if (current()) fail(error);
    } finally {
      busy = false;
      if (current() && state.phase === "ready") schedule();
    }
  };
  /**
   * Bots that were on this device before it was linked go up once, after the first successful pull,
   * but only to a computer that has no Bots yet. A device copy is kept first, and the upload is
   * retried on the next start or refresh until the computer acknowledges it.
   */
  const uploadDeviceBots = async () => {
    if (!current() || busy || state.phase !== "ready" || cache.migrated) return;
    try {
      const device = documentIds(deviceDocument(ports.repository.getSnapshot().data));
      const onComputer = documentIds(cache.document);
      // The computer is the source of truth, as it is for workspaces. One that already holds Bots is
      // never given this device's older copy: a Bot removed there is absent, not "new", so pushing
      // the device's rows would bring every removed Bot back. Device-only Bots stay on this device.
      if (onComputer.bots.length > 0) {
        cache = { ...cache, migrated: true };
        await ports.save(cache);
        if (current()) publish({ migrated: true });
        return;
      }
      // A device copy is only worth keeping when something is about to leave this device.
      if (collections.some((key) => device[key].some((id) => !onComputer[key].includes(id))))
        await ports.backup();
      if (!current() || state.phase !== "ready") return;
      cache = { ...cache, tracked: device };
      migrationPending = true;
      await ports.save(cache);
      if (current()) await sync();
    } catch (error) {
      if (current()) fail(error);
    }
  };
  /**
   * The computer is the source of truth, so a linked device keeps listening for its changes the way
   * it does for workspaces: a quiet read on an interval, applied only when the computer's generation
   * moved. It never runs while this device has edits waiting to go up (the push owns that), and it
   * does not flash the loading state.
   */
  const poll = async () => {
    clearTimeout(pollTimer);
    pollTimer = setTimeout(() => void poll(), POLL_MS);
    if (busy || !current() || state.phase !== "ready") return;
    const snapshot = ports.repository.getSnapshot();
    if (!snapshot.ready || snapshot.status !== "saved") return;
    const pending = BotDocumentSchema.safeParse(outgoing());
    if (!pending.success || !equal(pending.data, cache.document)) return;
    busy = true;
    try {
      const result = await ports.request({ action: "get" });
      if (!current() || result.type !== "document") return;
      if (result.generation === cache.generation) return;
      await applyRemote(result.generation, result.document);
    } catch {
      // A missed poll is harmless; the next one or the next push reports a real failure.
    } finally {
      busy = false;
      if (current() && state.phase === "ready") schedule();
    }
  };
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      void sync();
    }, 600);
  }
  const onRepositoryChange = () => {
    if (!current() || applying || !loaded) return;
    noteArrivals();
    if (state.phase === "ready") schedule();
  };
  let stopRepository = () => {};
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async start() {
      try {
        stopRepository();
        stopRepository = ports.repository.subscribe(onRepositoryChange);
        const saved = await ports.load();
        if (!current()) return;
        if (saved) cache = saved;
        const unadopted = ports.adoption ? await ports.adoption.needed() : false;
        // A device that never synced with this computer has nothing to reset.
        adoptionPending = unadopted && saved !== null;
        if (unadopted && saved === null) await ports.adoption!.done();
        if (!current()) return;
        // A reset replaces what this device holds, so nothing is marked to go up across it.
        loaded = true;
        if (saved?.seen && !adoptionPending) {
          known = saved.seen;
          noteArrivals();
        } else {
          remember();
        }
        publish({ migrated: cache.migrated });
        await refresh();
        await uploadDeviceBots();
        if (current() && state.phase === "ready") schedule();
        if (current()) {
          clearTimeout(pollTimer);
          pollTimer = setTimeout(() => void poll(), POLL_MS);
        }
      } catch (error) {
        if (current()) fail(error);
      }
    },
    async refresh() {
      await refresh();
      await uploadDeviceBots();
    },
    sync,
    async resolveConflict(device: boolean) {
      if (!current() || busy || state.phase !== "conflict") return;
      busy = true;
      try {
        const before = ports.repository.getSnapshot().data;
        const remote = await ports.request({ action: "get" });
        if (!current() || remote.type !== "document") return;
        await ports.backup();
        if (!current() || ports.repository.getSnapshot().data !== before) return;
        const { base, incoming } = owned(before, remote.document, cache.document);
        const merged = resolveHostDocument(before, base, incoming, cache.tracked, device);
        applying = true;
        if (!ports.repository.change(() => merged)) throw new Error();
        await ports.repository.flush();
        if (!current()) return;
        if (ports.repository.getSnapshot().status !== "saved") throw new Error();
        const ids = documentIds(remote.document);
        cache = {
          ...cache,
          generation: remote.generation,
          document: remote.document,
          tracked: Object.fromEntries(
            collections.map((key) => [key, [...new Set([...cache.tracked[key], ...ids[key]])]]),
          ) as Tracked,
        };
        await ports.save(cache);
        if (current()) publish({ phase: "ready", remote: remote.document });
      } catch (error) {
        if (current()) fail(error);
      } finally {
        applying = false;
        busy = false;
        remember();
      }
      if (device && current()) await sync();
    },
    /** Bot reset: what the computer would move aside. Null when it has no such Bot. */
    async resetPlan(dotId: string): Promise<BotResetCounts | null> {
      if (!current() || state.phase !== "ready") throw new Error("DOTS_HOST_UNAVAILABLE");
      try {
        const result = await ports.request({ action: "reset_plan", botId: dotId });
        if (result.type !== "reset_plan") throw new Error("DOTS_BOT_RESET_FAILED");
        return result.counts;
      } catch (error) {
        if (error instanceof Error && error.message.includes("BOTS_NOT_SYNCED")) return null;
        throw error;
      }
    },
    /**
     * Bot reset. The computer moves the Bot's data aside and drops its conversation links; this
     * device then takes that document the way it takes any other change made there. Returns the
     * folder on that computer holding what was moved aside.
     */
    async resetBot(dotId: string): Promise<string> {
      if (!current() || busy || state.phase !== "ready") throw new Error("DOTS_HOST_UNAVAILABLE");
      const snapshot = ports.repository.getSnapshot();
      if (!snapshot.ready || snapshot.status !== "saved") throw new Error("DOTS_SAVE_REQUIRED");
      busy = true;
      try {
        const send = (expectedGeneration: number) =>
          ports.request({ action: "reset", expectedGeneration, botId: dotId });
        let result = await send(cache.generation);
        if (result.type === "conflict") {
          const remote = await ports.request({ action: "get" });
          if (!current() || remote.type !== "document") throw new Error("DOTS_HOST_CONFLICT");
          await applyRemote(remote.generation, remote.document);
          result = await send(remote.generation);
        }
        if (result.type !== "reset") throw new Error("DOTS_BOT_RESET_FAILED");
        await applyRemote(result.generation, result.document);
        return result.savedTo;
      } finally {
        busy = false;
        if (current() && state.phase === "ready") schedule();
      }
    },
    /**
     * Explicit removal only. The host deletes the Bot's schedules before it saves the document
     * without the row; a missing row is a leftover copy and deletes nothing.
     */
    async removeBot(dotId: string): Promise<{ removed: boolean; deletedSchedules: number }> {
      if (!current() || busy || state.phase !== "ready") throw new Error("DOTS_HOST_UNAVAILABLE");
      const snapshot = ports.repository.getSnapshot();
      if (!snapshot.ready || snapshot.status !== "saved") throw new Error("DOTS_SAVE_REQUIRED");
      busy = true;
      try {
        await ports.save(cache);
        if (!current()) throw new Error("DOTS_HOST_UNAVAILABLE");
        let removed: { document: BotDocument; generation: number; deletedSchedules: number };
        try {
          let result = await ports.request({
            action: "remove",
            expectedGeneration: cache.generation,
            botId: dotId,
          });
          if (result.type === "conflict") {
            const remote = await ports.request({ action: "get" });
            if (!current() || remote.type !== "document") throw new Error("DOTS_HOST_CONFLICT");
            cache = {
              ...cache,
              generation: remote.generation,
              document: remote.document,
              tracked: documentIds(remote.document),
            };
            await ports.save(cache);
            result = await ports.request({
              action: "remove",
              expectedGeneration: cache.generation,
              botId: dotId,
            });
          }
          if (result.type !== "removed") throw new Error("DOTS_BOT_REMOVE_FAILED");
          removed = {
            generation: result.generation,
            document: result.document,
            deletedSchedules: result.deletedSchedules,
          };
        } catch (error) {
          // A row that is already absent on this computer is a leftover copy, not a removal.
          if (error instanceof Error && error.message.includes("BOTS_NOT_SYNCED"))
            return { removed: false, deletedSchedules: 0 };
          throw error;
        }
        cache = {
          ...cache,
          generation: removed.generation,
          document: removed.document,
          tracked: documentIds(removed.document),
        };
        await ports.save(cache);
        if (current()) publish({ phase: "ready", remote: removed.document });
        return { removed: true, deletedSchedules: removed.deletedSchedules };
      } catch (error) {
        if (current()) fail(error);
        throw error;
      } finally {
        busy = false;
        if (current() && state.phase === "ready") schedule();
      }
    },
    close() {
      closed = true;
      clearTimeout(timer);
      clearTimeout(retryTimer);
      clearTimeout(pollTimer);
      stopRepository();
      listeners.clear();
    },
  };
}
