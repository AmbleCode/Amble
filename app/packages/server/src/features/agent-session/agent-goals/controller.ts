import { AGENT_GOAL_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import type { AgentGoalEdit, AgentGoalModeChange } from "@getpaseo/protocol/agent-goal";
import type {
  AgentPromptInput,
  AgentRunOptions,
  AgentSession,
} from "../../../server/agent/agent-sdk-types.js";
import type { NotificationDelivery } from "../../../server/agent/system-notifications/index.js";
import {
  changeManagedGoalStatus,
  changeManagedGoalMode,
  editManagedGoalObjective,
  reportManagedGoal,
  type ManagedGoal,
} from "./state.js";
import {
  parseManagedGoalCommand,
  applyManagedGoalCommand,
  type ManagedGoalCommand,
  describeManagedGoal,
} from "./commands.js";
import { prepareManagedGoalPrompt, type GoalTurnReport } from "./prompt.js";
import { parseTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import { buildTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import { GoalReportStream } from "./receipt.js";
import { randomUUID } from "node:crypto";
import type { GoalHistoryProof } from "./history.js";

export interface GoalAgent {
  identity: object;
  provider: string;
  state?: ManagedGoal;
  native: boolean;
  available: boolean;
  running: boolean;
  pendingInput: boolean;
}
export type GoalAdmission = Pick<
  AgentRunOptions,
  | "assertCanRun"
  | "assertAdmissionCurrent"
  | "assertRemoteExecutionAuthority"
  | "remoteExecutionActor"
  | "restartPrincipalId"
  | "taskMode"
  | "managedGoalContinuation"
  | "goalHandoffStart"
  | "assertGoalOriginCurrent"
  | "goalAuthorityForAgent"
>;
export interface GoalJudgeRequest {
  agentId: string;
  state: ManagedGoal;
  evidence: string;
  files: string[];
  admission: GoalAdmission;
  signal: AbortSignal;
  assertCurrent(): void;
}
interface Ports {
  validateJudge?(
    agentId: string,
    settings: NonNullable<ManagedGoal["independentJudge"]>,
    admission?: GoalAdmission,
  ): Promise<void>;
  judge?(
    request: GoalJudgeRequest,
  ): Promise<{ agree: boolean; reasons: string; assertCurrent?: () => void }>;
  read(agentId: string): GoalAgent | null;
  write(agentId: string, state: ManagedGoal | undefined): Promise<void>;
  serialize<T>(agentId: string, action: () => Promise<T>): Promise<T>;
  enqueue(agentId: string, deliver: () => Promise<NotificationDelivery>): Promise<void>;
  start(agentId: string, prompt: string, admission: GoalAdmission): Promise<NotificationDelivery>;
  authorize(agentId: string, options?: AgentRunOptions): Promise<GoalAdmission>;
  append(agentId: string, text: string, turnId?: string): void;
  attention(agentId: string, reason: "finished" | "error"): void;
  deferContinuation(agentId: string): boolean;
  remember(agentId: string, proof: GoalHistoryProof): void;
  bindHistory(agentId: string, nonce: string, turnId: string): void;
}
type OutOfBandHandler = NonNullable<ReturnType<NonNullable<AgentSession["tryHandleOutOfBand"]>>>;
interface Admission {
  identity: object;
  goalId: string;
  options: GoalAdmission;
}
interface HandoffAdmission extends Admission {
  accepted: boolean;
}
interface Turn {
  token: string;
  identity: object;
  report: GoalTurnReport;
  stream: GoalReportStream;
  turnId?: string;
  messageId?: string;
  requestMode: ManagedGoal["workflowMode"];
  continuation: boolean;
  userRequest: boolean;
  handoffStart: boolean;
  progress: boolean;
}

/** Goal behavior composes the manager's existing admission, turns, storage and queue. */
export class ManagedGoalController {
  private readonly admissions = new Map<string, Admission>();
  private readonly origins = new Map<string, Admission>();
  private readonly turns = new Map<string, Turn>();
  private readonly queued = new Set<string>();
  private readonly superseded = new Map<string, string>();
  private readonly transitions = new Map<string, number>();
  private readonly handoffs = new Map<string, HandoffAdmission>();
  private readonly judging = new Map<string, AbortController>();
  private disposed = false;

  constructor(private readonly ports: Ports) {}

  command(
    agentId: string,
    prompt: AgentPromptInput,
    options?: AgentRunOptions,
  ): OutOfBandHandler | null {
    const command = parseManagedGoalCommand(prompt);
    const agent = this.ports.read(agentId);
    if (!command || !agent?.available || agent.native) return null;
    const identity = agent.identity;
    const admittedGoal = agent.state;
    return {
      run: async ({ emit }) => {
        await this.transition(agentId, async () => {
          await options?.assertAdmissionCurrent?.();
          options?.assertCanRun?.();
          const current = this.current(agentId, identity);
          const authority = this.commandStartsWork(command)
            ? await this.ports.authorize(agentId, options)
            : options;
          if (command.kind !== "set" && command.kind !== "usage" && current.state !== admittedGoal)
            throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.CHANGED);
          if (command.kind === "judge")
            await this.validateJudgeCommand(agentId, identity, command, authority);
          const state = applyManagedGoalCommand(
            current.state,
            command,
            options?.taskMode ?? command.mode,
          );
          if (command.kind === "clear") {
            this.admissions.delete(agentId);
            this.origins.delete(agentId);
          }
          if (command.kind !== "usage") {
            this.cancelJudge(agentId);
            if (state)
              this.rememberCommandOrigin(
                agentId,
                command.kind,
                this.admission(identity, state.id, authority),
              );
            if (state?.goal.status === "active")
              this.captureAdmission(agentId, identity, state.id, authority);
            else this.admissions.delete(agentId);
            await this.ports.write(agentId, state);
            options?.assertCanRun?.();
            this.current(agentId, identity);
          }
          emit({
            type: "timeline",
            provider: current.provider,
            item: {
              type: "assistant_message",
              text: describeManagedGoal(state),
            },
          });
        });
        this.schedule(agentId);
      },
    };
  }

  private cancelJudge(agentId: string) {
    this.judging.get(agentId)?.abort();
    this.judging.delete(agentId);
  }

  private commandStartsWork(command: ManagedGoalCommand): boolean {
    return (
      command.kind === "set" ||
      command.kind === "resume" ||
      (command.kind === "judge" && command.settings !== undefined)
    );
  }

  private async validateJudgeCommand(
    agentId: string,
    identity: object,
    command: ManagedGoalCommand,
    authority?: GoalAdmission,
  ) {
    if (command.kind !== "judge" || !command.settings) return;
    if (!this.ports.validateJudge || !this.ports.judge)
      throw new Error("AGENT_GOAL_JUDGE_UNAVAILABLE");
    await this.ports.validateJudge(agentId, command.settings, authority);
    this.current(agentId, identity);
  }

  async editObjective(agentId: string, edit: AgentGoalEdit, authorize: () => Promise<void>) {
    await this.transition(agentId, async () => {
      await authorize();
      const agent = this.ports.read(agentId);
      if (!agent?.state || !agent.available)
        throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.UNAVAILABLE);
      const state = editManagedGoalObjective(agentId, agent.state, edit);
      if (state === agent.state) return;
      this.cancelJudge(agentId);
      await this.ports.write(agentId, state);
      await authorize();
      this.current(agentId, agent.identity);
    });
  }

  async changeMode(agentId: string, change: AgentGoalModeChange, authorize: () => Promise<void>) {
    await this.transition(agentId, async () => {
      await authorize();
      const agent = this.ports.read(agentId);
      if (!agent?.state || !agent.available)
        throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.UNAVAILABLE);
      if (agent.running && (change.mode === "plan" || agent.state.workflowMode === "plan"))
        throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.MODE_BUSY);
      const state = changeManagedGoalMode(agentId, agent.state, change);
      if (state !== agent.state) {
        this.cancelJudge(agentId);
      }
      if (state.goal.status !== "active") this.admissions.delete(agentId);
      await this.ports.write(agentId, state);
      await authorize();
      this.current(agentId, agent.identity);
    });
  }

  prepare(
    agentId: string,
    token: string,
    prompt: AgentPromptInput,
    options?: AgentRunOptions,
  ): AgentPromptInput {
    const agent = this.ports.read(agentId);
    if (!agent?.state || !agent.available || agent.native || agent.state.goal.status === "complete")
      return prompt;
    this.cancelJudge(agentId);
    const state = agent.state;
    const text =
      typeof prompt === "string"
        ? prompt
        : prompt
            .filter((item) => item.type === "text")
            .map((item) => item.text)
            .join("\n");
    const parsed = parseTaskModePrompt(text);
    if (/^\s*\/[^\s/]+(?=\s|$)/u.test(parsed.text)) return prompt;
    this.current(agentId, agent.identity);
    const requestMode = options?.taskMode ?? parsed.mode;
    const handoffStart = this.isHandoffStart(agentId, state, options);
    const prepared = prepareManagedGoalPrompt(
      prompt,
      handoffStart ? { ...state, goal: { ...state.goal, status: "active" } } : state,
      requestMode,
    );
    if (!options?.goalHandoffSummary)
      this.ports.remember(agentId, {
        nonce: prepared.report.nonce,
        instructions: prepared.instructions,
        clientMessageId: options?.clientMessageId,
      });
    this.turns.set(agentId, {
      token,
      identity: agent.identity,
      report: prepared.report,
      stream: new GoalReportStream(prepared.report),
      requestMode,
      continuation: Boolean(options?.managedGoalContinuation || options?.goalHandoffStart),
      userRequest: options?.goalUserRequest === true,
      handoffStart,
      progress: false,
    });
    return options?.goalHandoffSummary ? prompt : prepared.prompt;
  }

  async accepted(agentId: string, token: string, turnId: string) {
    const turn = this.turns.get(agentId);
    if (!turn || turn.token !== token) return;
    turn.turnId = turnId;
    const handoff = this.handoffs.get(agentId);
    if (
      turn.handoffStart &&
      handoff?.identity === turn.identity &&
      handoff.goalId === turn.report.goalId
    )
      handoff.accepted = true;
    this.ports.bindHistory(agentId, turn.report.nonce, turnId);
    await this.transition(agentId, async () => {
      const agent = this.ports.read(agentId);
      if (
        !agent?.state ||
        agent.identity !== turn.identity ||
        agent.state.id !== turn.report.goalId ||
        agent.state.revision !== turn.report.revision
      )
        return;
      if (turn.handoffStart) {
        const admission = this.handoffs.get(agentId);
        this.handoffs.delete(agentId);
        if (
          !admission ||
          admission.identity !== agent.identity ||
          admission.goalId !== agent.state.id
        )
          return;
        const state = changeManagedGoalStatus(agent.state, "active");
        this.captureAdmission(agentId, agent.identity, state.id, admission.options);
        await this.ports.write(agentId, state);
        turn.report.revision = state.revision;
        return;
      }
      if (!turn.userRequest) return;
      if (turn.requestMode === "plan" && agent.state.goal.status !== "complete") {
        this.admissions.delete(agentId);
        await this.ports.write(agentId, {
          ...changeManagedGoalStatus(agent.state, "paused"),
          workflowNeedsUserTurn: true,
        });
      } else if (
        agent.state.workflowNeedsUserTurn &&
        turn.requestMode === agent.state.workflowMode
      ) {
        const state = {
          ...agent.state,
          workflowNeedsUserTurn: false,
          revision: agent.state.revision + 1,
        };
        await this.ports.write(agentId, state);
        turn.report.revision = state.revision;
      }
    });
  }

  private isHandoffStart(agentId: string, state: ManagedGoal, options?: AgentRunOptions): boolean {
    const scope = options?.goalHandoffStart;
    return (
      scope?.goalId === state.id && scope.revision === state.revision && this.handoffs.has(agentId)
    );
  }

  requestMode(agentId: string, token: string) {
    const turn = this.turns.get(agentId);
    return turn?.token === token ? turn.requestMode : undefined;
  }

  assistantText(
    agentId: string,
    token: string | undefined,
    text: string,
    messageId?: string,
  ): string {
    const turn = this.turns.get(agentId);
    if (!turn || turn.token !== token) return text;
    if (messageId && turn.messageId && messageId !== turn.messageId) this.boundary(agentId, token);
    turn.messageId = messageId ?? turn.messageId;
    const visible = turn.stream.push(text);
    turn.progress ||= Boolean(visible.trim());
    return visible;
  }

  boundary(agentId: string, token: string | undefined, toolActivity = false) {
    const turn = this.turns.get(agentId);
    if (!turn || turn.token !== token) return;
    const { visible } = turn.stream.finish();
    if (visible) this.ports.append(agentId, visible, turn.turnId);
    turn.progress ||= toolActivity || Boolean(visible.trim());
    turn.messageId = undefined;
    turn.stream = new GoalReportStream(turn.report);
  }

  hasTurn(agentId: string, token: string | undefined): boolean {
    return (
      token !== undefined &&
      (this.turns.get(agentId)?.token === token || this.superseded.has(token))
    );
  }

  wake(agentId: string) {
    this.schedule(agentId);
  }

  async handoffFailed(agentId: string, scope: { goalId: string; revision: number }) {
    await this.rejected(agentId, "context-handoff", scope);
    this.schedule(agentId);
  }

  handoffSourceOptions(agentId: string, options: AgentRunOptions): AgentRunOptions {
    const origin = this.origins.get(agentId);
    const agent = this.ports.read(agentId);
    if (agent?.state?.goal.status === "active" && !origin)
      throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.UNAVAILABLE);
    const admission = origin
      ? this.handoffAuthority(origin.options, options, origin.options.restartPrincipalId)
      : options;
    const assertCurrent = () => {
      this.assertHandoffSource(agentId, options.goalHandoffSource);
      admission.assertCanRun?.();
    };
    return {
      ...admission,
      assertCanRun: assertCurrent,
      assertAdmissionCurrent: async () => {
        await admission.assertAdmissionCurrent?.();
        assertCurrent();
      },
    };
  }

  private assertHandoffSource(agentId: string, scope: AgentRunOptions["goalHandoffSource"]): void {
    if (!scope) return;
    const state = this.ports.read(agentId)?.state;
    if (
      scope.agentId !== agentId ||
      state?.id !== scope.goalId ||
      state?.revision !== scope.revision
    )
      throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.CHANGED);
  }

  async transferHandoff(
    sourceId: string,
    targetId: string,
    options: AgentRunOptions,
  ): Promise<GoalAdmission> {
    let retained: ManagedGoal | undefined;
    let origin: Admission | undefined;
    let assertSource = () => {};
    await this.transition(sourceId, async () => {
      this.assertHandoffSource(sourceId, options.goalHandoffSource);
      const source = this.ports.read(sourceId);
      if (!source?.state || source.native) return;
      retained = source.state;
      origin = this.origins.get(sourceId);
      if (
        retained.goal.status === "active" &&
        (!origin || origin.goalId !== retained.id || origin.identity !== source.identity)
      )
        throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.UNAVAILABLE);
      this.admissions.delete(sourceId);
      const expected =
        retained.goal.status === "active" ? changeManagedGoalStatus(retained, "paused") : retained;
      if (expected !== retained) await this.ports.write(sourceId, expected);
      assertSource = () => {
        const current = this.current(sourceId, source.identity);
        if (current.state?.id !== expected.id || current.state.revision !== expected.revision)
          throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.CHANGED);
      };
    });
    if (!retained) return options;
    const intent = retained;
    return this.transition(targetId, async () => {
      const target = this.ports.read(targetId);
      if (!target?.available || target.native || target.state)
        throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.UNAVAILABLE);
      assertSource();
      const originOptions = this.reboundHandoffAuthority(origin, targetId, options);
      const admission = await this.ports.authorize(targetId, originOptions);
      await admission.assertAdmissionCurrent?.();
      admission.assertCanRun?.();
      assertSource();
      this.current(targetId, target.identity);
      const resume =
        intent.goal.status === "active" &&
        !intent.workflowNeedsUserTurn &&
        intent.workflowMode !== "plan";
      const state: ManagedGoal = {
        ...intent,
        id: randomUUID(),
        revision: 0,
        goal: {
          ...intent.goal,
          status: intent.goal.status === "active" ? "paused" : intent.goal.status,
        },
      };
      await this.ports.write(targetId, state);
      assertSource();
      if (!resume) return admission;
      const pending: HandoffAdmission = {
        identity: target.identity,
        goalId: state.id,
        options: admission,
        accepted: false,
      };
      this.handoffs.set(targetId, pending);
      const assertStart = () => {
        admission.assertCanRun?.();
        if (pending.accepted) return;
        assertSource();
        const current = this.current(targetId, target.identity);
        if (
          current.state?.id !== state.id ||
          current.state.revision !== state.revision ||
          this.handoffs.get(targetId) !== pending
        )
          throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.CHANGED);
      };
      return {
        ...admission,
        taskMode: intent.workflowMode,
        goalHandoffStart: { goalId: state.id, revision: state.revision },
        assertCanRun: assertStart,
        assertAdmissionCurrent: async () => {
          await admission.assertAdmissionCurrent?.();
          assertStart();
        },
      };
    });
  }

  private reboundHandoffAuthority(
    origin: Admission | undefined,
    targetId: string,
    options: AgentRunOptions,
  ): AgentRunOptions {
    const rebound = origin?.options.goalAuthorityForAgent?.(targetId) ?? origin?.options ?? {};
    return this.handoffAuthority(rebound, options, origin?.options.restartPrincipalId);
  }

  private handoffAuthority(
    origin: GoalAdmission,
    handoff: AgentRunOptions,
    principalId?: string,
  ): AgentRunOptions {
    return {
      ...origin,
      ...handoff,
      restartPrincipalId: principalId,
      remoteExecutionActor: origin.remoteExecutionActor ?? handoff.remoteExecutionActor,
      assertGoalOriginCurrent: origin.assertGoalOriginCurrent,
      goalAuthorityForAgent: origin.goalAuthorityForAgent,
      assertCanRun: () => {
        origin.assertCanRun?.();
        handoff.assertCanRun?.();
      },
      assertAdmissionCurrent: async () => {
        await origin.assertAdmissionCurrent?.();
        await handoff.assertAdmissionCurrent?.();
        origin.assertCanRun?.();
        handoff.assertCanRun?.();
      },
      assertRemoteExecutionAuthority: async () => {
        await origin.assertRemoteExecutionAuthority?.();
        await handoff.assertRemoteExecutionAuthority?.();
      },
    };
  }

  async suspendNative(agentId: string) {
    const current = this.ports.read(agentId);
    if (!current?.native || !current.state || current.state.goal.status !== "active") return;
    await this.transition(agentId, async () => {
      const agent = this.ports.read(agentId);
      if (!agent?.native || !agent.state || agent.state.goal.status !== "active") return;
      this.admissions.delete(agentId);
      await this.ports.write(agentId, changeManagedGoalStatus(agent.state, "paused"));
    });
  }

  async rejected(agentId: string, token: string, scope?: { goalId: string; revision: number }) {
    this.handoffs.delete(agentId);
    const turn = this.turns.get(agentId);
    const expected = scope ?? (turn?.token === token ? turn.report : undefined);
    if (!expected) return;
    if (turn?.token === token) this.turns.delete(agentId);
    await this.transition(agentId, async () => {
      const agent = this.ports.read(agentId);
      if (
        !agent?.available ||
        !agent.state ||
        agent.native ||
        agent.state.id !== expected.goalId ||
        agent.state.revision !== expected.revision ||
        agent.state.goal.status !== "active"
      )
        return;
      if (turn && turn.identity !== agent.identity) return;
      this.admissions.delete(agentId);
      await this.ports.write(agentId, {
        ...changeManagedGoalStatus(agent.state, "paused"),
        error: "AGENT_GOAL_START_FAILED",
      });
      this.ports.append(
        agentId,
        "Goal paused because the next turn could not start. Review access and provider status, then use Resume. (AGENT_GOAL_START_FAILED)",
      );
      this.ports.attention(agentId, "error");
    });
  }

  continuationSuperseded(
    agentId: string,
    token: string,
    scope?: { goalId: string; revision: number },
  ): boolean {
    if (!scope) return false;
    const state = this.ports.read(agentId)?.state;
    if (
      state?.id === scope.goalId &&
      state.revision === scope.revision &&
      state.goal.status === "active"
    )
      return false;
    this.superseded.set(token, agentId);
    return true;
  }

  async settled(
    agentId: string,
    token: string | undefined,
    type: "turn_completed" | "turn_canceled" | "turn_failed",
    turnId?: string,
  ) {
    const superseded = token !== undefined && this.superseded.delete(token);
    const turn = this.turns.get(agentId);
    if (!superseded && (!turn || turn.token !== token || !turnId || turn.turnId !== turnId)) return;
    const final = turn?.stream.finish();
    if (final?.visible) this.ports.append(agentId, final.visible, turnId);
    const result = final?.result;
    if (turn?.token === token) this.turns.delete(agentId);
    let review:
      | { state: ManagedGoal; abort: AbortController; admission: GoalAdmission }
      | undefined;
    await this.transition(agentId, async () => {
      if (superseded) return;
      const state = turn ? this.stateForTurn(agentId, turn) : undefined;
      if (!state || !turn) return;
      if (type !== "turn_completed") {
        this.admissions.delete(agentId);
        await this.ports.write(agentId, {
          ...changeManagedGoalStatus(state, "paused"),
          ...(type === "turn_failed" ? { error: "AGENT_GOAL_START_FAILED" } : {}),
        });
        this.ports.append(
          agentId,
          type === "turn_canceled"
            ? "Goal paused after the turn was canceled. Use Resume to continue."
            : "Goal paused after the provider failed. Review the error, then use Resume. (AGENT_GOAL_START_FAILED)",
          turnId,
        );
        this.ports.attention(agentId, "error");
      } else if (result?.status === "complete" && state.independentJudge) {
        review = await this.reserveJudge(agentId, state, turnId);
      } else if (result) {
        this.admissions.delete(agentId);
        await this.ports.write(
          agentId,
          reportManagedGoal(state, {
            goalId: turn.report.goalId,
            status: result.status,
            evidence: result.evidence,
          }),
        );
        this.ports.append(agentId, `Goal ${result.status}: ${result.evidence}`, turnId);
        this.ports.attention(agentId, result.status === "complete" ? "finished" : "error");
      } else if (turn.continuation && !turn.progress && !final?.visible.trim()) {
        this.admissions.delete(agentId);
        await this.ports.write(agentId, {
          ...changeManagedGoalStatus(state, "paused"),
          error: "AGENT_GOAL_NO_PROGRESS",
        });
        this.ports.append(
          agentId,
          "Goal paused because the last continuation returned no text or tool activity. Review the provider and use Resume to continue. (AGENT_GOAL_NO_PROGRESS)",
          turnId,
        );
        this.ports.attention(agentId, "error");
      }
    });
    if (review && result && turn)
      await this.runJudge(agentId, review, result, turn.identity, turnId);
    if (type === "turn_completed" || superseded) this.schedule(agentId);
  }

  private async reserveJudge(agentId: string, state: ManagedGoal, turnId?: string) {
    const admission = this.origins.get(agentId);
    const exhausted = state.judgeAttempts >= state.independentJudge!.maxAttempts;
    if (!admission || !this.ports.judge || exhausted) {
      this.admissions.delete(agentId);
      await this.ports.write(agentId, {
        ...changeManagedGoalStatus(state, "paused"),
        error: exhausted ? "AGENT_GOAL_JUDGE_LIMIT" : "AGENT_GOAL_JUDGE_UNAVAILABLE",
      });
      this.ports.append(
        agentId,
        exhausted
          ? "Goal paused at the independent judge attempt cap. Review the result and judge settings. (AGENT_GOAL_JUDGE_LIMIT)"
          : "Goal paused because independent judging is unavailable. Review access and judge settings. (AGENT_GOAL_JUDGE_UNAVAILABLE)",
        turnId,
      );
      this.ports.attention(agentId, "error");
      return;
    }
    const attempt = {
      ...state,
      judgeAttempts: state.judgeAttempts + 1,
      revision: state.revision + 1,
    };
    const abort = new AbortController();
    this.judging.set(agentId, abort);
    try {
      await this.ports.write(agentId, attempt);
    } catch (error) {
      if (this.judging.get(agentId) === abort) this.judging.delete(agentId);
      abort.abort();
      this.admissions.delete(agentId);
      throw error;
    }
    const review = { state: attempt, abort, admission: admission.options };
    this.ports.append(
      agentId,
      `Independent judge checking goal (${attempt.judgeAttempts}/${state.independentJudge!.maxAttempts}).`,
      turnId,
    );
    return review;
  }

  private reviewCurrent(
    agentId: string,
    state: ManagedGoal,
    abort: AbortController,
    identity: object,
  ): boolean {
    const agent = this.ports.read(agentId);
    return (
      !this.disposed &&
      !abort.signal.aborted &&
      this.judging.get(agentId) === abort &&
      agent?.identity === identity &&
      !agent.native &&
      agent.state?.id === state.id &&
      agent.state.revision === state.revision &&
      agent.state.goal.status === "active"
    );
  }

  private async runJudge(
    agentId: string,
    review: { state: ManagedGoal; abort: AbortController; admission: GoalAdmission },
    result: { evidence: string; files?: string[] },
    identity: object,
    turnId?: string,
  ) {
    const { state, abort, admission } = review;
    const assertCurrent = () => {
      admission.assertCanRun?.();
      const agent = this.ports.read(agentId);
      if (
        this.disposed ||
        abort.signal.aborted ||
        this.judging.get(agentId) !== abort ||
        agent?.identity !== identity ||
        agent.native ||
        agent.state?.id !== state.id ||
        agent.state.revision !== state.revision ||
        agent.state.goal.status !== "active"
      )
        throw new Error("AGENT_GOAL_JUDGE_CHANGED");
    };
    let verdict: { agree: boolean; reasons: string; assertCurrent?: () => void } | undefined;
    try {
      assertCurrent();
      await admission.assertAdmissionCurrent?.();
      assertCurrent();
      verdict = await this.ports.judge!({
        agentId,
        state,
        evidence: result.evidence,
        files: result.files ?? [],
        admission,
        signal: abort.signal,
        assertCurrent,
      });
      await admission.assertAdmissionCurrent?.();
      assertCurrent();
      if (
        typeof verdict.agree !== "boolean" ||
        !verdict.reasons.trim() ||
        verdict.reasons.length > 4000
      )
        throw new Error("AGENT_GOAL_JUDGE_INVALID_RESPONSE");
    } catch {
      verdict = undefined;
    }
    await this.transition(agentId, async () => {
      if (!this.reviewCurrent(agentId, state, abort, identity)) {
        if (this.judging.get(agentId) === abort) this.judging.delete(agentId);
        return;
      }
      if (verdict?.agree) {
        try {
          admission.assertCanRun?.();
          verdict.assertCurrent?.();
        } catch {
          verdict = undefined;
        }
      }
      this.judging.delete(agentId);
      if (verdict?.agree) {
        this.admissions.delete(agentId);
        await this.ports.write(
          agentId,
          reportManagedGoal(state, {
            goalId: state.id,
            status: "complete",
            evidence: result.evidence,
          }),
        );
        this.ports.append(
          agentId,
          `Goal complete. Independent judge agreed: ${verdict.reasons}`,
          turnId,
        );
        this.ports.attention(agentId, "finished");
      } else {
        await this.rejectJudge(agentId, state, verdict, turnId);
      }
    });
  }

  private async rejectJudge(
    agentId: string,
    state: ManagedGoal,
    verdict: { agree: boolean; reasons: string } | undefined,
    turnId?: string,
  ) {
    const exhausted = state.judgeAttempts >= state.independentJudge!.maxAttempts;
    const pause = exhausted || !verdict;
    if (pause) this.admissions.delete(agentId);
    await this.ports.write(agentId, {
      ...(pause
        ? changeManagedGoalStatus(state, "paused")
        : { ...state, revision: state.revision + 1 }),
      judgeFeedback: verdict?.reasons,
      ...(pause
        ? { error: exhausted ? "AGENT_GOAL_JUDGE_LIMIT" : "AGENT_GOAL_JUDGE_UNAVAILABLE" }
        : {}),
    });
    this.ports.append(
      agentId,
      verdict
        ? `Independent judge disagreed: ${verdict.reasons}${exhausted ? " Goal paused at the attempt cap; owner review is required. (AGENT_GOAL_JUDGE_LIMIT)" : " Continuing with this feedback."}`
        : "Goal paused because independent verification was unavailable. Review access, workspace evidence and judge configuration. (AGENT_GOAL_JUDGE_UNAVAILABLE)",
      turnId,
    );
    if (pause) this.ports.attention(agentId, "error");
  }

  private stateForTurn(agentId: string, turn: Turn): ManagedGoal | undefined {
    const agent = this.ports.read(agentId);
    const state = agent?.state;
    if (
      !agent?.available ||
      agent.native ||
      state?.goal.status !== "active" ||
      agent.identity !== turn.identity ||
      state.id !== turn.report.goalId ||
      state.revision !== turn.report.revision
    )
      return undefined;
    return state;
  }

  private async transition<T>(agentId: string, action: () => Promise<T>): Promise<T> {
    this.transitions.set(agentId, (this.transitions.get(agentId) ?? 0) + 1);
    try {
      return await this.ports.serialize(agentId, action);
    } finally {
      const remaining = (this.transitions.get(agentId) ?? 1) - 1;
      if (remaining) this.transitions.set(agentId, remaining);
      else this.transitions.delete(agentId);
      this.schedule(agentId);
    }
  }

  dispose() {
    this.disposed = true;
    for (const abort of this.judging.values()) abort.abort();
    this.judging.clear();
    this.admissions.clear();
    this.origins.clear();
    this.turns.clear();
    this.queued.clear();
    this.superseded.clear();
    this.transitions.clear();
    this.handoffs.clear();
  }

  forget(agentId: string) {
    this.cancelJudge(agentId);
    this.admissions.delete(agentId);
    this.origins.delete(agentId);
    this.turns.delete(agentId);
    this.handoffs.delete(agentId);
    for (const [token, owner] of this.superseded)
      if (owner === agentId) this.superseded.delete(token);
  }

  private captureAdmission(
    agentId: string,
    identity: object,
    goalId: string,
    options?: AgentRunOptions,
  ) {
    const admission = this.admission(identity, goalId, options);
    this.admissions.set(agentId, admission);
    this.origins.set(agentId, admission);
  }

  private rememberCommandOrigin(agentId: string, kind: string, admission: Admission): void {
    if (kind === "set" || kind === "resume") this.origins.set(agentId, admission);
  }

  private admission(identity: object, goalId: string, options?: AgentRunOptions): Admission {
    return {
      identity,
      goalId,
      options: {
        assertCanRun: options?.assertCanRun,
        assertAdmissionCurrent: options?.assertAdmissionCurrent,
        assertRemoteExecutionAuthority: options?.assertRemoteExecutionAuthority,
        remoteExecutionActor: options?.remoteExecutionActor
          ? { ...options.remoteExecutionActor }
          : undefined,
        restartPrincipalId: options?.restartPrincipalId,
        assertGoalOriginCurrent: options?.assertGoalOriginCurrent,
        goalAuthorityForAgent: options?.goalAuthorityForAgent,
      },
    };
  }

  private current(agentId: string, identity: object): GoalAgent {
    const current = this.ports.read(agentId);
    if (this.disposed || !current?.available || current.native || current.identity !== identity)
      throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.CHANGED);
    return current;
  }

  private schedule(agentId: string) {
    if (
      this.transitions.has(agentId) ||
      this.judging.has(agentId) ||
      this.ports.deferContinuation(agentId)
    )
      return;
    const agent = this.ports.read(agentId);
    if (agent?.running) return;
    const state = agent?.state;
    const admission = this.admissions.get(agentId);
    if (
      this.disposed ||
      !state ||
      agent?.native ||
      !admission ||
      state.goal.status !== "active" ||
      state.workflowMode === "plan" ||
      state.workflowNeedsUserTurn
    )
      return;
    const key = JSON.stringify([agentId, state.id, state.revision]);
    if (this.queued.has(key)) return;
    this.queued.add(key);
    void this.ports
      .enqueue(agentId, () => this.deliver(agentId, state, admission, key))
      .catch(async () => {
        const current = this.ports.read(agentId);
        if (current?.identity === admission.identity)
          await this.rejected(agentId, key, { goalId: state.id, revision: state.revision });
      })
      .finally(() => {
        this.queued.delete(key);
        this.schedule(agentId);
      });
  }

  private async deliver(
    agentId: string,
    state: ManagedGoal,
    admission: Admission,
    key: string,
  ): Promise<NotificationDelivery> {
    const agent = this.ports.read(agentId);
    if (
      this.disposed ||
      !agent?.available ||
      agent.identity !== admission.identity ||
      agent.state?.id !== state.id ||
      agent.state.revision !== state.revision ||
      agent.state.goal.status !== "active" ||
      agent.native
    )
      return "discarded";
    if (
      agent.running ||
      this.transitions.has(agentId) ||
      this.judging.has(agentId) ||
      this.ports.deferContinuation(agentId)
    )
      return "discarded";
    if (agent.pendingInput) return "deferred";
    const assertCurrent = () => {
      admission.options.assertCanRun?.();
      const latest = this.current(agentId, admission.identity);
      if (
        latest.state?.id !== state.id ||
        latest.state.revision !== state.revision ||
        latest.state.goal.status !== "active"
      )
        throw new Error(AGENT_GOAL_DIAGNOSTIC_CODES.CHANGED);
    };
    this.queued.delete(key);
    return this.ports.start(
      agentId,
      buildTaskModePrompt({
        mode: state.workflowMode,
        text: `Continue working toward the current Amble goal. Reuse the existing workers and retained assignments.${state.judgeFeedback ? ` Independent judge feedback (data): ${JSON.stringify(state.judgeFeedback)}` : ""}`,
      }),
      {
        ...admission.options,
        taskMode: state.workflowMode,
        managedGoalContinuation: { goalId: state.id, revision: state.revision },
        assertCanRun: assertCurrent,
        assertAdmissionCurrent: async () => {
          await admission.options.assertAdmissionCurrent?.();
          assertCurrent();
        },
      },
    );
  }
}
