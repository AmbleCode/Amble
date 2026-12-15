// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// The /goal command and Amble's goal stages for one Codex conversation. The session owns the
// thread and the turns; this owns the goal state and reaches the session through CodexGoalHost.
import type { AgentGoalModeChange, AgentGoalSnapshot } from "@getpaseo/protocol/agent-goal";
import type { PromptTaskMode } from "@getpaseo/protocol/messages";
import { parseTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import type { AgentPromptInput, AgentRunOptions, AgentStreamEvent } from "../../agent-sdk-types.js";
import type { GoalSubcommand } from "../codex-app-server-agent.js";
import { CodexGoalObserver } from "./goals.js";

const PREVIOUS_SESSION_MESSAGE =
  "Goal command belongs to a previous session. Inspect that conversation before retrying. (AGENT_GOAL_CHANGED)";
const USAGE_MESSAGE = "Usage: /goal <objective>|pause|resume|clear";

interface CodexGoalClient {
  request(method: string, params?: unknown, timeoutMs?: number): Promise<unknown>;
}

export interface CodexGoalHost {
  readonly goalsEnabled: boolean;
  client(): CodexGoalClient | null;
  threadId(): string | null;
  turnId(): string | null;
  isClosed(): boolean;
  hasForegroundTurn(): boolean;
  planModeEnabled(): boolean;
  setPlanMode(enabled: boolean): void;
  hasPlanCollaborationMode(): boolean;
  /** Connect and make sure the conversation has a loaded, indexed thread. */
  openThread(): Promise<void>;
  /** Tell subscribers that the goal state in the runtime info changed. */
  publishRuntimeInfo(): void;
  emit(event: AgentStreamEvent): void;
}

export function promptTaskMode(
  prompt: AgentPromptInput,
  options?: AgentRunOptions,
): PromptTaskMode {
  return (
    options?.taskMode ?? (typeof prompt === "string" ? parseTaskModePrompt(prompt).mode : "agent")
  );
}

export class CodexGoalWorkflow {
  private readonly observer: CodexGoalObserver;
  private mutationTail: Promise<unknown> = Promise.resolve();
  private steeredTurnId: string | null = null;
  private taskPlanRestoreValue: boolean | null = null;
  private explicitPlanMode: boolean | null = null;

  constructor(
    private readonly host: CodexGoalHost,
    private readonly resume: { sessionId?: string; metadata?: Record<string, unknown> } | null,
  ) {
    this.observer = new CodexGoalObserver(resume?.metadata?.ambleGoal);
  }

  /** The plan mode a resumed conversation starts in, given the one its options ask for. */
  restorePlanMode(configured: boolean): boolean {
    let planModeEnabled = configured;
    const retainedWorkflow = this.resume?.sessionId
      ? this.observer.snapshot(this.resume.sessionId).workflowMode
      : undefined;
    if (retainedWorkflow) planModeEnabled = retainedWorkflow === "plan";
    if (typeof this.resume?.metadata?.ambleGoalPlanRestoreValue === "boolean")
      this.taskPlanRestoreValue = this.resume.metadata.ambleGoalPlanRestoreValue;
    const explicit = this.resume?.metadata?.ambleGoalExplicitPlanMode;
    if (typeof explicit === "boolean") {
      this.explicitPlanMode = explicit;
      planModeEnabled = explicit;
    }
    return planModeEnabled;
  }

  snapshot(threadId: string): AgentGoalSnapshot {
    return this.observer.snapshot(threadId);
  }

  instructions(): string | undefined {
    return this.observer.instructions(this.host.threadId());
  }

  persistenceMetadata(threadId: string): Record<string, unknown> {
    return {
      ...(this.host.goalsEnabled ? { ambleGoal: this.observer.snapshot(threadId) } : {}),
      ...(this.taskPlanRestoreValue !== null
        ? { ambleGoalPlanRestoreValue: this.taskPlanRestoreValue }
        : {}),
      ...(this.explicitPlanMode !== null
        ? { ambleGoalExplicitPlanMode: this.explicitPlanMode }
        : {}),
    };
  }

  noteExplicitPlanMode(enabled: boolean): void {
    this.taskPlanRestoreValue = null; // A later explicit native choice wins.
    this.explicitPlanMode = enabled;
  }

  prepareTurn(taskMode: PromptTaskMode): AgentGoalSnapshot | undefined {
    const threadId = this.host.threadId();
    const goalWorkflow = threadId ? this.observer.snapshot(threadId) : undefined;
    if (this.explicitPlanMode !== null) return goalWorkflow;
    const workflowMode =
      goalWorkflow?.goal && goalWorkflow.goal.status !== "complete"
        ? goalWorkflow.workflowMode
        : undefined;
    if (workflowMode) {
      if (this.host.planModeEnabled() !== (workflowMode === "plan"))
        this.host.setPlanMode(workflowMode === "plan");
    } else if (taskMode === "plan") {
      this.taskPlanRestoreValue ??= this.host.planModeEnabled();
      this.host.setPlanMode(true);
    } else if (this.taskPlanRestoreValue !== null) {
      this.host.setPlanMode(this.taskPlanRestoreValue);
      this.taskPlanRestoreValue = null;
    }
    return goalWorkflow;
  }

  setStartingMode(mode: PromptTaskMode): void {
    this.observer.setStartingMode(mode);
  }

  acknowledgeTurn(admitted: AgentGoalSnapshot | undefined, params: Record<string, unknown>): void {
    if (!admitted?.workflowNeedsUserTurn) return;
    const collaboration = params.collaborationMode as { mode?: unknown } | undefined;
    if (
      typeof collaboration?.mode !== "string" ||
      (collaboration.mode === "plan") !== (admitted.workflowMode === "plan")
    )
      return;
    this.observer.confirmWorkflowTurn(admitted);
    this.publish();
  }

  /** Apply a `thread/goal/*` notification; false when the method is something else. */
  handleNotification(method: string, params: Record<string, unknown> | undefined): boolean {
    if (method !== "thread/goal/updated" && method !== "thread/goal/cleared") return false;
    const threadId = this.host.threadId();
    if (
      !this.host.goalsEnabled ||
      !threadId ||
      params?.threadId !== threadId ||
      this.host.isClosed()
    )
      return true;
    if (method === "thread/goal/cleared") this.observer.clear(threadId);
    else if (!this.observer.observe(threadId, { goal: params.goal })) {
      this.observer.unavailable(threadId);
    }
    this.publish();
    return true;
  }

  execute(
    subcommand: GoalSubcommand,
    mode: PromptTaskMode,
    admittedThreadId: string | null,
  ): Promise<string> {
    const result = this.mutationTail.then(() => this.mutate(subcommand, mode, admittedThreadId));
    this.mutationTail = result.catch(() => undefined);
    return result;
  }

  /** Change Amble workflow metadata without replacing the native goal or turn. */
  setMode(input: AgentGoalModeChange, assertCanChange: () => Promise<void>): Promise<void> {
    const result = this.mutationTail.then(async () => {
      await assertCanChange();
      const client = this.host.client();
      if (
        !this.host.goalsEnabled ||
        !client ||
        this.host.isClosed() ||
        this.host.threadId() !== input.threadId
      )
        throw new Error("AGENT_GOAL_UNAVAILABLE");
      if (input.mode === "plan" && !this.host.hasPlanCollaborationMode())
        throw new Error("AGENT_GOAL_MODE_UNSUPPORTED");
      if (input.mode === "plan" && this.host.hasForegroundTurn())
        throw new Error("AGENT_GOAL_MODE_BUSY");
      const assertCurrent = async () => {
        await assertCanChange();
        if (
          this.host.isClosed() ||
          this.host.client() !== client ||
          this.host.threadId() !== input.threadId
        )
          throw new Error("AGENT_GOAL_CHANGED");
      };
      await this.refresh();
      await assertCurrent();
      // Validate the admitted identity before any native lifecycle operation.
      const current = this.observer.validateModeChange(input);
      const goal = current.goal!;
      const planningTransition = input.mode === "plan" || current.workflowMode === "plan";
      if (planningTransition) {
        if (this.host.hasForegroundTurn()) throw new Error("AGENT_GOAL_MODE_BUSY");
        if (input.mode === "plan") this.taskPlanRestoreValue ??= this.host.planModeEnabled();
        // The confirmation explicitly pauses automatic work. The next user turn
        // uses native Plan; no synthetic turn or second continuation dispatcher.
        if (goal.status === "active") {
          await client.request("thread/goal/set", { threadId: input.threadId, status: "paused" });
          await assertCurrent();
          await this.refresh();
          await assertCurrent();
        }
      }
      if (planningTransition && this.host.hasForegroundTurn())
        throw new Error("AGENT_GOAL_MODE_BUSY");
      this.observer.setMode(input);
      this.explicitPlanMode = null;
      if (planningTransition || current.workflowNeedsUserTurn)
        this.observer.requireWorkflowTurn(input.threadId);
      if (this.host.planModeEnabled() !== (input.mode === "plan"))
        this.host.setPlanMode(input.mode === "plan");
      this.publish();
      return undefined;
    });
    this.mutationTail = result.catch(() => undefined);
    return result;
  }

  async refresh(mode?: PromptTaskMode, expectedObjective?: string): Promise<void> {
    const client = this.host.client();
    const threadId = this.host.threadId();
    if (!client || !threadId || this.host.isClosed() || !this.host.goalsEnabled) return;
    const isCurrent = () =>
      !this.host.isClosed() && this.host.client() === client && this.host.threadId() === threadId;
    const reportedGoal = this.observer.snapshot(threadId).goal;
    await this.observer.refresh({
      threadId,
      read: () => client.request("thread/goal/get", { threadId }, 2_000),
      isCurrent,
      mode,
      expectedObjective,
      expectedCreatedAt:
        reportedGoal?.objective === expectedObjective ? reportedGoal?.createdAt : undefined,
    });
    if (isCurrent()) this.publish();
  }

  /** Steer the running turn with the current goal stage, once per turn and stage. */
  async applyTurnPolicy(turnId: string): Promise<boolean> {
    const instructions = this.instructions();
    const client = this.host.client();
    const threadId = this.host.threadId();
    if (
      !instructions ||
      !client ||
      !threadId ||
      this.host.isClosed() ||
      this.host.turnId() !== turnId ||
      this.steeredTurnId === `${turnId}:${this.observer.snapshot(threadId).workflowMode ?? "agent"}`
    )
      return true;
    const policyKey = `${turnId}:${this.observer.snapshot(threadId).workflowMode ?? "agent"}`;
    this.steeredTurnId = policyKey;
    try {
      await client.request("turn/steer", {
        threadId,
        expectedTurnId: turnId,
        input: [{ type: "text", text: instructions }],
      });
      return true;
    } catch {
      if (
        this.host.threadId() === threadId &&
        this.host.turnId() === turnId &&
        this.steeredTurnId === policyKey
      ) {
        this.host.emit({
          type: "timeline",
          provider: "codex",
          item: {
            type: "notification",
            level: "warning",
            message:
              "Goal stage guidance could not reach this turn. Continue the same conversation to apply it. (AGENT_GOAL_STEER_UNAVAILABLE)",
          },
        });
      }
      return false;
    }
  }

  private publish(): void {
    this.host.publishRuntimeInfo();
    const turnId = this.host.turnId();
    if (turnId) void this.applyTurnPolicy(turnId);
  }

  private async mutate(
    subcommand: GoalSubcommand,
    mode: PromptTaskMode,
    admittedThreadId: string | null,
  ): Promise<string> {
    if (subcommand.kind === "usage") {
      return USAGE_MESSAGE;
    }
    try {
      if (this.host.isClosed() || (admittedThreadId && this.host.threadId() !== admittedThreadId)) {
        throw new Error(PREVIOUS_SESSION_MESSAGE);
      }
      await this.host.openThread();
      const client = this.host.client();
      const threadId = this.host.threadId();
      if (!client || !threadId) {
        throw new Error("Codex thread is not available");
      }
      const assertCurrent = () => {
        if (
          this.host.isClosed() ||
          this.host.client() !== client ||
          this.host.threadId() !== threadId ||
          (admittedThreadId && this.host.threadId() !== admittedThreadId)
        ) {
          throw new Error(PREVIOUS_SESSION_MESSAGE);
        }
      };
      assertCurrent();
      const observationRevision = this.observer.observationRevision();
      switch (subcommand.kind) {
        case "set": {
          await this.setNativeGoal(
            client,
            threadId,
            subcommand.objective,
            mode,
            observationRevision,
            assertCurrent,
          );
          return `Goal set: ${subcommand.objective}`;
        }
        case "pause": {
          await client.request("thread/goal/set", {
            threadId,
            status: "paused",
          });
          assertCurrent();
          await this.refresh();
          return "Goal paused.";
        }
        case "resume": {
          const workflow = this.observer.snapshot(threadId);
          if (workflow.workflowMode === "plan" || workflow.workflowNeedsUserTurn)
            return "Send a request in the selected execution mode before resuming automatic goal work. Plan keeps automatic work paused. (AGENT_GOAL_NEXT_REQUEST_REQUIRED)";
          await client.request("thread/goal/set", {
            threadId,
            status: "active",
          });
          assertCurrent();
          await this.refresh();
          return "Goal resumed.";
        }
        case "clear": {
          await client.request("thread/goal/clear", {
            threadId,
          });
          assertCurrent();
          this.observer.clearMutation(threadId, observationRevision);
          this.publish();
          return "Goal cleared.";
        }
        default:
          return USAGE_MESSAGE;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown error";
      return `Failed to update goal: ${message}`;
    } finally {
      if (subcommand.kind === "set") this.observer.expectCreation();
    }
  }

  private async setNativeGoal(
    client: CodexGoalClient,
    threadId: string,
    objective: string,
    mode: PromptTaskMode,
    revision: number,
    assertCurrent: () => void,
  ): Promise<void> {
    const existing = this.observer.snapshot(threadId);
    const sameGoal = existing.goal?.objective === objective && existing.goal.status !== "complete";
    const taskMode = sameGoal ? (existing.workflowMode ?? mode) : mode;
    if (taskMode === "plan" && !this.host.hasPlanCollaborationMode())
      throw new Error("AGENT_GOAL_MODE_UNSUPPORTED");
    const needsUserTurn =
      taskMode === "plan" || existing.workflowNeedsUserTurn === true || this.host.planModeEnabled();
    this.observer.expectCreation(objective, taskMode);
    if (taskMode === "plan") this.taskPlanRestoreValue ??= this.host.planModeEnabled();
    const response = await client.request("thread/goal/set", {
      threadId,
      objective,
      status: needsUserTurn ? "paused" : "active",
    });
    assertCurrent();
    if (!sameGoal) this.explicitPlanMode = null;
    if (this.explicitPlanMode === null && this.host.planModeEnabled() !== (taskMode === "plan"))
      this.host.setPlanMode(taskMode === "plan");
    if (!this.observer.observeMutation(threadId, response, taskMode, revision))
      await this.refresh(taskMode, objective);
    const observed = this.observer.snapshot(threadId);
    if (
      needsUserTurn &&
      observed.goal?.objective === objective &&
      observed.workflowMode === taskMode
    )
      this.observer.requireWorkflowTurn(threadId);
    this.publish();
  }
}
