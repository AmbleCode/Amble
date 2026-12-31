import {
  NativePreviewControlRequestSchema,
  NativePreviewControlResponseSchema,
  type NativePreviewControlRequest,
  type NativePreviewControlResponse,
} from "@getpaseo/protocol/native-preview-control";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import type {
  SessionDelivery,
  OwnedSubscription,
} from "../../../server/session/owned-subscriptions/index.js";
import { createSimulatorControl, type NativeSimulatorControl } from "./simulators.js";

type Result = NativePreviewControlResponse["payload"]["result"];
type SimulatorAction = Extract<
  NativePreviewControlRequest["action"],
  { kind: "simulators" | "simulator-power" | "simulator-setting" }
>;

/**
 * The narrow log surface this feature needs. The daemon logger satisfies it; a test can pass a
 * recorder. Native preview failures keep their diagnostic code and now also leave the underlying
 * cause in the daemon log, so "NATIVE_PREVIEW_FAILED" never stands alone.
 */
export interface NativePreviewDiagnosticLogger {
  warn(fields: Record<string, unknown>, message: string): void;
}

function failureCause(error: unknown): { reason: string; name?: string } {
  if (error instanceof Error)
    return { reason: error.message.slice(0, 512), ...(error.name ? { name: error.name } : {}) };
  if (typeof error === "string") return { reason: error.slice(0, 512) };
  return { reason: "unknown" };
}

function requestedDiagnostics(request: NativePreviewControlRequest, result: Result): Result {
  if (!result.ok || !result.state) return result;
  const { buildDiagnostics, runtimeConsole, buildTimeline, ...legacy } = result.state;
  const state = {
    ...legacy,
    ...(request.includeBuildDiagnostics && buildDiagnostics ? { buildDiagnostics } : {}),
    ...(request.includeRuntimeConsole && runtimeConsole ? { runtimeConsole } : {}),
    ...(request.includeBuildTimeline && buildTimeline ? { buildTimeline } : {}),
  };
  return { ...result, state };
}
const EXISTING_CONTROL_ACTIONS = new Set<NativePreviewControlRequest["action"]["kind"]>([
  "status",
  "stop",
  "close",
  "keep-running",
  "reload",
  "setup-status",
  "setup-cancel",
  "project-status",
  "project-cancel",
]);

function ownsCurrent(
  current:
    | {
        workspaceId: string;
        owner: OwnedSubscription;
        runtime?: NativePreviewWorkspaceControl;
      }
    | undefined,
  workspaceId: string,
  delivery: SessionDelivery,
): boolean {
  return Boolean(
    current &&
    current.workspaceId === workspaceId &&
    !current.owner.signal.aborted &&
    !current.runtime?.signal?.aborted &&
    current.owner.source === delivery.currentSource,
  );
}

function runtimeEnded(current: { runtime?: NativePreviewWorkspaceControl } | undefined): boolean {
  return current?.runtime?.signal?.aborted === true;
}

function controlKey(request: NativePreviewControlRequest): string {
  return request.previewId ? `${request.workspaceId}:${request.previewId}` : "legacy";
}
export interface NativePreviewWorkspaceControl {
  /** Host mutation/disposal can end the resource before its transport owner. */
  readonly signal?: AbortSignal;
  peekState?(): import("@getpaseo/protocol/native-preview-control").NativePreviewState | undefined;
  request(action: NativePreviewControlRequest["action"]): Promise<Result>;
  busy?(): boolean;
  activity(): boolean;
  reconcileIdle?(): boolean;
  idleDeadline(): number | undefined;
  dispose(): Promise<void>;
}
export interface NativePreviewControlFactory {
  readonly supportsRuntimeConsole?: boolean;
  readonly supportsBuildTimeline?: boolean;
  readonly supportsFlutter?: boolean;
  readonly supportsBuildDiagnostics?: boolean;
  readonly supportsLiveUpdates?: boolean;
  readonly supportsWatchos?: boolean;
  readonly supportsWearos?: boolean;
  open(input: {
    workspaceId: string;
    previewId?: string;
    signal: AbortSignal;
    authorized(): Promise<boolean>;
    authorizedSetup?(): boolean;
    inactivityRoute?(): "local" | "relay" | "unknown";
  }): Promise<NativePreviewWorkspaceControl>;
}
export interface NativePreviewControlSessionOptions {
  delivery: SessionDelivery;
  factory?: NativePreviewControlFactory;
  authorized(workspaceId: string): Promise<boolean>;
  simulators?: NativeSimulatorControl;
  authorizedSetup?(): boolean;
  inactivityRoute?(source: object): "local" | "relay" | "unknown";
  emit(message: SessionOutboundMessage): void;
  logger?: NativePreviewDiagnosticLogger;
}

/** A developer preview belongs to the existing session's originating transport owner. */
export class NativePreviewControlSession {
  private readonly controls = new Map<
    string,
    {
      workspaceId: string;
      owner: OwnedSubscription;
      runtime?: NativePreviewWorkspaceControl;
      opening?: Promise<NativePreviewWorkspaceControl>;
    }
  >();
  private running = 0;
  private simulatorControl?: NativeSimulatorControl;
  private revision = 0;
  constructor(private readonly options: NativePreviewControlSessionOptions) {}

  private async authorized(workspaceId: string): Promise<boolean> {
    try {
      return await this.options.authorized(workspaceId);
    } catch {
      return false;
    }
  }

  revoke(): void {
    this.revision++;
    void this.options.delivery.releaseFamily("native-preview").catch(() => {});
  }

  dispatch(message: SessionInboundMessage): Promise<void> | undefined {
    if (message.type !== "native.preview.control.request") return undefined;
    return this.handle(message);
  }

  private async handle(input: NativePreviewControlRequest): Promise<void> {
    const request = NativePreviewControlRequestSchema.parse(input);
    let result: Result;
    // Close cannot allocate a resource. Keep scoped disposal reachable while work is busy.
    if (this.running >= 8 && request.action.kind !== "close")
      result = { ok: false, code: "NATIVE_PREVIEW_BUSY" };
    else {
      this.running++;
      try {
        result = await this.execute(request);
      } catch (error) {
        const code = error instanceof Error ? error.message : undefined;
        const known =
          code === "NATIVE_PREVIEW_BUSY" ||
          code === "NATIVE_TARGET_DENIED" ||
          code === "NATIVE_PREVIEW_UNAVAILABLE";
        // Keep the wire code contract, but never discard the cause: the daemon log names what
        // preceded NATIVE_PREVIEW_FAILED (for example a metadata read limit or a missing scheme).
        this.options.logger?.warn(
          {
            code: known ? code : "NATIVE_PREVIEW_FAILED",
            ...(known ? {} : failureCause(error)),
            action: request.action.kind,
          },
          "Native preview control request failed",
        );
        result = {
          ok: false,
          code: known ? code : "NATIVE_PREVIEW_FAILED",
        };
      } finally {
        this.running--;
      }
    }
    if (
      !(await this.authorized(request.workspaceId)) ||
      (request.action.kind.startsWith("setup-") && !this.options.authorizedSetup?.())
    ) {
      this.revoke();
      result = { ok: false, code: "NATIVE_TARGET_DENIED" };
    }
    result = requestedDiagnostics(request, result);
    const parsed = NativePreviewControlResponseSchema.safeParse({
      type: "native.preview.control.response",
      payload: {
        requestId: request.requestId,
        workspaceId: request.workspaceId,
        ...(request.previewId ? { previewId: request.previewId } : {}),
        result,
      },
    });
    if (
      !parsed.success ||
      (parsed.data.payload.result.ok &&
        parsed.data.payload.result.state &&
        parsed.data.payload.result.state.workspaceId !== request.workspaceId)
    ) {
      this.options.logger?.warn(
        {
          code: "NATIVE_PREVIEW_RESPONSE_INVALID",
          action: request.action.kind,
          ...(parsed.success ? { mismatch: "workspace" } : { reason: "schema" }),
        },
        "Native preview control response was not sent",
      );
      this.options.emit({
        type: "native.preview.control.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          ...(request.previewId ? { previewId: request.previewId } : {}),
          result: { ok: false, code: "NATIVE_PREVIEW_FAILED" },
        },
      });
      return;
    }
    this.options.emit(parsed.data);
  }

  /** Refuses what this caller may not do, and answers computer-wide simulator requests itself. */
  private async admit(request: NativePreviewControlRequest): Promise<Result | undefined> {
    if (!this.setupAllowed(request) || !(await this.authorized(request.workspaceId)))
      return { ok: false, code: "NATIVE_TARGET_DENIED" };
    return request.action.kind.startsWith("simulator")
      ? this.simulatorRequest(request.action as SimulatorAction)
      : undefined;
  }

  /**
   * A reloaded page asks for its tab while the page before it is still being torn down, which can
   * take as long as stopping a Simulator. Waits for that; a live owner is left as it is.
   */
  private async afterTeardown(key: string) {
    const held = this.controls.get(key);
    if (held?.owner.signal.aborted) await held.owner.release();
    return this.controls.get(key);
  }

  private async execute(request: NativePreviewControlRequest): Promise<Result> {
    const { factory, delivery } = this.options;
    const early = await this.admit(request);
    if (early) return early;
    const authorized = (workspaceId: string) => this.authorized(workspaceId);
    if (!factory) return { ok: false, code: "NATIVE_PREVIEW_UNAVAILABLE" };
    const key = controlKey(request);
    let current = await this.afterTeardown(key);
    if (request.previewId && current && current.owner.source !== delivery.currentSource)
      return { ok: false, code: "NATIVE_TARGET_DENIED" };
    const releaseStale = async () => {
      if (!current || ownsCurrent(current, request.workspaceId, delivery)) return true;
      const revision = ++this.revision;
      await current.owner.release();
      if (
        revision !== this.revision ||
        (this.controls.has(key) && this.controls.get(key) !== current)
      )
        return false;
      current = undefined;
      return true;
    };
    const openCurrent = async () => {
      const existing = this.controls.get(key);
      if (existing) {
        if (!ownsCurrent(existing, request.workspaceId, delivery))
          throw new Error("NATIVE_PREVIEW_BUSY");
        current = existing;
        return;
      }
      if (this.controls.size >= 8) throw new Error("NATIVE_PREVIEW_BUSY");
      const owner = delivery.begin(
        "native-preview",
        undefined,
        async () => {
          const resource = entry.runtime ?? (await entry.opening?.catch(() => undefined));
          await resource?.dispose();
          if (this.controls.get(key) === entry) this.controls.delete(key);
        },
        `native-preview:${key}`,
      );
      const entry: NonNullable<ReturnType<NativePreviewControlSession["controls"]["get"]>> = {
        workspaceId: request.workspaceId,
        owner,
      };
      this.controls.set(key, entry);
      current = entry;
      entry.opening = Promise.resolve().then(() =>
        factory.open({
          workspaceId: request.workspaceId,
          ...(request.previewId ? { previewId: request.previewId } : {}),
          signal: owner.signal,
          inactivityRoute: () =>
            owner.source ? (this.options.inactivityRoute?.(owner.source) ?? "unknown") : "unknown",
          authorized: () => authorized(request.workspaceId),
          authorizedSetup: () => this.options.authorizedSetup?.() === true,
        }),
      );
      try {
        entry.runtime = await entry.opening;
      } catch (error) {
        await owner.release();
        throw error;
      }
    };
    const validRuntime = async () => {
      const runtime = current?.runtime ?? (await current?.opening);
      if (
        !runtime ||
        !current ||
        current.owner.signal.aborted ||
        this.controls.get(key) !== current ||
        runtime.signal?.aborted ||
        !(await authorized(request.workspaceId))
      ) {
        await current?.owner.release();
        return undefined;
      }
      return runtime;
    };
    if (runtimeEnded(current) && !(await releaseStale()))
      return { ok: false, code: "NATIVE_TARGET_DENIED" };
    // Late polling or unmount cleanup from an old project must never select it again.
    if (EXISTING_CONTROL_ACTIONS.has(request.action.kind)) {
      if (!ownsCurrent(current, request.workspaceId, delivery)) {
        return request.action.kind === "keep-running"
          ? { ok: false, code: "NATIVE_TARGET_DENIED" }
          : { ok: true };
      }
    }
    if (request.action.kind === "close") {
      await current?.owner.release();
      return { ok: true };
    }
    if (!(await releaseStale())) return { ok: false, code: "NATIVE_TARGET_DENIED" };
    if (!current) await openCurrent();
    const runtime = await validRuntime();
    if (!runtime) return { ok: false, code: "NATIVE_TARGET_DENIED" };
    const result = await runtime.request(request.action);
    // Tab unmount sends stop without closing the host connection. Release this
    // owner's workspace reservation only after the native stop has succeeded.
    if (request.action.kind === "stop" && result.ok) {
      // Finish normal cleanup before aborting the transport owner. The host can
      // then distinguish Stop from a revoked lease and retain safe failure metadata.
      await runtime.dispose();
      if (current) {
        current.runtime = undefined;
        current.opening = undefined;
        await current.owner.release();
      }
    }
    return result;
  }

  /** These reach every device on the computer, so they need its management authority. */
  private async simulatorRequest(action: SimulatorAction): Promise<Result> {
    if (this.options.authorizedSetup?.() !== true)
      return { ok: false, code: "NATIVE_TARGET_DENIED" };
    this.simulatorControl ??= this.options.simulators ?? createSimulatorControl();
    if (action.kind === "simulator-power")
      await this.simulatorControl.power(action.deviceId, action.power);
    const applied =
      action.kind === "simulator-setting"
        ? await this.simulatorControl.apply(action.deviceId, action.change)
        : undefined;
    return { ok: true, simulators: await this.simulatorControl.list(), applied };
  }

  private setupAllowed(request: NativePreviewControlRequest): boolean {
    return !request.action.kind.startsWith("setup-") || this.options.authorizedSetup?.() === true;
  }
}
