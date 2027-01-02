import { randomUUID } from "node:crypto";
import { currentLabelKey } from "@getpaseo/protocol/amble-labels";
import type {
  AgentManager,
  AgentManagerEvent,
  ManagedAgent,
} from "../../../server/agent/agent-manager.js";
import type {
  AgentRunOptions,
  AgentSessionConfig,
  AgentStreamEvent,
} from "../../../server/agent/agent-sdk-types.js";
import type { BoundaryGoal } from "./boundary.js";
import { continuationPrompt, handoffDue, HANDOFF_REQUEST, parseHandoff } from "./summary.js";
import { suggestHandoffBoundary } from "./boundary.js";
import {
  clearedSuggestionLabels,
  HANDOFF_ACCEPT,
  HANDOFF_NEXT,
  HANDOFF_PREVIOUS,
  HANDOFF_STATE,
  HANDOFF_SUGGESTION,
  HANDOFF_SUGGESTION_DISMISSED,
  HANDOFF_SUGGESTION_ID,
  preservedHandoffLabels,
  readHandoffSuggestion,
  suggestionLabels,
  type HandoffSuggestion,
} from "./contracts.js";
import { buildTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import { isAmbleOwnAgent, outsideSteeringFor } from "../../safety/amble-permissions/index.js";

export { HANDOFF_STATE, HANDOFF_NEXT, HANDOFF_PREVIOUS };

function handoffContinuation(summary: string, options: AgentRunOptions): string {
  const text = continuationPrompt(summary);
  return options.goalHandoffStart && options.taskMode
    ? buildTaskModePrompt({ mode: options.taskMode, text })
    : text;
}

type Phase =
  | "requesting"
  | "waiting"
  | "steered"
  | "summarizing"
  | "creating"
  | "starting"
  | "done";
interface Attempt {
  source: ManagedAgent;
  phase: Phase;
  originalTurnId: string | null;
  completed: boolean;
  canceled: boolean;
  ownMessageId: string;
  taskMode?: AgentRunOptions["taskMode"];
  admitted: boolean;
  knownUserMessages: Set<string>;
  creationSelection?: string;
}
/** Amble goal and cross-host fields that the handoff reads from the host's agent records. */
interface HandoffAgentFields {
  crossHostLocalWorker?: boolean;
  managedGoal?: { id: string; goal: { status: BoundaryGoal["status"] } } & Omit<
    BoundaryGoal,
    "id" | "status"
  >;
}
function handoffFields(agent: ManagedAgent): HandoffAgentFields {
  return agent as ManagedAgent & HandoffAgentFields;
}

export interface ContextHandoffDependencies {
  manager: Pick<
    AgentManager,
    | "subscribe"
    | "listAgents"
    | "getAgent"
    | "getTimeline"
    | "hasInFlightRun"
    | "steerAgentRun"
    | "runAgent"
    | "getLastAssistantMessage"
    | "createAgent"
    | "updateAgentMetadata"
  > & {
    renewAgentContext(
      agentId: string,
      overrides: Partial<AgentSessionConfig>,
      assertCanRenew: () => void,
    ): Promise<ManagedAgent>;
  };
  enabled(): boolean;
  /** Bootstrap enables in-place renewal; old successor records remain readable. */
  reuseChat?(): boolean;
  authorize(agent: ManagedAgent): Promise<void>;
  assertAuthority(agent: ManagedAgent): void;
  runOptions(
    agent: ManagedAgent,
  ): Pick<AgentRunOptions, "remoteExecutionActor" | "assertRemoteExecutionAuthority">;
  report(code: string, agentId: string): void;
  transferGoal?(
    sourceId: string,
    targetId: string,
    options: AgentRunOptions,
  ): Promise<AgentRunOptions>;
  releaseContinuation?(agentId: string, failedGoal?: { goalId: string; revision: number }): void;
  sourceGoalOptions?(agentId: string, options: AgentRunOptions): AgentRunOptions;
}

/** Observes the existing lifecycle; never interrupts work or resumes a native handle. */
export class ContextHandoffService {
  private readonly attempts = new Map<string, Attempt>();
  private readonly successors = new Map<string, Attempt>();
  private readonly pending = new Set<Promise<void>>();
  private readonly recovering = new Set<string>();
  /** Chats whose handoff state is being saved. Their live labels still show the earlier state. */
  private readonly marking = new Set<string>();
  private readonly unsubscribe: () => void;
  private closed = false;

  constructor(private readonly dependencies: ContextHandoffDependencies) {
    this.unsubscribe = dependencies.manager.subscribe((event) => this.onEvent(event), {
      replayState: false,
    });
    for (const agent of dependencies.manager.listAgents()) {
      this.recover(agent);
      // An acceptance that survived a restart is retained as a suggestion, never
      // replayed automatically. The person can accept it again.
      if (agent.labels[HANDOFF_ACCEPT])
        this.enqueue(() =>
          this.dependencies.manager.updateAgentMetadata(agent.id, {
            labels: { [HANDOFF_ACCEPT]: "" },
          }),
        );
    }
  }

  configurationChanged(): void {
    if (this.dependencies.enabled()) return;
    for (const attempt of this.attempts.values()) this.cancel(attempt);
    for (const agent of this.dependencies.manager.listAgents()) this.clearSuggestion(agent);
  }

  revokePrincipal(principalId: string): void {
    for (const attempt of this.attempts.values()) {
      if (
        attempt.source.owner?.kind === "device" &&
        attempt.source.owner.principalId === principalId
      )
        this.cancel(attempt);
    }
    for (const agent of this.dependencies.manager.listAgents()) {
      if (agent.owner?.kind === "device" && agent.owner.principalId === principalId)
        this.clearSuggestion(agent);
    }
  }

  close(): void {
    this.closed = true;
    this.unsubscribe();
    for (const attempt of this.attempts.values()) attempt.canceled = true;
    this.attempts.clear();
    this.successors.clear();
  }

  async settled(): Promise<void> {
    while (this.pending.size) await Promise.allSettled(this.pending);
  }

  isTransitioning(agentId: string): boolean {
    return this.attempts.has(agentId);
  }

  private launch(attempt: Attempt, work: () => Promise<void>): void {
    // Provider admission drains the manager's event tail. Never call it inside that tail.
    const task = new Promise<void>((resolve) => setImmediate(resolve))
      .then(work)
      .catch((error: unknown) => this.fail(attempt, error));
    this.pending.add(task);
    void task.finally(() => this.pending.delete(task)).catch(() => undefined);
  }

  private cancel(attempt: Attempt): void {
    if (attempt.canceled || attempt.phase === "done") return;
    attempt.canceled = true;
    this.launch(attempt, () => this.fail(attempt, new Error("CONTEXT_HANDOFF_CANCELED")));
  }

  /** Feature-local label writes run outside the manager's event tail. */
  private enqueue(work: () => Promise<void>): void {
    const task = new Promise<void>((resolve) => setImmediate(resolve))
      .then(work)
      .catch(() => undefined);
    this.pending.add(task);
    void task.finally(() => this.pending.delete(task)).catch(() => undefined);
  }

  private clearSuggestion(agent: Pick<ManagedAgent, "id" | "labels">): void {
    if (
      !agent.labels[HANDOFF_SUGGESTION] &&
      !agent.labels[HANDOFF_SUGGESTION_ID] &&
      !agent.labels[HANDOFF_ACCEPT]
    )
      return;
    this.enqueue(() =>
      this.dependencies.manager.updateAgentMetadata(agent.id, {
        labels: clearedSuggestionLabels(),
      }),
    );
  }

  private boundarySafe(agent: ManagedAgent, stage: "suggest" | "accept"): boolean {
    if (agent.pendingPermissions.size > 0) return false;
    const runningChild = this.dependencies.manager
      .listAgents()
      .some(
        (candidate) =>
          candidate.id !== agent.id &&
          candidate.labels["amble.parent-agent-id"] === agent.id &&
          candidate.lifecycle === "running",
      );
    if (runningChild) return false;
    // A turn_completed event is the explicit boundary; the run has not necessarily
    // settled in this event tail. Acceptance requires a genuinely idle chat.
    if (stage === "accept") {
      if (agent.lifecycle !== "idle") return false;
      if (this.dependencies.manager.hasInFlightRun(agent.id)) return false;
    }
    return true;
  }

  private recover(agent: ManagedAgent): void {
    if (
      this.closed ||
      this.attempts.has(agent.id) ||
      this.recovering.has(agent.id) ||
      !["preparing", "creating"].includes(agent.labels[HANDOFF_STATE] ?? "")
    )
      return;
    this.recovering.add(agent.id);
    const task = new Promise<void>((resolve) => setImmediate(resolve))
      .then(() => this.recoverInterrupted(agent.id))
      .catch(() => this.dependencies.report("CONTEXT_HANDOFF_FAILED", agent.id));
    this.pending.add(task);
    void task
      .finally(() => {
        this.pending.delete(task);
        this.recovering.delete(agent.id);
      })
      .catch(() => undefined);
  }

  private async recoverInterrupted(agentId: string): Promise<void> {
    const current = this.dependencies.manager.getAgent(agentId);
    if (
      this.closed ||
      !current ||
      this.attempts.has(agentId) ||
      this.marking.has(agentId) ||
      !["preparing", "creating"].includes(current.labels[HANDOFF_STATE] ?? "")
    )
      return;
    // A durable intent is ambiguous after restart. Retain both agents for review; never replay it.
    await this.dependencies.manager.updateAgentMetadata(current.id, {
      labels: { [HANDOFF_STATE]: "failed" },
    });
  }

  private current(attempt: Attempt): ManagedAgent {
    const agent = this.dependencies.manager.getAgent(attempt.source.id);
    if (
      this.closed ||
      attempt.canceled ||
      !this.dependencies.enabled() ||
      !agent ||
      !("session" in agent) ||
      !("session" in attempt.source) ||
      agent.session !== attempt.source.session ||
      agent.cwd !== attempt.source.cwd ||
      agent.workspaceId !== attempt.source.workspaceId ||
      JSON.stringify(agent.owner ?? null) !== JSON.stringify(attempt.source.owner ?? null) ||
      agent.lifecycle === "closed" ||
      agent.lifecycle === "error" ||
      agent.labels[HANDOFF_STATE] === "canceled"
    )
      throw new Error("CONTEXT_HANDOFF_CANCELED");
    if (
      agent.labels["amble.parent-agent-id"] ||
      (attempt.creationSelection && attempt.creationSelection !== this.selection(agent))
    )
      throw new Error("CONTEXT_HANDOFF_CANCELED");
    this.dependencies.assertAuthority(agent);
    return agent;
  }

  private onEvent(event: AgentManagerEvent): void {
    if (event.type === "agent_state") {
      const attempt = this.attempts.get(event.agent.id);
      if (
        attempt &&
        attempt.phase !== "done" &&
        (event.agent.labels[HANDOFF_STATE] === "canceled" || event.agent.lifecycle === "closed")
      )
        this.cancel(attempt);
      if (!attempt) {
        this.recover(event.agent);
        this.enqueue(() => this.reconcileSuggestion(event.agent));
      }
      return;
    }
    if (event.type !== "agent_stream") return;
    const admission = this.successors.get(event.agentId);
    if (admission && event.event.type === "turn_started") {
      admission.admitted = true;
      admission.phase = "done";
      this.marking.add(admission.source.id);
      this.attempts.delete(admission.source.id);
      this.successors.delete(event.agentId);
      this.launch(admission, () =>
        this.mark(
          admission,
          event.agentId === admission.source.id ? "continued_here" : "continued",
        ),
      );
    }
    const agent = this.dependencies.manager.getAgent(event.agentId);
    if (!agent) return;
    const stream = event.event;
    const attempt = this.attempts.get(agent.id);
    if (attempt) {
      this.onAttemptStream(attempt, agent, stream);
      return;
    }
    if (!this.eligible(agent)) {
      this.clearSuggestion(agent);
      return;
    }
    if (
      stream.type === "turn_started" ||
      stream.type === "turn_canceled" ||
      stream.type === "turn_failed"
    ) {
      this.clearSuggestion(agent);
      return;
    }
    if (stream.type === "timeline" && stream.item.type === "user_message") {
      this.clearSuggestion(agent);
      return;
    }
    if (stream.type !== "usage_updated" && stream.type !== "turn_completed") return;
    if (handoffDue(agent.lastUsage)) {
      if (stream.type === "usage_updated") this.clearSuggestion(agent);
      this.enqueue(() => this.startAutomatic(agent, stream.type === "turn_completed"));
      return;
    }
    if (stream.type === "turn_completed")
      this.enqueue(() => this.considerBoundary(agent, stream.turnId));
  }

  private async startAutomatic(agent: ManagedAgent, completed: boolean): Promise<void> {
    const history = await this.dependencies.manager.getTimeline(agent.id);
    // Two due signals can arrive while the first is still preparing; only one handoff starts.
    if (this.attempts.has(agent.id)) return;
    const lastUser = history.findLast((item) => item.type === "user_message");
    const next: Attempt = {
      source: agent,
      phase: "requesting",
      originalTurnId: agent.activeTurnId,
      completed,
      canceled: false,
      ownMessageId: randomUUID(),
      admitted: false,
      knownUserMessages: new Set(),
      taskMode: lastUser?.type === "user_message" ? lastUser.taskMode : undefined,
    };
    next.knownUserMessages = new Set(
      history.flatMap((item) =>
        item.type === "user_message"
          ? [item.clientMessageId, item.messageId].filter((id): id is string => Boolean(id))
          : [],
      ),
    );
    this.attempts.set(agent.id, next);
    this.launch(next, () => this.request(next));
  }

  /**
   * Records an explicit task-boundary suggestion. It never dispatches, authorizes
   * or renews; acceptance re-enters the ordinary request path.
   */
  private async considerBoundary(agent: ManagedAgent, turnId: string | undefined): Promise<void> {
    if (
      this.closed ||
      !this.dependencies.enabled() ||
      !this.eligible(agent) ||
      !this.boundarySafe(agent, "suggest")
    ) {
      this.clearSuggestion(agent);
      return;
    }
    const history = await this.dependencies.manager.getTimeline(agent.id);
    const lastUser = history.findLast((item) => item.type === "user_message");
    const lastAssistant = history.findLast((item) => item.type === "assistant_message");
    const lastTodo = history.findLast((item) => item.type === "todo");
    const managedGoal = handoffFields(agent).managedGoal;
    const suggestion = suggestHandoffBoundary({
      turnId: turnId ?? agent.activeTurnId ?? null,
      taskMode: lastUser?.type === "user_message" ? lastUser.taskMode : undefined,
      goal: managedGoal
        ? {
            id: managedGoal.id,
            status: managedGoal.goal.status,
            workflowMode: managedGoal.workflowMode,
            workflowNeedsUserTurn: managedGoal.workflowNeedsUserTurn,
            revision: managedGoal.revision,
          }
        : undefined,
      lastAssistantText:
        lastAssistant?.type === "assistant_message" ? lastAssistant.text : undefined,
      lastTodo:
        lastTodo?.type === "todo"
          ? {
              total: lastTodo.items.length,
              completed: lastTodo.items.filter(
                (item) => item.completed || item.status === "completed",
              ).length,
            }
          : undefined,
    });
    if (!suggestion) {
      this.clearSuggestion(agent);
      return;
    }
    if (
      agent.labels[HANDOFF_SUGGESTION_ID] === suggestion.id ||
      agent.labels[HANDOFF_SUGGESTION_DISMISSED] === suggestion.id
    )
      return;
    this.enqueue(() => this.writeSuggestion(agent.id, suggestion));
  }

  private async writeSuggestion(agentId: string, suggestion: HandoffSuggestion): Promise<void> {
    const agent = this.dependencies.manager.getAgent(agentId);
    if (
      !agent ||
      this.closed ||
      this.attempts.has(agentId) ||
      !this.dependencies.enabled() ||
      !this.eligible(agent) ||
      !this.boundarySafe(agent, "suggest")
    )
      return;
    if (
      agent.labels[HANDOFF_SUGGESTION_ID] === suggestion.id ||
      agent.labels[HANDOFF_SUGGESTION_DISMISSED] === suggestion.id
    )
      return;
    // A queued turn may start between the terminal event and this deferred write.
    if (
      agent.lifecycle === "running" &&
      agent.activeTurnId &&
      suggestion.turnId &&
      agent.activeTurnId !== suggestion.turnId
    )
      return;
    await this.dependencies.manager.updateAgentMetadata(agentId, {
      labels: suggestionLabels(suggestion),
    });
  }

  /** Accepts a suggestion only by re-entering the existing authorized request path. */
  private async reconcileSuggestion(agent: ManagedAgent): Promise<void> {
    const accepted = agent.labels[HANDOFF_ACCEPT];
    if (!accepted || this.closed || this.attempts.has(agent.id)) return;
    const suggestion = readHandoffSuggestion(agent.labels);
    if (
      !this.dependencies.enabled() ||
      !this.eligible(agent) ||
      agent.labels[HANDOFF_SUGGESTION_DISMISSED] === accepted ||
      !suggestion ||
      suggestion.id !== accepted ||
      !this.boundarySafe(agent, "accept")
    ) {
      this.enqueue(() =>
        this.dependencies.manager.updateAgentMetadata(agent.id, {
          labels: { [HANDOFF_ACCEPT]: "" },
        }),
      );
      return;
    }
    const history = await this.dependencies.manager.getTimeline(agent.id);
    const lastUser = history.findLast((item) => item.type === "user_message");
    const next: Attempt = {
      source: agent,
      phase: "requesting",
      originalTurnId: null,
      completed: true,
      canceled: false,
      ownMessageId: randomUUID(),
      admitted: false,
      knownUserMessages: new Set(),
      taskMode: lastUser?.type === "user_message" ? lastUser.taskMode : undefined,
    };
    next.knownUserMessages = new Set(
      history.flatMap((item) =>
        item.type === "user_message"
          ? [item.clientMessageId, item.messageId].filter((id): id is string => Boolean(id))
          : [],
      ),
    );
    this.attempts.set(agent.id, next);
    this.launch(next, () => this.request(next));
  }

  private eligible(agent: ManagedAgent): boolean {
    // Host-owned chats historically have no owner stamp; device stamps identify Developers.
    return !(
      this.closed ||
      !this.dependencies.enabled() ||
      agent.internal ||
      handoffFields(agent).crossHostLocalWorker ||
      agent.owner?.kind === "daemon" ||
      !agent.workspaceId ||
      agent.labels["amble.parent-agent-id"] ||
      (agent.labels[HANDOFF_STATE] && agent.labels[HANDOFF_STATE] !== "continued_here") ||
      agent.labels[HANDOFF_NEXT]
    );
  }

  private cancelsAttempt(attempt: Attempt, agent: ManagedAgent, stream: AgentStreamEvent): boolean {
    if (
      (stream.type === "turn_canceled" || stream.type === "turn_failed") &&
      (!stream.turnId ||
        stream.turnId === agent.activeTurnId ||
        stream.turnId === attempt.originalTurnId)
    )
      return true;
    if (stream.type === "timeline" && stream.item.type === "user_message") {
      const known = [stream.item.clientMessageId, stream.item.messageId].some(
        (id) => id && attempt.knownUserMessages.has(id),
      );
      return (
        !known &&
        stream.item.clientMessageId !== attempt.ownMessageId &&
        stream.item.text !== HANDOFF_REQUEST
      );
    }
    return (
      stream.type === "turn_started" &&
      (attempt.phase === "waiting" || attempt.phase === "creating")
    );
  }

  private onAttemptStream(attempt: Attempt, agent: ManagedAgent, stream: AgentStreamEvent): void {
    if (attempt.phase === "done") return;
    if (this.cancelsAttempt(attempt, agent, stream)) this.cancel(attempt);
    if (attempt.canceled) return;
    if (
      stream.type !== "turn_completed" ||
      (stream.turnId && stream.turnId !== attempt.originalTurnId)
    )
      return;
    attempt.completed = true;
    if (attempt.phase === "steered") {
      attempt.phase = "creating";
      this.launch(attempt, () => this.continue(attempt));
    } else if (attempt.phase === "waiting") {
      attempt.phase = "summarizing";
      this.launch(attempt, () => this.summarize(attempt));
    }
  }

  private async mark(
    attempt: Attempt,
    state: string,
    extra: Record<string, string> = {},
  ): Promise<void> {
    this.marking.add(attempt.source.id);
    try {
      // A failed rotation can leave a durable closed chat without a live runtime.
      await this.dependencies.manager.updateAgentMetadata(attempt.source.id, {
        labels: {
          [HANDOFF_STATE]: state,
          ...clearedSuggestionLabels(),
          ...extra,
        },
      });
    } finally {
      this.marking.delete(attempt.source.id);
    }
  }

  private options(attempt: Attempt, agent: ManagedAgent, continuation = false): AgentRunOptions {
    const options: AgentRunOptions = {
      ...this.dependencies.runOptions(agent),
      goalUserRequest: false,
      goalHandoffSummary: !continuation && agent.id === attempt.source.id,
      goalHandoffSource: {
        agentId: attempt.source.id,
        goalId: handoffFields(attempt.source).managedGoal?.id,
        revision: handoffFields(attempt.source).managedGoal?.revision,
      },
      clientMessageId: attempt.ownMessageId,
      ...(attempt.taskMode ? { taskMode: attempt.taskMode } : {}),
      assertCanRun: () => {
        if (!continuation || !attempt.admitted) this.current(attempt);
        this.dependencies.assertAuthority(agent);
      },
    };
    return agent.id === attempt.source.id
      ? (this.dependencies.sourceGoalOptions?.(agent.id, options) ?? options)
      : options;
  }

  private selection(agent: ManagedAgent): string {
    return JSON.stringify({
      model:
        agent.runtimeInfo?.model === undefined
          ? agent.config.model
          : (agent.runtimeInfo.model ?? undefined),
      thinkingOptionId:
        agent.runtimeInfo?.thinkingOptionId === undefined
          ? agent.config.thinkingOptionId
          : (agent.runtimeInfo.thinkingOptionId ?? undefined),
      modeId: agent.currentModeId ?? agent.config.modeId,
    });
  }

  private async request(attempt: Attempt): Promise<void> {
    if (this.closed || attempt.canceled || !this.dependencies.enabled())
      throw new Error("CONTEXT_HANDOFF_CANCELED");
    await this.dependencies.authorize(attempt.source);
    this.current(attempt);
    await this.mark(attempt, "preparing");
    let agent = this.current(attempt);
    if (agent.lifecycle === "running" && agent.activeTurnId === attempt.originalTurnId) {
      const result = await this.dependencies.manager.steerAgentRun(
        agent.id,
        HANDOFF_REQUEST,
        this.options(attempt, agent),
      );
      agent = this.current(attempt);
      if (result.status === "accepted") {
        if (attempt.completed) {
          attempt.phase = "creating";
          await this.continue(attempt);
        } else attempt.phase = "steered";
        return;
      }
      if (!attempt.completed && agent.lifecycle === "running") {
        attempt.phase = "waiting";
        return;
      }
    }
    attempt.phase = "summarizing";
    await this.summarize(attempt);
  }

  private async summarize(attempt: Attempt): Promise<void> {
    await this.dependencies.authorize(this.current(attempt));
    const agent = this.current(attempt);
    if (
      agent.lifecycle !== "idle" ||
      this.dependencies.manager.hasInFlightRun(agent.id) ||
      agent.pendingPermissions.size
    )
      throw new Error("CONTEXT_HANDOFF_CANCELED");
    const result = await this.dependencies.manager.runAgent(
      agent.id,
      HANDOFF_REQUEST,
      this.options(attempt, agent),
    );
    if (result.canceled) throw new Error("CONTEXT_HANDOFF_CANCELED");
    attempt.phase = "creating";
    await this.continue(attempt, result.finalText);
  }

  private async continue(attempt: Attempt, text?: string): Promise<void> {
    await this.dependencies.authorize(this.current(attempt));
    const summary = parseHandoff(
      text ?? (await this.dependencies.manager.getLastAssistantMessage(attempt.source.id)) ?? "",
    );
    let agent = this.current(attempt);
    if (
      agent.lifecycle !== "idle" ||
      this.dependencies.manager.hasInFlightRun(agent.id) ||
      agent.pendingPermissions.size
    )
      throw new Error("CONTEXT_HANDOFF_CANCELED");
    if (summary.kind === "complete") {
      await this.mark(attempt, "complete");
      attempt.phase = "done";
      this.attempts.delete(attempt.source.id);
      this.dependencies.releaseContinuation?.(attempt.source.id);
      return;
    }
    const preserved = preservedHandoffLabels(summary);
    if (this.dependencies.reuseChat?.()) {
      await this.continueInChat(attempt, summary.summary, agent, preserved);
      return;
    }
    await this.continueInNewChat(attempt, summary.summary, agent, preserved);
  }

  private async continueInNewChat(
    attempt: Attempt,
    summary: string,
    agent: ManagedAgent,
    preserved: Record<string, string>,
  ): Promise<void> {
    const successorId = randomUUID();
    // Durable intent prevents automatic replay after an ambiguous creation or host restart.
    await this.mark(attempt, "creating", { [HANDOFF_NEXT]: successorId, ...preserved });
    await this.dependencies.authorize(this.current(attempt));
    agent = this.current(attempt);
    attempt.creationSelection = this.selection(agent);
    const labels: Record<string, string> = { ...agent.labels, [HANDOFF_PREVIOUS]: agent.id };
    // Both spellings go: a spelling left behind is copied back when the successor is created.
    for (const key of Object.keys(labels)) {
      const name = currentLabelKey(key);
      if (
        name === HANDOFF_STATE ||
        name === HANDOFF_NEXT ||
        name.startsWith("amble.open-agent-tab.")
      )
        delete labels[key];
    }
    // What somebody else said travels in the summary, and so does the mark.
    if (!(await isAmbleOwnAgent(agent.id)))
      outsideSteeringFor(this.dependencies.manager)?.mark(successorId);
    const successor = await this.dependencies.manager.createAgent(
      {
        ...agent.config,
        model:
          agent.runtimeInfo?.model === undefined
            ? agent.config.model
            : (agent.runtimeInfo.model ?? undefined),
        thinkingOptionId:
          agent.runtimeInfo?.thinkingOptionId === undefined
            ? agent.config.thinkingOptionId
            : (agent.runtimeInfo.thinkingOptionId ?? undefined),
        modeId: agent.currentModeId ?? agent.config.modeId,
      },
      successorId,
      {
        workspaceId: agent.workspaceId,
        owner: agent.owner,
        labels,
        initialTitle: `${(agent.config.title ?? "Task").slice(0, 180)} (continued)`,
      },
    );
    await this.dependencies.authorize(this.current(attempt));
    this.current(attempt);
    await this.dependencies.authorize(successor);
    this.current(attempt);
    let runOptions = this.options(attempt, successor);
    // The source guards admission only. An admitted successor retains its independent lifecycle.
    runOptions.assertCanRun = () => {
      if (!attempt.admitted) this.current(attempt);
      this.dependencies.assertAuthority(successor);
    };
    runOptions =
      (await this.dependencies.transferGoal?.(agent.id, successor.id, runOptions)) ?? runOptions;
    this.current(attempt);
    this.dependencies.assertAuthority(successor);
    this.successors.set(successor.id, attempt);
    const run = this.dependencies.manager.runAgent(
      successor.id,
      handoffContinuation(summary, runOptions),
      runOptions,
    );
    void run.catch(() => {
      this.successors.delete(successor.id);
      this.dependencies.report("CONTEXT_HANDOFF_CONTINUATION_FAILED", successor.id);
      if (!attempt.admitted) {
        this.launch(attempt, () =>
          this.fail(attempt, new Error("CONTEXT_HANDOFF_CONTINUATION_FAILED")),
        );
      }
      // Successor errors and Stop already surface through AgentManager's normal lifecycle.
    });
  }

  private async continueInChat(
    attempt: Attempt,
    summary: string,
    agent: ManagedAgent,
    preserved: Record<string, string>,
  ): Promise<void> {
    await this.mark(attempt, "creating", preserved);
    attempt.creationSelection = this.selection(agent);
    const renewed = await this.dependencies.manager.renewAgentContext(
      agent.id,
      {
        model:
          agent.runtimeInfo?.model === undefined
            ? agent.config.model
            : (agent.runtimeInfo.model ?? undefined),
        thinkingOptionId:
          agent.runtimeInfo?.thinkingOptionId === undefined
            ? agent.config.thinkingOptionId
            : (agent.runtimeInfo.thinkingOptionId ?? undefined),
        modeId: agent.currentModeId ?? agent.config.modeId,
      },
      () => {
        this.options(attempt, agent).assertCanRun?.();
      },
    );
    // Native identity changed, so obtain a new approval before any continuation egress.
    attempt.source = renewed;
    // The summary request and continuation share a chat, so they need distinct dedupe IDs.
    attempt.ownMessageId = randomUUID();
    await this.dependencies.authorize(renewed);
    this.current(attempt);
    const options = {
      ...this.options(attempt, renewed, true),
      taskMode: handoffFields(renewed).managedGoal?.workflowMode ?? attempt.taskMode,
    };
    attempt.phase = "starting";
    this.successors.set(renewed.id, attempt);
    void this.dependencies.manager
      .runAgent(
        renewed.id,
        options.taskMode
          ? buildTaskModePrompt({ mode: options.taskMode, text: continuationPrompt(summary) })
          : continuationPrompt(summary),
        options,
      )
      .catch(() => {
        this.successors.delete(renewed.id);
        if (!attempt.admitted)
          this.launch(attempt, () =>
            this.fail(attempt, new Error("CONTEXT_HANDOFF_CONTINUATION_FAILED")),
          );
        else this.dependencies.report("CONTEXT_HANDOFF_CONTINUATION_FAILED", renewed.id);
      });
  }

  private async fail(attempt: Attempt, error: unknown): Promise<void> {
    if (attempt.phase === "done") return;
    attempt.phase = "done";
    this.attempts.delete(attempt.source.id);
    const code =
      error instanceof Error &&
      [
        "CONTEXT_HANDOFF_CANCELED",
        "CONTEXT_HANDOFF_DENIED",
        "CONTEXT_HANDOFF_SUMMARY_INVALID",
        "CONTEXT_HANDOFF_CONTINUATION_FAILED",
      ].includes(error.message)
        ? error.message
        : "CONTEXT_HANDOFF_FAILED";
    const sourceGoal = handoffFields(attempt.source).managedGoal;
    this.dependencies.report(code, attempt.source.id);
    await this.mark(attempt, code === "CONTEXT_HANDOFF_CANCELED" ? "canceled" : "failed").catch(
      () => undefined,
    );
    this.dependencies.releaseContinuation?.(
      attempt.source.id,
      code === "CONTEXT_HANDOFF_CANCELED" || !sourceGoal
        ? undefined
        : { goalId: sourceGoal.id, revision: sourceGoal.revision },
    );
  }
}
