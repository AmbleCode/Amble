import type { SendMessageOptions } from "@getpaseo/client/internal/daemon-client";
import type { AgentGoalEdit } from "@getpaseo/protocol/agent-goal";
import { goalActions, type GoalAction, type GoalObservation } from "./observation";

export interface GoalActionContext {
  agentId: string;
  observation: GoalObservation;
  canAct: boolean;
}

export interface GoalActionDependencies {
  read: () => GoalActionContext;
  send: (agentId: string, text: string, options?: SendMessageOptions) => Promise<void>;
  /** Saves a new objective in place; it never starts a turn. Absent on hosts that cannot. */
  edit?: (agentId: string, edit: AgentGoalEdit) => Promise<void>;
}

export interface GoalActionState {
  pending: GoalAction | "edit" | null;
  error: string | null;
}

interface GoalIdentity {
  threadId: string;
  objective: string;
  createdAt?: number;
  goalId?: string;
}

interface AdmittedGoalRequest {
  agentId: string;
  goal: GoalIdentity;
  options: SendMessageOptions | undefined;
}

function sameGoalIdentity(observation: GoalObservation, identity: GoalIdentity): boolean {
  return (
    "threadId" in observation &&
    observation.threadId === identity.threadId &&
    observation.goal?.objective === identity.objective &&
    observation.goal.createdAt === identity.createdAt &&
    observation.workflowGoalId === identity.goalId
  );
}

function admitGoalRequest(
  context: GoalActionContext,
  action: GoalAction,
): AdmittedGoalRequest | null {
  const observation = context.observation;
  if (!context.canAct || observation.availability !== "ready" || !observation.goal) return null;
  if (!goalActions(observation).includes(action)) return null;
  const selectedMode = observation.workflowMode ?? observation.goal.taskMode;
  return {
    agentId: context.agentId,
    goal: {
      threadId: observation.threadId,
      objective: observation.goal.objective,
      createdAt: observation.goal.createdAt,
      goalId: observation.workflowGoalId,
    },
    options: selectedMode ? { taskMode: selectedMode } : undefined,
  };
}

function sameGoalRequest(
  initial: AdmittedGoalRequest,
  current: AdmittedGoalRequest | null,
): current is AdmittedGoalRequest {
  if (!current) return false;
  return (
    current.agentId === initial.agentId &&
    current.goal.threadId === initial.goal.threadId &&
    current.goal.objective === initial.goal.objective &&
    current.goal.createdAt === initial.goal.createdAt &&
    current.goal.goalId === initial.goal.goalId
  );
}

const GOAL_EDIT_MESSAGES: Record<string, string> = {
  AGENT_GOAL_CHANGED:
    "Goal changed. Reopen the editor to see the current goal. (AGENT_GOAL_CHANGED)",
  AGENT_GOAL_EDIT_UNSUPPORTED: "This goal cannot be edited here. (AGENT_GOAL_EDIT_UNSUPPORTED)",
  AGENT_GOAL_ALREADY_COMPLETE: "This goal is already complete. (AGENT_GOAL_ALREADY_COMPLETE)",
  AGENT_GOAL_INVALID_OBJECTIVE:
    "The goal text is empty or too long. (AGENT_GOAL_INVALID_OBJECTIVE)",
};

/** Whether the observed goal can have its objective edited in place. */
export function canEditGoalObjective(observation: GoalObservation): boolean {
  return (
    observation.availability === "ready" &&
    observation.engine === "managed" &&
    Boolean(observation.workflowGoalId) &&
    Boolean(observation.goal) &&
    observation.goal?.status !== "complete"
  );
}

/** Owns request lifetime only. Goal state remains owned by the native host snapshot. */
export function openGoalActions(deps: GoalActionDependencies) {
  let state: GoalActionState = { pending: null, error: null };
  let closed = false;
  let generation = 0;
  let ticket = 0;
  let admittedGoal: GoalIdentity | null = null;
  let dispatched = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();
  const publish = (next: GoalActionState) => {
    if (closed) return;
    state = next;
    listeners.forEach((listener) => listener());
  };
  const cancelTimer = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const settle = (error: string | null) => {
    cancelTimer();
    admittedGoal = null;
    dispatched = false;
    ticket += 1;
    publish({ pending: null, error });
  };
  const observe = (observation: GoalObservation) => {
    const pending = state.pending;
    if (!pending || !admittedGoal) return;
    if (!("threadId" in observation)) {
      settle(
        "Goal identity could not be confirmed. Review it before retrying. (AGENT_GOAL_CHANGED)",
      );
      return;
    }
    if (
      observation.threadId !== admittedGoal.threadId ||
      (observation.goal && !sameGoalIdentity(observation, admittedGoal)) ||
      (!observation.goal && pending !== "clear")
    ) {
      settle("Goal changed. Review it before retrying. (AGENT_GOAL_CHANGED)");
      return;
    }
    if (observation.availability === "unavailable") {
      settle("Goal status is unavailable. Check it before retrying. (AGENT_GOAL_UNAVAILABLE)");
      return;
    }
    if (!dispatched) return;
    if (
      (pending === "clear" && !observation.goal) ||
      (pending === "pause" && observation.goal?.status === "paused") ||
      (pending === "resume" && observation.goal?.status === "active")
    )
      settle(null);
  };
  const isCurrentRequest = (requestGeneration: number, requestTicket: number) =>
    !closed && generation === requestGeneration && ticket === requestTicket;
  const waitForConfirmation = (requestTicket: number) => {
    timer = setTimeout(() => {
      timer = null;
      if (ticket === requestTicket)
        settle(
          "Goal change was not confirmed. Check the goal before retrying. (AGENT_GOAL_UNCONFIRMED)",
        );
    }, 20_000);
    observe(deps.read().observation);
  };
  return {
    getState: () => state,
    activate: () => {
      closed = false;
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    observe,
    async edit(objective: string): Promise<boolean> {
      if (closed || state.pending || !deps.edit) return false;
      const context = deps.read();
      const observed = context.observation;
      const next = objective.trim();
      if (
        !context.canAct ||
        !canEditGoalObjective(observed) ||
        !("threadId" in observed) ||
        !observed.goal ||
        !observed.workflowGoalId ||
        !next
      )
        return false;
      if (next === observed.goal.objective) return true;
      const requestGeneration = generation;
      const requestTicket = ++ticket;
      publish({ pending: "edit", error: null });
      try {
        await deps.edit(context.agentId, {
          threadId: observed.threadId,
          goalId: observed.workflowGoalId,
          expectedObjective: observed.goal.objective,
          objective: next,
        });
        if (!isCurrentRequest(requestGeneration, requestTicket)) return false;
        settle(null);
        return true;
      } catch (error) {
        if (!isCurrentRequest(requestGeneration, requestTicket)) return false;
        const code = error instanceof Error ? error.message : "";
        settle(
          GOAL_EDIT_MESSAGES[code] ??
            "Could not save the goal. Check the connection and retry. (AGENT_GOAL_EDIT_FAILED)",
        );
        return false;
      }
    },
    async request(action: GoalAction) {
      if (closed || state.pending) return;
      const initial = admitGoalRequest(deps.read(), action);
      if (!initial) return;
      const requestGeneration = generation;
      const requestTicket = ++ticket;
      admittedGoal = initial.goal;
      dispatched = false;
      publish({ pending: action, error: null });
      try {
        const current = admitGoalRequest(deps.read(), action);
        if (!isCurrentRequest(requestGeneration, requestTicket)) return;
        if (!sameGoalRequest(initial, current)) {
          settle("Goal or connection changed. Review it before retrying. (AGENT_GOAL_CHANGED)");
          return;
        }
        // The existing native out-of-band interceptor owns execution and permission checks.
        // Never frame this as a Multitask prompt or request turn interruption.
        dispatched = true;
        await deps.send(current.agentId, `/goal ${action}`, current.options);
        if (!isCurrentRequest(requestGeneration, requestTicket) || !state.pending) return;
        waitForConfirmation(requestTicket);
      } catch {
        if (!isCurrentRequest(requestGeneration, requestTicket)) return;
        settle(
          "Could not change the goal. Check the connection and retry. (AGENT_GOAL_ACTION_FAILED)",
        );
      }
    },
    close() {
      closed = true;
      generation += 1;
      ticket += 1;
      admittedGoal = null;
      cancelTimer();
      state = { pending: null, error: null };
      listeners.clear();
    },
  };
}
