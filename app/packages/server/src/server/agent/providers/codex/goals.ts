import { z } from "zod";
import { randomUUID } from "node:crypto";
import {
  AgentGoalSchema,
  AgentGoalSnapshotSchema,
  type AgentGoalSnapshot,
  type AgentGoalModeChange,
} from "@getpaseo/protocol/agent-goal";
import type { PromptTaskMode } from "@getpaseo/protocol/task-mode";
import { buildTaskModePrompt } from "@getpaseo/client/internal/task-mode";

const NativeGoalSchema = AgentGoalSchema.omit({ taskMode: true }).extend({
  threadId: z.string().min(1),
});
// The native schema omits its optional goal field when no goal is set.
const ResponseSchema = z.object({ goal: NativeGoalSchema.nullable().optional() });
type NativeGoal = z.infer<typeof NativeGoalSchema>;

function sameNativeGoal(
  previous: AgentGoalSnapshot | undefined,
  threadId: string,
  native: NativeGoal | null,
): boolean {
  return Boolean(
    native &&
    previous?.threadId === threadId &&
    previous.goal?.objective === native.objective &&
    previous.goal?.createdAt === native.createdAt &&
    !(previous.goal?.status === "complete" && native.status !== "complete"),
  );
}

/** Goal automation remains native; this policy composes the existing Amble team tools. */
export const MULTITASK_GOAL_INSTRUCTIONS = [
  "Current goal stage: multitask.",
  "The goal objective and budget are separate from its stage. Follow an explicit confirmed stage change, replacing earlier mode guidance while retaining existing workers, assignments, results and drafts.",
  "The current goal uses Amble Multitask. Continue coordinating multiple managed agents toward that goal across turns until it is complete, paused, blocked, or limited.",
  "Keep a current plan of remaining work and real completion criteria using the existing to-do tools. Inspect get_multitask_teams and get_queued_agent_tasks when available; retain each assignment, worker identity, results, verification and unresolved blockers.",
  "Use the existing Amble orchestration settings and authorized local or across-computer worker owners. Reuse assigned workers and retain their computer/workspace identities; a mode change grants no additional access.",
  "Reuse the existing assigned workers for unfinished work. Start further useful assignments with create_agents as needed; use at least two workers unless the owner requested an exact count. Honor that count, configured concurrency limits, ownership claims and all existing permissions. Never recursively multiply the requested team or invent work.",
  "Collect and integrate actual worker results and verify the goal's completion criteria. Finished workers alone do not mean the goal is complete. Do not mark the goal complete while required work remains. Pause or cancellation stops future goal work without discarding its history or granting permission to stop unrelated tasks.",
].join("\n");

/** Native reads and notifications are fenced by thread identity and observation revision. */
export class CodexGoalObserver {
  private value: AgentGoalSnapshot | undefined;
  private revision = 0;
  private binding:
    | { threadId: string; objective: string; createdAt?: number; mode: PromptTaskMode }
    | undefined;
  private startingMode: PromptTaskMode = "agent";
  private expectedCreation: { objective: string; mode: PromptTaskMode } | undefined;

  constructor(retained?: unknown) {
    const parsed = AgentGoalSnapshotSchema.safeParse(retained);
    if (parsed.success) {
      this.value = {
        ...parsed.data,
        availability: "unavailable",
        ...(parsed.data.goal ? { workflowGoalId: randomUUID() } : {}),
      };
      if (parsed.data.goal) {
        this.binding = {
          threadId: parsed.data.threadId,
          objective: parsed.data.goal.objective,
          createdAt: parsed.data.goal.createdAt,
          mode: parsed.data.workflowMode ?? parsed.data.goal.taskMode ?? "agent",
        };
      }
    }
  }

  snapshot(threadId: string): AgentGoalSnapshot {
    return this.value?.threadId === threadId
      ? { ...this.value, modeChangeSupported: true }
      : {
          version: 1,
          threadId,
          availability: "unavailable",
          goal: null,
          modeChangeSupported: true,
        };
  }

  setStartingMode(mode: PromptTaskMode): void {
    this.startingMode = mode;
  }

  expectCreation(objective?: string, mode: PromptTaskMode = "agent"): void {
    this.expectedCreation = objective === undefined ? undefined : { objective, mode };
  }

  observe(threadId: string, response: unknown, mode?: PromptTaskMode): boolean {
    const parsed = ResponseSchema.safeParse(response);
    if (!parsed.success || (parsed.data.goal && parsed.data.goal.threadId !== threadId))
      return false;
    const native = parsed.data.goal ?? null;
    const sameObservedGoal = sameNativeGoal(this.value, threadId, native);
    this.bindWorkflow(threadId, native, mode);
    this.value = this.projectSnapshot(threadId, native, sameObservedGoal);
    this.revision++;
    return true;
  }

  private bindWorkflow(threadId: string, native: NativeGoal | null, mode?: PromptTaskMode): void {
    if (mode !== undefined) {
      this.binding = native
        ? { threadId, objective: native.objective, createdAt: native.createdAt, mode }
        : undefined;
    }
    const sameGoal =
      native &&
      this.binding?.threadId === threadId &&
      this.binding?.objective === native.objective &&
      !(this.value?.goal?.status === "complete" && native.status !== "complete") &&
      (this.binding.createdAt === undefined || this.binding.createdAt === native.createdAt);
    if (!native) this.binding = undefined;
    else if (!sameGoal)
      this.binding = {
        threadId,
        objective: native.objective,
        createdAt: native.createdAt,
        mode:
          mode ??
          (this.expectedCreation?.objective === native.objective
            ? this.expectedCreation.mode
            : this.startingMode),
      };
  }

  private projectSnapshot(
    threadId: string,
    native: NativeGoal | null,
    sameObservedGoal: boolean,
  ): AgentGoalSnapshot {
    if (!native) return { version: 1, threadId, availability: "ready", goal: null };
    const { threadId: _threadId, ...data } = native;
    const workflowMode = this.binding?.mode ?? "agent";
    return {
      version: 1,
      threadId,
      availability: "ready",
      goal: {
        ...data,
        ...(workflowMode === "multitask" ? { taskMode: "multitask" as const } : {}),
      },
      workflowMode,
      workflowGoalId: sameObservedGoal
        ? (this.value?.workflowGoalId ?? randomUUID())
        : randomUUID(),
      ...(sameObservedGoal && this.value?.workflowNeedsUserTurn !== undefined
        ? { workflowNeedsUserTurn: this.value.workflowNeedsUserTurn }
        : {}),
    };
  }

  clear(threadId: string): void {
    this.observe(threadId, { goal: null }, "agent");
  }

  observationRevision(): number {
    return this.revision;
  }

  observeMutation(
    threadId: string,
    response: unknown,
    mode: PromptTaskMode,
    expectedRevision?: number,
  ): boolean {
    const parsed = ResponseSchema.safeParse(response);
    if (!parsed.success || !parsed.data.goal) return false;
    if (expectedRevision !== undefined && expectedRevision !== this.revision) {
      const latest = this.snapshot(threadId).goal;
      const native = parsed.success ? parsed.data.goal : undefined;
      // Confirm intent on the same native goal without replacing newer status.
      if (
        latest &&
        native &&
        native.threadId === threadId &&
        native.createdAt !== undefined &&
        latest.createdAt === native.createdAt &&
        latest.objective === native.objective
      ) {
        const nextGoal = { ...latest };
        if (mode === "multitask") nextGoal.taskMode = "multitask";
        else delete nextGoal.taskMode;
        this.binding = { threadId, objective: latest.objective, createdAt: latest.createdAt, mode };
        // Intent confirmation does not make retained provider data fresh again.
        this.value = { ...this.snapshot(threadId), goal: nextGoal, workflowMode: mode };
        this.revision++;
      }
      return true;
    }
    return this.observe(threadId, response, mode);
  }

  clearMutation(threadId: string, expectedRevision: number): void {
    if (expectedRevision === this.revision) this.clear(threadId);
  }

  unavailable(threadId: string): void {
    this.value = {
      ...this.snapshot(threadId),
      availability: "unavailable",
      error: "Goal status is unavailable. (AGENT_GOAL_UNAVAILABLE)",
    };
    this.revision++;
  }

  async refresh(options: {
    threadId: string;
    read: () => Promise<unknown>;
    isCurrent: () => boolean;
    mode?: PromptTaskMode;
    expectedObjective?: string;
    expectedCreatedAt?: number;
  }): Promise<void> {
    const revision = this.revision;
    try {
      const response = await options.read();
      if (!options.isCurrent() || revision !== this.revision) return;
      const parsed = ResponseSchema.safeParse(response);
      const confirmedRequestedGoal =
        parsed.success &&
        parsed.data.goal &&
        (options.expectedObjective === undefined ||
          parsed.data.goal.objective === options.expectedObjective) &&
        (options.expectedCreatedAt === undefined ||
          parsed.data.goal.createdAt === options.expectedCreatedAt);
      if (
        !this.observe(options.threadId, response, confirmedRequestedGoal ? options.mode : undefined)
      )
        this.unavailable(options.threadId);
    } catch {
      if (options.isCurrent() && revision === this.revision) this.unavailable(options.threadId);
    }
  }

  instructions(threadId: string | null): string | undefined {
    if (!threadId) return undefined;
    const state = this.snapshot(threadId);
    if (state.availability !== "ready" || state.goal?.status !== "active") return undefined;
    const mode = state.workflowMode ?? state.goal.taskMode ?? "agent";
    if (mode === "multitask") return MULTITASK_GOAL_INSTRUCTIONS;
    // Native Plan owns planning boundaries; never inject a continuation loop.
    if (mode === "plan") return undefined;
    return buildTaskModePrompt({
      mode,
      text: [
        `Current goal stage: ${mode}.`,
        "The goal objective and budget stay unchanged. Follow this stage on continuation turns until the user confirms another mode. A confirmed stage change replaces earlier mode guidance.",
        "Retain existing workers, assignments and results. A stage change does not stop them, discard unfinished work or grant additional permissions. Do not complete the goal merely because this stage or a worker has finished; required goal work must actually be complete.",
      ].join("\n"),
    });
  }

  validateModeChange(input: AgentGoalModeChange): AgentGoalSnapshot {
    const state = this.snapshot(input.threadId);
    const goal = state.goal;
    if (state.availability !== "ready" || !goal) throw new Error("AGENT_GOAL_UNAVAILABLE");
    const mode = state.workflowMode ?? goal.taskMode ?? "agent";
    if (
      goal.status === "complete" ||
      goal.objective !== input.objective ||
      goal.createdAt !== input.createdAt ||
      (input.goalId !== undefined && input.goalId !== state.workflowGoalId) ||
      (goal.createdAt === undefined && input.goalId !== state.workflowGoalId) ||
      (mode !== input.expectedMode && mode !== input.mode)
    )
      throw new Error("AGENT_GOAL_CHANGED");
    return state;
  }

  setMode(input: AgentGoalModeChange): void {
    const state = this.validateModeChange(input);
    const goal = state.goal!;
    const mode = state.workflowMode ?? goal.taskMode ?? "agent";
    if (mode === input.mode) return;
    this.observe(input.threadId, { goal: { ...goal, threadId: input.threadId } }, input.mode);
  }

  requireWorkflowTurn(threadId: string): void {
    const state = this.snapshot(threadId);
    if (!state.goal) return;
    this.value = { ...state, workflowNeedsUserTurn: true };
    this.revision++;
  }

  confirmWorkflowTurn(admitted: AgentGoalSnapshot): void {
    const state = this.snapshot(admitted.threadId);
    if (
      !state.goal ||
      state.goal.objective !== admitted.goal?.objective ||
      state.goal.createdAt !== admitted.goal?.createdAt ||
      state.workflowGoalId !== admitted.workflowGoalId ||
      state.workflowMode !== admitted.workflowMode
    )
      return;
    this.value = { ...state, workflowNeedsUserTurn: false };
    this.revision++;
  }
}

/** The Codex /goal subcommand carried by a prompt. */
export type GoalSubcommand =
  | { kind: "set"; objective: string }
  | { kind: "pause" }
  | { kind: "resume" }
  | { kind: "clear" }
  | { kind: "usage" };

export function parseGoalSubcommand(args: string | undefined): GoalSubcommand {
  const trimmed = (args ?? "").trim();
  if (!trimmed) return { kind: "usage" };
  const lower = trimmed.toLowerCase();
  if (lower === "pause") return { kind: "pause" };
  if (lower === "resume") return { kind: "resume" };
  if (lower === "clear") return { kind: "clear" };
  return { kind: "set", objective: trimmed };
}
