import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import AsyncStorage from "@/storage/legacy-key-storage";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { dotsRepository } from "../device-store";
import type { BotsDraftPolicy } from "./model";
import { createBotsDraftPolicyRepository } from "./repository";
import { readBotsDraftData } from "./bots-data";
import {
  assertBotsDraftSendable,
  botsDraftWasSent,
  judgeBotsDraft,
  refreshBotsDraftRequest,
  type BotsDraftStanding,
} from "./standing";

const repository = createBotsDraftPolicyRepository(AsyncStorage);

interface Saved {
  draftId?: string;
  ready: boolean;
  value: BotsDraftPolicy | null;
  ordinaryChosen: boolean;
  error: string | null;
}

function savedServerIds(serverId: string): string[] {
  return [
    serverId,
    ...getHostRuntimeStore()
      .getHosts()
      .map((host) => host.serverId),
  ];
}

/** The draft's request as this device saved it. */
function useSavedRequest(draftId: string | undefined) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Saved>({
    ready: false,
    value: null,
    ordinaryChosen: false,
    error: null,
  });
  useEffect(() => {
    let alive = true;
    const settle = (next: Omit<Saved, "draftId" | "ready">) => {
      if (alive) setState({ draftId, ready: true, ...next });
    };
    const empty = { value: null, ordinaryChosen: false };
    if (!draftId) settle({ ...empty, error: null });
    else
      void Promise.all([repository.load(draftId), repository.choseOrdinary(draftId)]).then(
        ([value, ordinaryChosen]) => settle({ value, ordinaryChosen, error: null }),
        () => settle({ ...empty, error: "SONG_DRAFT_POLICY_UNAVAILABLE" }),
      );
    return () => {
      alive = false;
    };
  }, [draftId, attempt]);
  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  const current = state.ready && state.draftId === draftId;
  return { ...state, current, reload };
}

/**
 * Brings an unsent composer draft up to its Bot's current settings. A draft that was already sent
 * keeps its request, and one that now needs a linked Space is held.
 */
function useRefreshedRequest(input: {
  draftId: string | undefined;
  serverId: string;
  judged: BotsDraftStanding | null;
  value: BotsDraftPolicy | null;
  reload(): void;
}) {
  const { draftId, serverId, judged, value, reload } = input;
  const next = judged?.standing === "changed" ? judged.next : null;
  const stale = judged?.standing === "changed" || judged?.standing === "unlinked";
  const key = stale ? JSON.stringify([draftId, serverId, next, value]) : "";
  const [outcome, setOutcome] = useState({ key: "", sent: false, failed: false });
  useEffect(() => {
    let alive = true;
    if (!key || !draftId) {
      setOutcome({ key: "", sent: false, failed: false });
      return;
    }
    const serverIds = [
      ...savedServerIds(serverId),
      ...(value?.spaces.map((space) => space.serverId) ?? []),
    ];
    const apply = async () => {
      if (!next) return botsDraftWasSent(AsyncStorage, draftId, serverIds);
      return (await refreshBotsDraftRequest(AsyncStorage, next, serverIds)) === "sent";
    };
    void apply().then(
      (sent) => {
        if (!alive) return undefined;
        setOutcome({ key, sent, failed: false });
        if (next && !sent) reload();
        return undefined;
      },
      () => {
        if (alive) setOutcome({ key, sent: false, failed: true });
      },
    );
    return () => {
      alive = false;
    };
    // `key` holds every input that changes the outcome.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reload]);
  const known = !!key && outcome.key === key;
  return {
    sent: known && outcome.sent,
    failed: known && outcome.failed,
    unlinked: judged?.standing === "unlinked" && known && !outcome.sent,
  };
}

function useBotsData(draftId: string | undefined) {
  const bots = useSyncExternalStore(
    dotsRepository.subscribe,
    dotsRepository.getSnapshot,
    dotsRepository.getSnapshot,
  );
  useEffect(() => {
    if (draftId) void dotsRepository.load();
  }, [draftId]);
  return bots;
}

/** What the composer shows: whether Send can be judged yet, and why a draft is held. */
function describeDraft(input: {
  draftId: string | undefined;
  saved: { current: boolean; error: string | null };
  dataFailed: boolean;
  judged: BotsDraftStanding | null;
  refreshed: { sent: boolean; failed: boolean; unlinked: boolean };
}) {
  const { draftId, saved, judged, refreshed } = input;
  let error = saved.current ? saved.error : null;
  if (refreshed.failed) error ??= "SONG_DRAFT_POLICY_UNAVAILABLE";
  if (draftId && input.dataFailed) error ??= "SONG_DRAFT_BOTS_DATA_UNAVAILABLE";
  let problem: "missing" | "unlinked" | null = null;
  if (judged?.standing === "missing") problem = "missing";
  if (refreshed.unlinked) problem = "unlinked";
  // Held until the refreshed request is loaded, or the check shows a send already locked it.
  const outdated = judged?.standing === "changed" || judged?.standing === "unlinked";
  const held = outdated && !refreshed.sent && !refreshed.unlinked;
  const ready = !draftId || (saved.current && (!!error || (!!judged && !held)));
  return { ready, error, problem };
}

/**
 * Hydrates the explicit Bot intent before Send; failure cannot degrade into an ordinary chat. A Bot
 * draft is recognised from the Bots data every device shares, so one prepared elsewhere is held.
 */
export function useBotsDraftPolicy(draftId: string | undefined, serverId: string) {
  const bots = useBotsData(draftId);
  const saved = useSavedRequest(draftId);
  const { reload } = saved;
  const judged =
    draftId && saved.current && !saved.error && bots.ready
      ? judgeBotsDraft({
          data: bots.data,
          draftId,
          stored: saved.value,
          ordinaryChosen: saved.ordinaryChosen,
        })
      : null;
  const refreshed = useRefreshedRequest({ draftId, serverId, judged, value: saved.value, reload });
  const { ready, error, problem } = describeDraft({
    draftId,
    saved,
    dataFailed: !bots.ready && bots.status === "error",
    judged,
    refreshed,
  });
  const retry = useCallback(() => {
    void dotsRepository.load();
    reload();
  }, [reload]);
  const discard = useCallback(async () => {
    if (draftId) await repository.chooseOrdinary(draftId);
    reload();
  }, [draftId, reload]);
  /** Judged again from what is saved now, immediately before a send. */
  const confirm = useCallback(async () => {
    if (!draftId) return;
    await assertBotsDraftSendable(AsyncStorage, {
      draftId,
      serverIds: savedServerIds(serverId),
      readData: readBotsDraftData,
    });
  }, [draftId, serverId]);
  return {
    ready,
    value: saved.current ? saved.value : null,
    error,
    problem,
    retry,
    discard,
    confirm,
  };
}
