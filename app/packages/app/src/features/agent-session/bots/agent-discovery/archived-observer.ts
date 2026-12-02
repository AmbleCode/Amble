import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { useHostLinks } from "../host-sync/links";
import { claimedBotComputer } from "../host-sync/ownership-storage";
import type { DotsData } from "../model";
import type { DotsRepository } from "../repository";
import { archivedBotHistories } from "./archived-history";
import {
  archivedBotCandidates,
  removeArchivedBot,
  type ArchivedBotCandidate,
  type ListedBots,
} from "./archived";

const SCAN_MS = 15_000;
/** A conversation that was not archived is asked about again no sooner than this. */
const RECHECK_MS = 60_000;
/** Whole histories are larger reads: after one completes, the next waits this long. */
const HISTORY_RECHECK_MS = 5 * 60_000;

function listedBots(): ListedBots {
  const listed = new Map<string, ReadonlySet<string>>();
  for (const [serverId, link] of Object.entries(useHostLinks.getState().links)) {
    if (link.kind !== "linked") continue;
    const { phase, remote } = link.controller.getSnapshot();
    if (phase === "ready" && remote) listed.set(serverId, new Set(remote.bots.map((b) => b.id)));
  }
  return listed;
}

/**
 * Drops this device's leftover copy of a Bot once its computer has archived every conversation it
 * had. Reads only on the computer; an unanswered or unknown conversation keeps the Bot.
 */
export function observeArchivedBots(repository: DotsRepository, now = Date.now) {
  const runtime = getHostRuntimeStore();
  const live = new Map<string, number>();
  const nextHistory = new Map<string, number>();
  let busy = false;
  let disposed = false;

  const isArchived = async ({ serverId, agentId }: ArchivedBotCandidate["chats"][number]) => {
    const current = runtime.getSnapshot(serverId);
    const client = current?.client;
    if (!client || !isHostRuntimeConnected(current)) return false;
    const known = useSessionStore.getState().sessions[serverId]?.agents.get(agentId);
    if (known && !known.archivedAt) return false;
    const key = JSON.stringify([serverId, agentId]);
    const asked = live.get(key);
    if (asked !== undefined && now() - asked < RECHECK_MS) return false;
    try {
      const result = await client.fetchAgent({ agentId, timeout: 10000 });
      if (result?.agent.archivedAt) return true;
    } catch {
      // Unreadable is not archived.
    }
    live.set(key, now());
    return false;
  };

  const everyChatArchived = async (candidate: ArchivedBotCandidate) => {
    for (const chat of candidate.chats) if (!(await isArchived(chat))) return false;
    return true;
  };

  const candidatesIn = (data: DotsData) =>
    archivedBotCandidates(data, listedBots(), claimedBotComputer);

  /** Judged again on what is saved now: the answer took a round trip. */
  const remove = (candidate: ArchivedBotCandidate) => {
    if (disposed) return;
    const data = repository.getSnapshot().data;
    const still = candidatesIn(data).find((entry) => entry.dotId === candidate.dotId);
    if (!still || JSON.stringify(still) !== JSON.stringify(candidate)) return;
    repository.change(() => removeArchivedBot(data, still, now()));
  };

  /** A Bot with no saved chat names no conversation to ask about, so the histories are read. */
  const removeWithoutChats = async (candidates: ArchivedBotCandidate[]) => {
    if (!candidates.some(({ dotId }) => now() >= (nextHistory.get(dotId) ?? 0))) return;
    for (const { dotId } of candidates) nextHistory.set(dotId, now() + RECHECK_MS);
    let archived: Awaited<ReturnType<typeof archivedBotHistories>> = null;
    try {
      const receipts = repository.getSnapshot().data.hostSongImports ?? [];
      archived = await archivedBotHistories(listedBots(), receipts);
    } catch {
      // Unreadable is not archived.
    }
    if (!archived) return;
    for (const candidate of candidates) {
      nextHistory.set(candidate.dotId, now() + HISTORY_RECHECK_MS);
      if (archived.get(candidate.dotId)) remove(candidate);
    }
  };

  const scan = async () => {
    const saved = repository.getSnapshot();
    if (busy || disposed || !saved.ready || saved.status !== "saved") return;
    busy = true;
    try {
      const candidates = candidatesIn(saved.data);
      for (const candidate of candidates)
        if (candidate.chats.length && (await everyChatArchived(candidate))) remove(candidate);
      await removeWithoutChats(candidates.filter((candidate) => !candidate.chats.length));
    } finally {
      busy = false;
    }
  };

  const timer = setInterval(() => void scan(), SCAN_MS);
  const stop = repository.subscribe(() => void scan());
  void scan();
  return () => {
    disposed = true;
    clearInterval(timer);
    stop();
  };
}
