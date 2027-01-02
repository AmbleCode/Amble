// OpenBot's Reset (CopilotKit/OpenBot, MIT) for a Bot's page: count first, then reset. Each computer
// holding the Bot keeps its own data, so each is asked, and none is reset unless all can be.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSessionStore } from "@/stores/session-store";
import { useHostLinks, type HostSyncController } from "../host-sync/links";
import type { BotResetPlan, BotSettingsHostPort } from "./bot-settings-host";

/** The controllers of every computer named, or null when one cannot reset right now. */
export function resetControllers(serverIds: readonly string[]): HostSyncController[] | null {
  const { links } = useHostLinks.getState();
  const { sessions } = useSessionStore.getState();
  const found: HostSyncController[] = [];
  for (const id of serverIds) {
    const link = links[id];
    if (link?.kind !== "linked" || sessions[id]?.serverInfo?.features?.botReset !== true)
      return null;
    found.push(link.controller);
  }
  return found;
}

export async function planBotReset(
  botId: string,
  controllers: readonly HostSyncController[],
): Promise<BotResetPlan> {
  const total: BotResetPlan = {
    conversations: 0,
    memories: 0,
    memoriesFormed: 0,
    schedules: 0,
    goals: 0,
    checkIns: 0,
    standingApprovals: 0,
    conversationsKept: 0,
  };
  for (const controller of controllers) {
    const counts = await controller.resetPlan(botId);
    if (!counts) continue;
    total.conversations += counts.conversations;
    total.memories += counts.memories;
    total.memoriesFormed += counts.memoriesFormed;
    total.schedules += counts.schedules;
    total.goals += counts.goals;
    total.standingApprovals += counts.standingApprovals;
    // A conversation one computer leaves for another is not kept when that one is reset too.
    if (controllers.length === 1) total.conversationsKept += counts.conversationsKept;
  }
  return total;
}

/** Resets on each computer in turn, reporting its folder as soon as that computer has answered. */
export async function applyBotReset(
  botId: string,
  controllers: readonly HostSyncController[],
  names: readonly string[],
  moved: (savedTo: string) => void,
): Promise<void> {
  for (const [index, controller] of controllers.entries()) {
    // A computer without this Bot has nothing to reset.
    if (!(await controller.resetPlan(botId))) continue;
    const savedTo = await controller.resetBot(botId);
    moved(controllers.length > 1 ? `${names[index]}: ${savedTo}` : savedTo);
  }
}

export function useBotResetPort(
  botId: string,
  serverIds: readonly string[],
): BotSettingsHostPort["reset"] {
  const { t } = useTranslation();
  const key = JSON.stringify(serverIds);
  const [plan, setPlan] = useState<BotResetPlan | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [savedTo, setSavedTo] = useState<readonly string[]>([]);
  const addSavedTo = useCallback((path: string) => setSavedTo((all) => [...all, path]), []);
  const busy = useRef(false);
  useEffect(() => {
    setPlan(null);
    setFailure(null);
    setDone(false);
  }, [botId, key]);
  // A reset drops chats, which can change the computers listed; where its files went stays shown.
  useEffect(() => setSavedTo([]), [botId]);

  const run = useCallback(
    async (work: (controllers: HostSyncController[]) => Promise<void>) => {
      if (busy.current) return;
      const controllers = resetControllers(JSON.parse(key) as string[]);
      setFailure(null);
      setDone(false);
      if (!controllers) {
        setFailure(
          t("Connect every computer this Bot is on, and update Amble there, to reset it."),
        );
        return;
      }
      busy.current = true;
      setPending(true);
      try {
        await work(controllers);
      } catch {
        setPlan(null);
        setFailure(t("The reset didn't finish. Try again."));
      } finally {
        busy.current = false;
        setPending(false);
      }
    },
    [key, t],
  );
  const loadPlan = useCallback(
    () => void run(async (controllers) => setPlan(await planBotReset(botId, controllers))),
    [botId, run],
  );
  const reset = useCallback(
    () =>
      void run(async (controllers) => {
        const { sessions } = useSessionStore.getState();
        const names = (JSON.parse(key) as string[]).map(
          (id) => sessions[id]?.serverInfo?.hostname ?? id,
        );
        setSavedTo([]);
        await applyBotReset(botId, controllers, names, addSavedTo);
        setPlan(null);
        setDone(true);
      }),
    [addSavedTo, botId, key, run],
  );
  const offered = serverIds.length > 0;
  return useMemo(
    () => (offered ? { plan, pending, failure, done, savedTo, loadPlan, reset } : undefined),
    [offered, plan, pending, failure, done, savedTo, loadPlan, reset],
  );
}
