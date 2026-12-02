import { useCallback } from "react";
import { useShallow } from "zustand/shallow";
import { useSessionStore } from "@/stores/session-store";
import { useFormPreferences, mergeProviderPreferences } from "@/hooks/use-form-preferences";
import { useToast } from "@/contexts/toast-context";
import { toErrorMessage } from "@/utils/error-messages";
import { showProviderNoticeToast } from "@/utils/provider-notice-toast";

/**
 * Pending mode requests per client connection and agent. The client sends mode
 * requests outside its request queue and the host awaits each provider switch, so
 * two concurrent requests could finish in either order. Starting each one only after
 * the previous settles makes the last choice the one that sticks, for the Mode pill
 * and Plan alike.
 */
const pendingModeRequests = new WeakMap<object, Map<string, Promise<boolean>>>();

function enqueueModeRequest(
  client: object,
  agentId: string,
  run: () => Promise<boolean>,
): Promise<boolean> {
  let perAgent = pendingModeRequests.get(client);
  if (!perAgent) {
    perAgent = new Map();
    pendingModeRequests.set(client, perAgent);
  }
  const queue = perAgent;
  // `run` never rejects, so one failed request cannot block the next.
  const next = (queue.get(agentId) ?? Promise.resolve(true)).then(run);
  queue.set(agentId, next);
  void next.then(() => {
    if (queue.get(agentId) === next) queue.delete(agentId);
    return undefined;
  });
  return next;
}

/**
 * The latest explicit Mode choice per host and agent, as a marker that is unique
 * within this app runtime. Taken synchronously when the choice is made, so a switch
 * Amble made earlier can tell, before any host reply, that the person has since
 * chosen a mode. Values come from one ever-increasing sequence, so they never
 * repeat; the epoch keeps a marker from an earlier runtime from ever matching.
 */
const RUNTIME_EPOCH = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const MAX_TRACKED_CHOICES = 512;
let explicitChoiceSequence = 0;
/** The global sequence when a scope was last dropped from tracking. */
let lastForgottenAt = 0;
const latestExplicitChoice = new Map<string, number>();
const choiceScope = (serverId: string, agentId: string) => JSON.stringify([serverId, agentId]);

function recordExplicitModeChoice(serverId: string, agentId: string): void {
  const scope = choiceScope(serverId, agentId);
  explicitChoiceSequence += 1;
  latestExplicitChoice.delete(scope);
  latestExplicitChoice.set(scope, explicitChoiceSequence);
  // Agents churn; forget the oldest and remember when, so an untracked scope is
  // never mistaken for one that made no choice (see hasExplicitModeChoiceSince).
  if (latestExplicitChoice.size > MAX_TRACKED_CHOICES) {
    const oldest = latestExplicitChoice.keys().next().value;
    if (oldest !== undefined) {
      latestExplicitChoice.delete(oldest);
      lastForgottenAt = explicitChoiceSequence;
    }
  }
}

export interface ExplicitModeChoiceMark {
  epoch: string;
  /** This scope's latest choice when taken; 0 if it had none tracked. */
  sequence: number;
  /** The global sequence when taken, to tell whether tracking was dropped since. */
  takenAt: number;
}

export function getExplicitModeChoiceMark(
  serverId: string,
  agentId: string,
): ExplicitModeChoiceMark {
  return {
    epoch: RUNTIME_EPOCH,
    sequence: latestExplicitChoice.get(choiceScope(serverId, agentId)) ?? 0,
    takenAt: explicitChoiceSequence,
  };
}

/**
 * True when the person has made an explicit Mode choice since `mark` was taken in
 * this runtime. A marker from another runtime (a reloaded record) says nothing, so
 * it returns false and the host's reported mode decides.
 *
 * A scope that is no longer tracked may have chosen and then been forgotten, so it
 * counts as superseded unless it was untracked when marked and nothing has been
 * forgotten since. Erring this way can only skip a restore, never overwrite a choice.
 */
export function hasExplicitModeChoiceSince(
  serverId: string,
  agentId: string,
  mark: ExplicitModeChoiceMark | undefined,
): boolean {
  if (!mark || mark.epoch !== RUNTIME_EPOCH) return false;
  const current = latestExplicitChoice.get(choiceScope(serverId, agentId));
  if (current !== undefined) return current !== mark.sequence;
  return mark.sequence !== 0 || lastForgottenAt > mark.takenAt;
}

/** Sends the mode to the host; resolves false when the host refused or is unavailable. */
function useSetAgentModeOnHost(serverId: string, agentId: string) {
  const provider = useSessionStore(
    useShallow((state) => state.sessions[serverId]?.agents?.get(agentId)?.provider ?? null),
  );
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const toast = useToast();
  const setOnHost = useCallback(
    (modeId: string): Promise<boolean> => {
      if (!client) return Promise.resolve(false);
      return enqueueModeRequest(client, agentId, () =>
        client
          .setAgentMode(agentId, modeId)
          .then((notice) => {
            showProviderNoticeToast(toast, notice);
            return true;
          })
          .catch((error) => {
            console.warn("[useSelectAgentMode] setAgentMode failed", error);
            toast.error(toErrorMessage(error));
            return false;
          }),
      );
    },
    [agentId, client, toast],
  );
  return { provider, ready: Boolean(client && provider), setOnHost };
}

/**
 * The one owner of "put this agent into mode X". The composer's Mode pill and the
 * read-only Plan task mode both change standing session permissions, so they share
 * this path rather than each persisting a preference and calling the host.
 */
export function useSelectAgentMode(input: {
  serverId: string;
  agentId: string;
}): (modeId: string) => void {
  const { serverId, agentId } = input;
  const { provider, ready, setOnHost } = useSetAgentModeOnHost(serverId, agentId);
  const { updatePreferences } = useFormPreferences();

  return useCallback(
    (modeId: string) => {
      if (!ready || !provider) return;
      recordExplicitModeChoice(serverId, agentId);
      void updatePreferences((current) =>
        mergeProviderPreferences({
          preferences: current,
          provider,
          updates: { mode: modeId || undefined },
        }),
      ).catch((error) => {
        console.warn("[useSelectAgentMode] persist mode preference failed", error);
      });
      void setOnHost(modeId);
    },
    [agentId, provider, ready, serverId, setOnHost, updatePreferences],
  );
}

/**
 * A temporary switch made on the person's behalf, such as Plan entering and leaving
 * the provider's plan mode. It changes this agent only and never becomes the saved
 * provider default, so a closed app or failed host call cannot leave Plan as the
 * mode new agents start in. Resolves false when the host did not apply it.
 */
export function useSetAgentModeTemporarily(input: {
  serverId: string;
  agentId: string;
}): (modeId: string) => Promise<boolean> {
  const { ready, setOnHost } = useSetAgentModeOnHost(input.serverId, input.agentId);
  return useCallback(
    (modeId: string) => (ready ? setOnHost(modeId) : Promise.resolve(false)),
    [ready, setOnHost],
  );
}
