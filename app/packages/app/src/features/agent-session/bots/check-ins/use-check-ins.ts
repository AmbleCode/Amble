import { useCallback, useEffect, useRef, useState } from "react";
import { useHostFeature } from "@/runtime/host-features";
import {
  getHostRuntimeStore,
  isHostRuntimeConnected,
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
} from "@/runtime/host-runtime";
import { getDeviceTimeZone } from "@/utils/device-timezone";
import { prepareBotsSchedule } from "../amble-workflows/schedule-enrollment";
import { stageWorkOnIt } from "./work-on-it";
import { botsConversationTarget, validateBotsConversationTarget } from "../amble-workflows/target";
import type { RunFrequencyPreset } from "../bot-dock/run-frequency";
import type { Dot, DotChat } from "../model";
import {
  buildCheckInPrompt,
  checkInDraftError,
  checkInSubjectKey,
  DuplicateCheckInError,
  findDuplicateCheckIn,
  type CheckInItem,
  checkInName,
  checkInRow,
  CHECK_IN_LIST_MAX,
  classifyCheckInError,
  cronForCadence,
  isCheckInSchedule,
  latestResult,
  type CheckInDraft,
  type CheckInFailure,
  type CheckInResult,
  type CheckInRow,
  type ExistingCheckIn,
  isCheckInUnanswered,
  recentResults,
} from "./model";
import { cleanLearned, readLearned, withFeedback, writeLearned } from "./learned";

/** Creates in flight, by chat and subject: a second card for the same subject waits its turn. */
const inFlightCreates = new Set<string>();
const RECENT_RUNS = 5;

type ScheduleClient = NonNullable<ReturnType<typeof useHostRuntimeClient>>;

/**
 * Saves the same answer on every check-in of this chat. `learn` changes the learned points; without
 * it only the answer time is recorded.
 */
async function answerCheckIns(
  client: ScheduleClient,
  agentId: string,
  learn?: (points: string[]) => string[],
): Promise<void> {
  const list = await client.scheduleList();
  if (list.error) throw new Error(list.error);
  const mine = list.schedules.filter((entry) => isCheckInSchedule(entry, agentId));
  const points = learn?.(cleanLearned(mine.flatMap((entry) => readLearned(entry.prompt))));
  for (const schedule of mine) {
    const updated = await client.scheduleUpdate({
      id: schedule.id,
      ...(points ? { prompt: writeLearned(schedule.prompt, points) } : {}),
      checkInAnswered: true,
    });
    if (updated.error) throw new Error(updated.error);
  }
}

type Phase = "loading" | "ready" | "unavailable" | "error";
export interface CheckInEntry {
  row: CheckInRow;
  /** Null when the host has recorded no run. Never inferred from a request that was sent. */
  result: CheckInResult | null;
  /** False when the run history could not be read; the row then says so instead of "nothing ran". */
  resultKnown: boolean;
  /** Paused because nothing it raised was answered for 14 days. */
  unanswered?: boolean;
  /** The newest finished runs, newest first. */
  recent?: CheckInResult[];
}
export interface CheckInsModel {
  phase: Phase;
  entries: CheckInEntry[];
  /** Check-ins beyond the displayed ones, managed in the full schedule list. */
  hidden: number;
  /** Every check-in on this chat, not only the displayed ones: what a duplicate is checked against. */
  all: ExistingCheckIn[];
  pending: string | null;
  failure: { kind: CheckInFailure; code: string; name?: string } | null;
  /** The outcome of the last Work on it, for the item it was pressed on. */
  itemNote: { key: string; kind: "staged" | "already" | "error"; code?: string } | null;
  workOnIt(item: CheckInItem): void;
  /** What this chat's check-ins have learned is worth raising. */
  learned: string[];
  saveLearned(points: string[]): Promise<boolean>;
  /** Useful or Not useful on an item: remembered in the check-ins' own instructions. */
  feedback(item: CheckInItem, useful: boolean): Promise<boolean>;
  /** The Owner answered an item another way (hidden it), which keeps check-ins from pausing. */
  answered(): void;
  create(draft: CheckInDraft): Promise<boolean>;
  runNow(id: string): void;
  setPaused(id: string, paused: boolean): void;
  remove(id: string): void;
  refresh(): void;
}

/**
 * Reads and edits this chat's check-in schedules through the existing schedule client. The host
 * (automation.manage) is the Owner gate, the 15 minute floor, the enabled cap, auto-pause and the
 * run audit; nothing here replaces them. Reads and actions stop when the pane hides or the chat
 * changes, so a late answer never updates another chat.
 */
export function useCheckIns(input: {
  serverId: string;
  agentId: string;
  active: boolean;
  chat: DotChat;
  dot: Dot;
  /** False reads the check-in list only (an offer card needs no run history). Default true. */
  withResults?: boolean;
}): CheckInsModel {
  const { serverId, agentId, active, chat, dot, withResults = true } = input;
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "botRuntime");
  const [phase, setPhase] = useState<Phase>("loading");
  const [entries, setEntries] = useState<CheckInEntry[]>([]);
  const [hidden, setHidden] = useState(0);
  const [all, setAll] = useState<ExistingCheckIn[]>([]);
  const [learned, setLearned] = useState<string[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [failure, setFailure] = useState<CheckInsModel["failure"]>(null);
  const [itemNote, setItemNote] = useState<CheckInsModel["itemNote"]>(null);
  const [version, setVersion] = useState(0);
  const latest = useRef({ chat, dot, agentId, live: true });
  latest.current = { chat, dot, agentId, live: latest.current.live };
  useEffect(() => {
    latest.current.live = true;
    return () => {
      latest.current.live = false;
    };
  }, []);
  const isCurrent = useCallback(
    () =>
      latest.current.live &&
      latest.current.agentId === agentId &&
      latest.current.chat.agentId === agentId &&
      latest.current.dot.id === dot.id,
    [agentId, dot.id],
  );

  useEffect(() => {
    if (!active) return undefined;
    if (!connected || !client || supported === false) {
      setPhase("unavailable");
      return undefined;
    }
    let cancelled = false;
    setPhase((current) => (current === "ready" ? current : "loading"));
    void (async () => {
      const list = await client.scheduleList();
      if (cancelled) return;
      if (list.error) {
        const classified = classifyCheckInError(list.error);
        setFailure(classified.kind === "denied" ? classified : null);
        setPhase(classified.kind === "denied" ? "unavailable" : "error");
        return;
      }
      const mine = list.schedules.filter((entry) => isCheckInSchedule(entry, agentId));
      const shown = mine.slice(0, CHECK_IN_LIST_MAX);
      const loaded = await Promise.all(
        shown.map(async (schedule): Promise<CheckInEntry> => {
          if (!withResults) return { row: checkInRow(schedule), result: null, resultKnown: false };
          try {
            const logs = await client.scheduleLogs({ id: schedule.id });
            if (logs.error) return { row: checkInRow(schedule), result: null, resultKnown: false };
            const row = checkInRow(schedule);
            return {
              row,
              result: latestResult(logs.runs),
              resultKnown: true,
              unanswered:
                row.paused && isCheckInUnanswered({ ...schedule, runs: logs.runs }, Date.now()),
              recent: recentResults(logs.runs, RECENT_RUNS),
            };
          } catch {
            return { row: checkInRow(schedule), result: null, resultKnown: false };
          }
        }),
      );
      if (cancelled) return;
      setEntries(loaded);
      setHidden(mine.length - shown.length);
      setLearned(cleanLearned(mine.flatMap((schedule) => readLearned(schedule.prompt))));
      setAll(
        mine.map((schedule) => {
          const row = checkInRow(schedule);
          return {
            id: schedule.id,
            name: schedule.name ?? row.subject,
            subject: row.subject,
            paused: row.paused,
          };
        }),
      );
      // A failed action's message survives the refresh that follows it; the next action clears it.
      setFailure((current) => (current?.kind === "denied" ? null : current));
      setPhase("ready");
    })().catch(() => {
      if (!cancelled) setPhase("error");
    });
    return () => {
      cancelled = true;
    };
  }, [active, agentId, client, connected, supported, version, withResults]);

  const reload = useCallback(() => setVersion((current) => current + 1), []);

  const mutate = useCallback(
    async (key: string, work: () => Promise<void>): Promise<boolean> => {
      if (!client || !connected || pending || !isCurrent()) return false;
      setPending(key);
      setFailure(null);
      try {
        await work();
        return true;
      } catch (caught) {
        if (isCurrent())
          setFailure(
            caught instanceof DuplicateCheckInError
              ? { kind: "duplicate", code: "CHECK_IN_DUPLICATE", name: caught.existing.name }
              : classifyCheckInError(caught),
          );
        return false;
      } finally {
        if (latest.current.live) {
          setPending(null);
          if (isCurrent()) reload();
        }
      }
    },
    [client, connected, isCurrent, pending, reload],
  );

  const create = useCallback(
    (draft: CheckInDraft) => {
      let lockKey: string | null = null;
      return mutate("create", async () => {
        try {
          // Re-check on the way in: the draft was reviewed on screen, the host still decides.
          if (!client || checkInDraftError(draft) !== null || !draft.trigger)
            throw new Error("CHECK_IN_INVALID");
          if (draft.trigger === "source") throw new Error("CHECK_IN_INVALID");
          const target = botsConversationTarget(chat, dot);
          if (!target) throw new Error("BOT_WORKFLOW_TARGET_CHANGED");
          // One check-in per subject on a chat. Read the host's current list rather than trusting
          // what is on screen, and hold a lock so two cards cannot both pass the check.
          lockKey = `${serverId}:${agentId}:${checkInSubjectKey(draft.subject)}`;
          if (inFlightCreates.has(lockKey)) {
            lockKey = null;
            throw new Error("SCHEDULE_TARGET_BUSY");
          }
          inFlightCreates.add(lockKey);
          const current = await client.scheduleList();
          if (current.error) throw new Error(current.error);
          const existing = findDuplicateCheckIn(current.schedules, agentId, draft.subject);
          if (existing) throw new DuplicateCheckInError(existing);
          const runtime = getHostRuntimeStore();
          const validated = await validateBotsConversationTarget(target, {
            getClient: (id) => runtime.getClient(id),
            isConnected: (id) => isHostRuntimeConnected(runtime.getSnapshot(id)),
            isCurrent,
          });
          await prepareBotsSchedule(target, { validate: async () => validated });
          if (!isCurrent()) throw new Error("BOT_WORKFLOW_TARGET_CHANGED");
          const manual = draft.trigger === "manual";
          // A manual check-in is saved paused. The create call needs some cadence; it is paused at
          // once and rolled back if that fails, so it never fires on its own.
          const cron = manual ? "0 9 * * *" : cronForCadence(draft.cadence as RunFrequencyPreset);
          const created = await client.scheduleCreate({
            name: checkInName(draft),
            prompt: writeLearned(
              buildCheckInPrompt(draft),
              current.schedules
                .filter((entry) => isCheckInSchedule(entry, agentId))
                .flatMap((entry) => readLearned(entry.prompt)),
            ),
            taskMode: "ask",
            cadence: { type: "cron", expression: cron, timezone: getDeviceTimeZone() },
            target: { type: "agent", agentId },
          });
          if (created.error) throw new Error(created.error);
          if (manual && created.schedule) {
            const paused = await client.schedulePause({ id: created.schedule.id });
            if (paused.error) {
              await client.scheduleDelete({ id: created.schedule.id }).catch(() => undefined);
              throw new Error(paused.error);
            }
          }
        } finally {
          if (lockKey) inFlightCreates.delete(lockKey);
        }
      });
    },
    [agentId, chat, client, dot, isCurrent, mutate, serverId],
  );

  const workOnIt = useCallback(
    (item: CheckInItem) => {
      if (!isCurrent()) return;
      setItemNote(null);
      void (async () => {
        try {
          const state = await stageWorkOnIt({ serverId, chat, dot, item }, isCurrent);
          if (isCurrent())
            setItemNote({ key: item.key, kind: state === "staged" ? "staged" : "already" });
          // Best effort: working on an item answers it.
          if (client) await answerCheckIns(client, agentId).catch(() => undefined);
        } catch (caught) {
          if (isCurrent())
            setItemNote({
              key: item.key,
              kind: "error",
              code: /\b[A-Z][A-Z_]{6,}\b/.exec(caught instanceof Error ? caught.message : "")?.[0],
            });
        }
      })();
    },
    [agentId, chat, client, dot, isCurrent, serverId],
  );

  const saveLearned = useCallback(
    (points: string[]) =>
      mutate("learned", async () => {
        if (client) await answerCheckIns(client, agentId, () => points);
      }),
    [agentId, client, mutate],
  );
  const feedback = useCallback(
    (item: CheckInItem, useful: boolean) =>
      mutate(item.key, async () => {
        if (client)
          await answerCheckIns(client, agentId, (points) =>
            withFeedback(points, useful, item.subject, item.text),
          );
      }),
    [agentId, client, mutate],
  );
  const answered = useCallback(() => {
    if (client && connected) void answerCheckIns(client, agentId).catch(() => undefined);
  }, [agentId, client, connected]);

  const runNow = useCallback(
    (id: string) => {
      void mutate(id, async () => {
        const result = await client?.scheduleRunOnce({ id });
        if (result?.error) throw new Error(result.error);
      });
    },
    [client, mutate],
  );
  const setPaused = useCallback(
    (id: string, paused: boolean) => {
      void mutate(id, async () => {
        const result = paused
          ? await client?.schedulePause({ id })
          : await client?.scheduleResume({ id });
        if (result?.error) throw new Error(result.error);
      });
    },
    [client, mutate],
  );
  const remove = useCallback(
    (id: string) => {
      void mutate(id, async () => {
        const result = await client?.scheduleDelete({ id });
        if (result?.error) throw new Error(result.error);
      });
    },
    [client, mutate],
  );

  return {
    phase,
    entries,
    hidden,
    all,
    pending,
    failure,
    itemNote,
    workOnIt,
    learned,
    saveLearned,
    feedback,
    answered,
    create,
    runNow,
    setPaused,
    remove,
    refresh: reload,
  };
}
