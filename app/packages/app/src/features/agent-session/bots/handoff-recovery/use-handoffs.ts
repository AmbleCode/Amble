import { useCallback, useEffect, useRef, useState } from "react";
import type {
  BotHandoffRecoveryItem,
  BotHandoffRecoveryRequest,
  BotHandoffRecoveryResult,
} from "@getpaseo/protocol/bot-handoff-recovery";
import {
  classifyHandoffRecoveryError,
  handoffRecoveryErrorKey,
  type HandoffRecoveryFailure,
  type HandoffRecoveryKey,
} from "./access";

export interface HandoffRecoveryClient {
  botHandoffRecovery(request: BotHandoffRecoveryRequest): Promise<BotHandoffRecoveryResult>;
}

export type HandoffRecoveryPhase = "loading" | "ready" | HandoffRecoveryFailure;

export type HandoffRecoveryAction =
  | { action: "retry"; item: BotHandoffRecoveryItem; acknowledgeRan?: boolean }
  | { action: "pause"; item: BotHandoffRecoveryItem }
  | { action: "resume"; item: BotHandoffRecoveryItem; acknowledgeRan?: boolean }
  | {
      action: "reassign";
      item: BotHandoffRecoveryItem;
      targetAgentId: string;
      acknowledgeRan?: boolean;
    };

export interface HandoffsModel {
  phase: HandoffRecoveryPhase;
  items: BotHandoffRecoveryItem[];
  busyId: string | null;
  actionError: HandoffRecoveryKey | null;
  refresh(): void;
  act(action: HandoffRecoveryAction): Promise<void>;
}

function newActionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function")
    return crypto.randomUUID();
  return `handoff-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
 * Reads handoffs for one computer (optionally one project room) while `active`, and sends Owner
 * recovery actions with a stable action id and the revision the Owner saw. A changed handoff is
 * never acted on: STALE re-reads it and shows why. No timer starts.
 */
export function useHandoffs(input: {
  client: HandoffRecoveryClient | null;
  projectId?: string;
  active: boolean;
}): HandoffsModel {
  const { client, projectId, active } = input;
  const [phase, setPhase] = useState<HandoffRecoveryPhase>("loading");
  const [items, setItems] = useState<BotHandoffRecoveryItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<HandoffRecoveryKey | null>(null);
  const generation = useRef(0);
  const busyRef = useRef(false);

  const load = useCallback(() => {
    const mine = ++generation.current;
    if (!client) {
      setItems([]);
      setPhase("unavailable");
      return;
    }
    setPhase("loading");
    void (async () => {
      try {
        const result = await client.botHandoffRecovery({
          action: "list",
          ...(projectId ? { projectId } : {}),
        });
        if (mine !== generation.current) return;
        setItems(result.items);
        setPhase("ready");
      } catch (error) {
        if (mine !== generation.current) return;
        setItems([]);
        setPhase(classifyHandoffRecoveryError(error));
      }
    })();
  }, [client, projectId]);

  useEffect(() => {
    if (!active) {
      generation.current += 1;
      return undefined;
    }
    setActionError(null);
    load();
    return () => {
      generation.current += 1;
    };
  }, [active, load]);

  const act = useCallback(
    async (request: HandoffRecoveryAction) => {
      if (!client || busyRef.current) return;
      const { item } = request;
      busyRef.current = true;
      setBusyId(item.id);
      setActionError(null);
      const mine = generation.current;
      const common = {
        handoffId: item.id,
        expectedRevision: item.revision,
        actionId: newActionId(),
        ...(projectId ? { projectId } : {}),
      };
      try {
        const result = await client.botHandoffRecovery(
          request.action === "retry"
            ? {
                ...common,
                action: "retry",
                ...(request.acknowledgeRan ? { acknowledgeRan: true } : {}),
              }
            : request.action === "reassign"
              ? {
                  ...common,
                  action: "reassign",
                  targetAgentId: request.targetAgentId,
                  ...(request.acknowledgeRan ? { acknowledgeRan: true } : {}),
                }
              : request.action === "resume"
                ? {
                    ...common,
                    action: "resume",
                    ...(request.acknowledgeRan ? { acknowledgeRan: true } : {}),
                  }
                : {
                    ...common,
                    action: request.action,
                  },
        );
        if (mine !== generation.current) return;
        setItems(result.items);
        setPhase("ready");
      } catch (error) {
        if (mine !== generation.current) return;
        setActionError(handoffRecoveryErrorKey(error));
        const message = error instanceof Error ? error.message : "";
        if (
          message === "BOT_HANDOFF_RECOVERY_STALE" ||
          message === "BOT_HANDOFF_RECOVERY_FAILED" ||
          message === "BOT_HANDOFF_RECOVERY_STOP_FAILED" ||
          message === "BOT_HANDOFF_RECOVERY_DONE"
        )
          load();
      } finally {
        busyRef.current = false;
        setBusyId(null);
      }
    },
    [client, projectId, load],
  );

  const refresh = useCallback(() => {
    setActionError(null);
    load();
  }, [load]);

  return {
    phase,
    items,
    busyId,
    actionError,
    refresh,
    act,
  };
}
