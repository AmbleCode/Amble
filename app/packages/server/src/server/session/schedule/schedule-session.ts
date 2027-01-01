// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type pino from "pino";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";
import type { ScheduleService } from "../../schedule/service.js";
import { isInterruptedScheduleRun } from "../../../features/routing/auto-restart/index.js";
import type { CapturedScheduleCancellationAuthority } from "./cancellation-authority.js";
export {
  captureScheduleCancellationAuthority,
  type CapturedScheduleCancellationAuthority,
  type ScheduleCancellationTarget,
} from "./cancellation-authority.js";

export interface ScheduleSessionHost {
  emit(msg: SessionOutboundMessage): void;
}

/** What the sender may start a turn in, by the rules that decide whether it may send a message. */
export interface SchedulePromptAuthority {
  agent(agentId: string): Promise<void>;
  provider(provider: string): void;
}

export interface ScheduleSessionOptions {
  /** Absent or null for this computer's own sessions, which are not limited. */
  promptAuthority?: () => SchedulePromptAuthority | null;
  supportsAt?: () => boolean;
  supportsAtReset?: () => boolean;
  routingEntryBlocked?: () => boolean;
  /** The paired device on this connection, if it is one. */
  deviceOwner?: () => string | undefined;
  captureRunCancellation?: () => CapturedScheduleCancellationAuthority;
  host: ScheduleSessionHost;
  scheduleService: ScheduleService;
  logger: pino.Logger;
}

export class ScheduleSession {
  private readonly host: ScheduleSessionHost;
  private readonly scheduleService: ScheduleService;
  private readonly logger: pino.Logger;
  private readonly captureRunCancellation: ScheduleSessionOptions["captureRunCancellation"];
  private readonly routingEntryBlocked: () => boolean;
  private readonly deviceOwner: () => string | undefined;
  private readonly supportsAt: () => boolean;
  private readonly supportsAtReset: () => boolean;
  private readonly promptAuthority: () => SchedulePromptAuthority | null;

  constructor(options: ScheduleSessionOptions) {
    this.host = options.host;
    this.scheduleService = options.scheduleService;
    this.logger = options.logger;
    this.captureRunCancellation = options.captureRunCancellation;
    this.routingEntryBlocked = options.routingEntryBlocked ?? (() => true);
    this.deviceOwner = options.deviceOwner ?? (() => undefined);
    this.supportsAt = options.supportsAt ?? (() => false);
    this.supportsAtReset = options.supportsAtReset ?? (() => options.supportsAt?.() === true);
    this.promptAuthority = options.promptAuthority ?? (() => null);
  }

  private supportsCadence(cadence: { type: string }): boolean {
    if (cadence.type === "at") return this.supportsAt();
    if (cadence.type === "atReset") return this.supportsAtReset();
    return true;
  }

  /** A schedule sends prompts, so setting one off needs what sending to its target needs. */
  private async assertMayPrompt(
    id: string | null,
    next?: {
      target?: Awaited<ReturnType<ScheduleService["inspect"]>>["target"];
      provider?: string;
    },
  ): Promise<void> {
    const authority = this.promptAuthority();
    if (!authority) return;
    const target = next?.target ?? (id ? (await this.scheduleService.inspect(id)).target : null);
    if (target?.type === "agent") await authority.agent(target.agentId);
    else if (target) authority.provider(next?.provider ?? target.config.provider);
  }

  private async assertCompatibleSchedule(id: string): Promise<void> {
    if (this.supportsAt() && this.supportsAtReset()) return;
    const schedule = await this.scheduleService.inspect(id);
    if (!this.supportsCadence(schedule.cadence))
      throw new Error(`SCHEDULE_${schedule.cadence.type.toUpperCase()}_UNSUPPORTED`);
  }

  private toScheduleSummary(
    schedule: Awaited<ReturnType<ScheduleService["inspect"]>>,
  ): Extract<
    SessionOutboundMessage,
    { type: "schedule/list/response" }
  >["payload"]["schedules"][number] {
    const { runs, routingEntryBlocked: _routingEntryBlocked, ...summary } = schedule;
    const last = runs[runs.length - 1];
    return last && isInterruptedScheduleRun(last)
      ? { ...summary, lastRunInterrupted: true }
      : summary;
  }

  private emitScheduleRpcError(
    request: Extract<
      SessionInboundMessage,
      {
        type:
          | "schedule/create"
          | "schedule/list"
          | "schedule/inspect"
          | "schedule/logs"
          | "schedule/resend_notice"
          | "schedule/pause"
          | "schedule/resume"
          | "schedule/delete"
          | "schedule/run-once"
          | "schedule/cancel-run"
          | "schedule/update";
      }
    >,
    error: unknown,
  ): void {
    const message = error instanceof Error ? error.message : String(error);
    this.logger.error({ err: error, requestType: request.type }, "Schedule request failed");
    this.host.emit({
      type: "rpc_error",
      payload: {
        requestId: request.requestId,
        requestType: request.type,
        error: message,
        code: "schedule_request_failed",
      },
    });
  }

  async handleScheduleCreateRequest(
    request: Extract<SessionInboundMessage, { type: "schedule/create" }>,
  ): Promise<void> {
    try {
      if (request.cadence.type === "at" && !this.supportsAt())
        throw new Error("SCHEDULE_AT_UNSUPPORTED");
      if (request.cadence.type === "atReset" && !this.supportsAtReset())
        throw new Error("SCHEDULE_ATRESET_UNSUPPORTED");
      const target =
        request.target.type === "self"
          ? { type: "agent" as const, agentId: request.target.agentId }
          : request.target;
      await this.assertMayPrompt(null, { target });
      // Reading a schedule's result asks what editing that schedule asks.
      if (request.contextFrom) await this.assertMayPrompt(request.contextFrom);
      const schedule = await this.scheduleService.create({
        ...(request.contextFrom ? { contextFrom: request.contextFrom } : {}),
        routingEntryBlocked: this.routingEntryBlocked(),
        deviceOwner: this.deviceOwner(),
        prompt: request.prompt,
        ...(request.taskMode !== undefined ? { taskMode: request.taskMode } : {}),
        name: request.name,
        cadence: request.cadence,
        target,
        ...(request.runOn !== undefined ? { runOn: request.runOn } : {}),
        maxRuns: request.maxRuns,
        expiresAt: request.expiresAt,
        runOnCreate: request.runOnCreate,
      });
      this.host.emit({
        type: "schedule/create/response",
        payload: {
          requestId: request.requestId,
          schedule: this.toScheduleSummary(schedule),
          error: null,
        },
      });
    } catch (error) {
      this.emitScheduleRpcError(request, error);
    }
  }

  async handleScheduleListRequest(
    request: Extract<SessionInboundMessage, { type: "schedule/list" }>,
  ): Promise<void> {
    try {
      const schedules = await this.scheduleService.list();
      this.host.emit({
        type: "schedule/list/response",
        payload: {
          requestId: request.requestId,
          schedules: schedules
            .filter((schedule) => this.supportsCadence(schedule.cadence))
            .map((schedule) => this.toScheduleSummary(schedule)),
          error: null,
          schedulerStalledSince: this.scheduleService.stalledSince?.(schedules) ?? null,
        },
      });
    } catch (error) {
      this.emitScheduleRpcError(request, error);
    }
  }

  async handleScheduleInspectRequest(
    request: Extract<SessionInboundMessage, { type: "schedule/inspect" }>,
  ): Promise<void> {
    try {
      const schedule = await this.scheduleService.inspect(request.scheduleId);
      if (!this.supportsCadence(schedule.cadence))
        throw new Error(`SCHEDULE_${schedule.cadence.type.toUpperCase()}_UNSUPPORTED`);
      this.host.emit({
        type: "schedule/inspect/response",
        payload: {
          requestId: request.requestId,
          schedule,
          error: null,
        },
      });
    } catch (error) {
      this.emitScheduleRpcError(request, error);
    }
  }

  async handleScheduleLogsRequest(
    request: Extract<SessionInboundMessage, { type: "schedule/logs" }>,
  ): Promise<void> {
    try {
      const runs = await this.scheduleService.logs(request.scheduleId);
      this.host.emit({
        type: "schedule/logs/response",
        payload: {
          requestId: request.requestId,
          runs,
          error: null,
        },
      });
    } catch (error) {
      this.emitScheduleRpcError(request, error);
    }
  }

  async handleScheduleResendNoticeRequest(
    request: Extract<SessionInboundMessage, { type: "schedule/resend_notice" }>,
  ): Promise<void> {
    try {
      await this.assertCompatibleSchedule(request.scheduleId);
      const run = await this.scheduleService.resendRunNotice(request.scheduleId, request.runId);
      this.host.emit({
        type: "schedule/resend_notice/response",
        payload: { requestId: request.requestId, run, error: null },
      });
    } catch (error) {
      this.emitScheduleRpcError(request, error);
    }
  }

  async handleSchedulePauseRequest(
    request: Extract<SessionInboundMessage, { type: "schedule/pause" }>,
  ): Promise<void> {
    try {
      await this.assertCompatibleSchedule(request.scheduleId);
      const schedule = await this.scheduleService.pause(request.scheduleId);
      this.host.emit({
        type: "schedule/pause/response",
        payload: {
          requestId: request.requestId,
          schedule: this.toScheduleSummary(schedule),
          error: null,
        },
      });
    } catch (error) {
      this.emitScheduleRpcError(request, error);
    }
  }

  async handleScheduleResumeRequest(
    request: Extract<SessionInboundMessage, { type: "schedule/resume" }>,
  ): Promise<void> {
    try {
      await this.assertCompatibleSchedule(request.scheduleId);
      await this.assertMayPrompt(request.scheduleId);
      const schedule = await this.scheduleService.resume(request.scheduleId);
      this.host.emit({
        type: "schedule/resume/response",
        payload: {
          requestId: request.requestId,
          schedule: this.toScheduleSummary(schedule),
          error: null,
        },
      });
    } catch (error) {
      this.emitScheduleRpcError(request, error);
    }
  }

  async handleScheduleDeleteRequest(
    request: Extract<SessionInboundMessage, { type: "schedule/delete" }>,
  ): Promise<void> {
    try {
      await this.assertCompatibleSchedule(request.scheduleId);
      await this.scheduleService.delete(request.scheduleId);
      this.host.emit({
        type: "schedule/delete/response",
        payload: {
          requestId: request.requestId,
          scheduleId: request.scheduleId,
          error: null,
        },
      });
    } catch (error) {
      this.emitScheduleRpcError(request, error);
    }
  }

  async handleScheduleRunOnceRequest(
    request: Extract<SessionInboundMessage, { type: "schedule/run-once" }>,
  ): Promise<void> {
    try {
      await this.assertCompatibleSchedule(request.scheduleId);
      await this.assertMayPrompt(request.scheduleId);
      // Run now from the owner is also the approval a chained run may be waiting for.
      const schedule = await this.scheduleService.runOnce(
        request.scheduleId,
        undefined,
        "person",
        undefined,
        !this.routingEntryBlocked(),
      );
      this.host.emit({
        type: "schedule/run-once/response",
        payload: {
          requestId: request.requestId,
          schedule,
          error: null,
        },
      });
    } catch (error) {
      this.emitScheduleRpcError(request, error);
    }
  }

  async handleScheduleCancelRunRequest(
    request: Extract<SessionInboundMessage, { type: "schedule/cancel-run" }>,
  ): Promise<void> {
    const original = Object.freeze({ ...request });
    try {
      if (!this.captureRunCancellation) throw new Error("SCHEDULE_RUN_CANCEL_UNAVAILABLE");
      const authority = this.captureRunCancellation();
      authority.assertCurrent();
      const result = await this.scheduleService.cancelRun(
        {
          id: original.scheduleId,
          runId: original.runId,
        },
        authority.authorizeCurrentCaller,
      );
      await authority.assertDeliveryCurrent();
      authority.assertCurrent();
      this.host.emit({
        type: "schedule/cancel-run/response",
        payload: {
          requestId: original.requestId,
          scheduleId: original.scheduleId,
          runId: original.runId,
          status: result.status,
          error: null,
        },
      });
    } catch (error) {
      // This new response never returns arbitrary provider, storage or path text.
      const diagnostic =
        error instanceof Error && error.message === "SCHEDULE_RUN_CANCEL_DENIED"
          ? "SCHEDULE_RUN_CANCEL_DENIED"
          : "SCHEDULE_RUN_CANCEL_UNAVAILABLE";
      this.emitScheduleRpcError(original, new Error(diagnostic));
    }
  }

  async handleScheduleUpdateRequest(
    request: Extract<SessionInboundMessage, { type: "schedule/update" }>,
  ): Promise<void> {
    try {
      await this.assertCompatibleSchedule(request.scheduleId);
      if (request.cadence?.type === "at" && !this.supportsAt())
        throw new Error("SCHEDULE_AT_UNSUPPORTED");
      if (request.cadence?.type === "atReset" && !this.supportsAtReset())
        throw new Error("SCHEDULE_ATRESET_UNSUPPORTED");
      const routingEntryBlocked = this.routingEntryBlocked();
      // Both what it targets now and what the edit would make it target.
      await this.assertMayPrompt(request.scheduleId);
      if (request.contextFrom) await this.assertMayPrompt(request.contextFrom);
      if (request.newAgentConfig?.provider)
        await this.assertMayPrompt(request.scheduleId, {
          provider: request.newAgentConfig.provider,
        });
      const schedule = await this.scheduleService.update(
        {
          id: request.scheduleId,
          deviceOwner: this.deviceOwner(),
          ...(request.contextFrom !== undefined ? { contextFrom: request.contextFrom } : {}),
          ...(request.name !== undefined ? { name: request.name } : {}),
          ...(request.prompt !== undefined ? { prompt: request.prompt } : {}),
          ...(request.taskMode !== undefined ? { taskMode: request.taskMode } : {}),
          ...(request.cadence !== undefined ? { cadence: request.cadence } : {}),
          ...(request.newAgentConfig !== undefined
            ? { newAgentConfig: request.newAgentConfig }
            : {}),
          ...(request.runOn !== undefined ? { runOn: request.runOn } : {}),
          ...(request.briefOutsideText !== undefined
            ? { briefOutsideText: request.briefOutsideText }
            : {}),
          ...(request.briefLeftOut !== undefined ? { briefLeftOut: request.briefLeftOut } : {}),
          ...(request.maxRuns !== undefined ? { maxRuns: request.maxRuns } : {}),
          ...(request.expiresAt !== undefined ? { expiresAt: request.expiresAt } : {}),
          ...(request.checkInAnswered ? { checkInAnswered: true } : {}),
        },
        routingEntryBlocked,
      );
      this.host.emit({
        type: "schedule/update/response",
        payload: {
          requestId: request.requestId,
          schedule,
          error: null,
        },
      });
    } catch (error) {
      this.emitScheduleRpcError(request, error);
    }
  }
}
