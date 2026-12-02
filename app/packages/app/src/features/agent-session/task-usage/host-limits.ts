import { useCallback, useEffect, useRef, useState } from "react";
import type { TaskBudgetLimits, TaskBudgetSnapshot } from "@getpaseo/protocol/task-budgets";
import { useSessionStore } from "@/stores/session-store";
import { useRetainedPanelActive } from "@/components/retained-panel";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { warningAmount } from "./model";

export function parseTaskLimits(seconds: string, cost: string): TaskBudgetLimits | null {
  let runningSeconds: number | null = null;
  if (seconds.trim() !== "") runningSeconds = /^\d+$/.test(seconds.trim()) ? Number(seconds) : NaN;
  const reportedCostUsd = cost.trim() === "" ? null : warningAmount(cost);
  if (
    runningSeconds !== null &&
    (!Number.isSafeInteger(runningSeconds) || runningSeconds < 1 || runningSeconds > 86400)
  )
    return null;
  if (cost.trim() !== "" && (reportedCostUsd === null || reportedCostUsd > 100000)) return null;
  return { runningSeconds, reportedCostUsd };
}
/** The host's saved limits for one conversation, with the editor's drafts. */
export function useHostTaskLimits({
  serverId,
  agentId,
  expanded,
}: {
  serverId: string;
  agentId: string;
  expanded: boolean;
}) {
  const panelActive = useRetainedPanelActive();
  const client = useSessionStore((state) => state.sessions[serverId]?.client);
  const [snapshot, setSnapshot] = useState<TaskBudgetSnapshot | null>(null);
  const [seconds, setSeconds] = useState("");
  const [cost, setCost] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const alive = useRef(true);
  const identity = useRef({ client, agentId });
  identity.current = { client, agentId };
  const generation = useRef(0);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const boundClient = useRef(client);
  const scope = useRef(0);
  const saving = useRef(false);
  const edited = useRef(false);
  const draftRevision = useRef(0);
  const secondsInput = useRef<EditingTextInputHandle | null>(null);
  const costInput = useRef<EditingTextInputHandle | null>(null);
  useEffect(() => {
    const epoch = ++scope.current;
    let disposed = false;
    if (boundClient.current !== client) {
      boundClient.current = client;
      saving.current = false;
      setPending(false);
      setSnapshot(null);
    }
    if (!panelActive) return;
    setError(null);
    if (!client?.getTaskBudget) {
      setSnapshot(null);
      setError("Task limits unavailable on this computer.");
      return;
    }
    let reading = false;
    const refresh = () => {
      if (reading || saving.current) return;
      reading = true;
      const revision = generation.current;
      void client
        .getTaskBudget(agentId)
        .then((value) => {
          if (disposed || scope.current !== epoch || revision !== generation.current) return;
          setSnapshot(value);
          if (!edited.current) {
            const nextSeconds = value.limits.runningSeconds?.toString() ?? "";
            const nextCost = value.limits.reportedCostUsd?.toString() ?? "";
            secondsInput.current?.replaceText(nextSeconds);
            costInput.current?.replaceText(nextCost);
            setSeconds(nextSeconds);
            setCost(nextCost);
          }
          return undefined;
        })
        .catch(() => {
          if (!disposed && scope.current === epoch)
            setError("Could not read task limits. Reopen or reconnect.");
        })
        .finally(() => {
          reading = false;
        });
    };
    void refresh();
    // Closed, one read fills the summary. Only the open editor keeps polling.
    const timer = expanded ? setInterval(refresh, 2000) : null;
    return () => {
      disposed = true;
      if (timer !== null) clearInterval(timer);
    };
  }, [client, agentId, panelActive, expanded]);
  const save = useCallback(async () => {
    // Untouched limits are not sent, so saving the cost warning cannot overwrite them.
    if (saving.current || !client || !snapshot || !edited.current) return;
    const limits = parseTaskLimits(seconds, cost);
    if (!limits) {
      setError(
        "Enter 1-86400 whole seconds and a positive USD amount up to 100000; blank disables a limit.",
      );
      return;
    }
    const submitted = draftRevision.current;
    saving.current = true;
    setPending(true);
    setError(null);
    generation.current++;
    const current = () =>
      alive.current && identity.current.client === client && identity.current.agentId === agentId;
    try {
      const saved = await client.setTaskBudget(agentId, limits);
      if (current()) {
        setSnapshot(saved);
        // Without newer typing, the fields follow the host again.
        if (draftRevision.current === submitted) edited.current = false;
      }
    } catch {
      if (current()) setError("Could not save host task limits. Previous limits remain active.");
    } finally {
      if (current()) {
        saving.current = false;
        setPending(false);
      }
    }
  }, [agentId, client, snapshot, seconds, cost]);
  const editSeconds = useCallback((value: string) => {
    edited.current = true;
    draftRevision.current++;
    setSeconds(value);
  }, []);
  const editCost = useCallback((value: string) => {
    edited.current = true;
    draftRevision.current++;
    setCost(value);
  }, []);
  return {
    snapshot,
    error,
    pending,
    seconds,
    cost,
    secondsInput,
    costInput,
    editSeconds,
    editCost,
    save,
  };
}
