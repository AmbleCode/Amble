import { randomUUID } from "node:crypto";

const MAX_TERMINAL_HISTORY = 128;
const DEFAULT_HOST_DEVICE_ID = "desktop";

export const DEVICE_LIFECYCLE_CODES = {
  revoked: "PAIR_DEVICE_REVOKED",
  wrongDevice: "TOKEN_WRONG_DEVICE",
  missingSession: "SESSION_NOT_FOUND",
  runtimeCrashed: "RUNTIME_PROJECT_CRASHED",
} as const;

export type DeviceLifecycleCode =
  (typeof DEVICE_LIFECYCLE_CODES)[keyof typeof DEVICE_LIFECYCLE_CODES];

export class DeviceLifecycleError extends Error {
  constructor(
    public readonly code: DeviceLifecycleCode,
    public readonly userMessage: string,
  ) {
    super(`${code}: ${userMessage}`);
    this.name = "DeviceLifecycleError";
  }
}

export type DeviceSessionState = "launching" | "ready" | "stopped" | "error";
export type DeviceProjectState = "available" | "launching" | "running" | "error";

export interface DeviceSessionDto {
  id: string;
  projectId: string;
  state: DeviceSessionState;
  createdAt: string;
  updatedAt: string;
  endpoint: string | null;
  message: string;
}

export interface DeviceStartContext {
  sessionId: string;
  projectId: string;
  deviceId: string;
  signal: AbortSignal;
  onFailure: () => void;
}

export interface DeviceStartResult {
  endpoint: string | null;
  message: string;
  readyAfterMs: number;
}

/** Runtime seam. The relay lease still owns admission; this owns lifecycle. */
export interface DeviceLifecycleEngine {
  start(context: DeviceStartContext): Promise<DeviceStartResult>;
  stop(sessionId: string): Promise<void>;
  close?(): Promise<void>;
}

export interface DeviceLifecycleOptions {
  engine: DeviceLifecycleEngine;
  onChange(projectId: string, state: DeviceProjectState): void;
  isDeviceActive(deviceId: string): boolean;
}

interface SessionRecord {
  readonly deviceId: string;
  readonly projectId: string;
  readonly launchOrder: number;
  readonly project: Readonly<Record<string, unknown>>;
  readonly abortController: AbortController;
  startPromise?: Promise<void>;
  stopPromise?: Promise<void>;
  readinessTimer?: NodeJS.Timeout;
  stopRequested: boolean;
  cancellation: "none" | "device-revoked" | "closed" | "explicit-stop";
  engineNeedsCleanup: boolean;
  historicalStartFailure: boolean;
  startedSuccessfully: boolean;
  runtimeFailed: boolean;
  startSettled: boolean;
  stopSettled: boolean;
  session: DeviceSessionDto;
}

function snapshot(record: SessionRecord): DeviceSessionDto {
  return { ...record.session };
}

function projectSnapshot(
  project: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  return Object.freeze({ ...project });
}

function diagnostic(code: DeviceLifecycleCode, message: string): DeviceLifecycleError {
  return new DeviceLifecycleError(code, message);
}

function revokedError(): DeviceLifecycleError {
  return diagnostic(DEVICE_LIFECYCLE_CODES.revoked, "This device is no longer trusted.");
}

function wrongDeviceError(): DeviceLifecycleError {
  return diagnostic(DEVICE_LIFECYCLE_CODES.wrongDevice, "This session belongs to another device.");
}

function missingSessionError(): DeviceLifecycleError {
  return diagnostic(DEVICE_LIFECYCLE_CODES.missingSession, "That session is no longer available.");
}

function closedError(): DeviceLifecycleError {
  return diagnostic(
    DEVICE_LIFECYCLE_CODES.runtimeCrashed,
    "The project host is closed and cannot start another session.",
  );
}

function runtimeError(): DeviceLifecycleError {
  return diagnostic(
    DEVICE_LIFECYCLE_CODES.runtimeCrashed,
    "The project runtime could not be safely cleaned up.",
  );
}

/**
 * Per-device project session lifecycle: readiness scheduling, a cleanup fence
 * that blocks a new start while a prior runtime is unconfirmed, ordered
 * per-project operation queues, and terminal-history trimming.
 *
 * This is additive to `StreamRelaySessions`; it does not issue leases or decide
 * admission. Device revocation is still the relay's (`PrivateStreamRelayHost`
 * / `StreamRelaySessions.revokePrincipal`), surfaced here through
 * `isDeviceActive` and `stopDevice`.
 */
export class DeviceSessionLifecycle {
  private readonly records = new Map<string, SessionRecord>();
  private readonly projectQueues = new Map<string, Promise<void>>();
  private readonly operations = new Set<Promise<unknown>>();
  private readonly projectStates = new Map<string, DeviceProjectState>();
  private nextLaunchOrder = 0;
  private closing = false;
  private closed = false;
  private closePromise: Promise<void> | undefined;

  constructor(private readonly options: DeviceLifecycleOptions) {}

  async launch(
    project: Readonly<Record<string, unknown>>,
    deviceId: string,
  ): Promise<DeviceSessionDto> {
    const projectId = this.requireProjectId(project);
    this.assertOpen();
    this.assertDeviceActive(deviceId);
    if (this.hasUnresolvedCleanup(projectId)) throw runtimeError();

    const existing = [...this.records.values()].find(
      (record) =>
        record.projectId === projectId &&
        record.deviceId === deviceId &&
        (record.session.state === "launching" || record.session.state === "ready") &&
        !record.stopRequested,
    );
    if (existing) {
      await existing.startPromise;
      return this.completeLaunch(existing, deviceId);
    }

    const now = new Date().toISOString();
    const record: SessionRecord = {
      deviceId,
      projectId,
      launchOrder: ++this.nextLaunchOrder,
      project: projectSnapshot(project),
      abortController: new AbortController(),
      session: {
        id: randomUUID(),
        projectId,
        state: "launching",
        createdAt: now,
        updatedAt: now,
        endpoint: null,
        message: "Starting this project.",
      },
      stopRequested: false,
      cancellation: "none",
      engineNeedsCleanup: false,
      historicalStartFailure: false,
      startedSuccessfully: false,
      runtimeFailed: false,
      startSettled: false,
      stopSettled: true,
    };
    this.records.set(record.session.id, record);
    this.notifyProject(record.projectId);

    const queuedStart = this.enqueue(record.projectId, () => this.startRecord(record));
    record.startPromise = queuedStart.then(
      () => {
        record.startSettled = true;
        this.trimTerminalHistory();
        return undefined;
      },
      (error) => {
        record.startSettled = true;
        this.trimTerminalHistory();
        throw error;
      },
    );
    await record.startPromise;
    return this.completeLaunch(record, deviceId);
  }

  read(sessionId: string, deviceId: string): DeviceSessionDto {
    this.assertDeviceActive(deviceId);
    const record = this.records.get(sessionId);
    if (!record) throw missingSessionError();
    if (record.deviceId !== deviceId) throw wrongDeviceError();
    return snapshot(record);
  }

  async stop(sessionId: string, deviceId: string): Promise<DeviceSessionDto> {
    this.assertDeviceActive(deviceId);
    const record = this.records.get(sessionId);
    if (!record) throw missingSessionError();
    if (record.deviceId !== deviceId) throw wrongDeviceError();
    await this.requestStop(record, "explicit-stop");
    return snapshot(record);
  }

  async stopProject(projectId: string, deviceId?: string): Promise<DeviceSessionDto[]> {
    const owner = deviceId ?? DEFAULT_HOST_DEVICE_ID;
    this.assertDeviceActive(owner);
    const matches = [...this.records.values()].filter((record) => record.projectId === projectId);
    const selected =
      deviceId === undefined ? matches : matches.filter((record) => record.deviceId === deviceId);
    if (deviceId !== undefined && selected.length === 0 && matches.length > 0)
      throw wrongDeviceError();
    await this.waitForStops(selected);
    return selected.map(snapshot);
  }

  async stopDevice(deviceId: string): Promise<void> {
    const owned = [...this.records.values()].filter((record) => record.deviceId === deviceId);
    await this.waitForStops(owned);
  }

  list(): DeviceSessionDto[] {
    this.assertDeviceActive(DEFAULT_HOST_DEVICE_ID);
    return [...this.records.values()].map(snapshot);
  }

  async close(): Promise<void> {
    if (this.closed) return;
    if (this.closePromise) return this.closePromise;
    this.closing = true;
    this.closePromise = this.performClose();
    try {
      await this.closePromise;
      this.closed = true;
    } catch (error) {
      this.closePromise = undefined;
      throw error;
    }
  }

  hasUnresolvedCleanup(projectId: string, excludedSessionId?: string): boolean {
    return [...this.records.values()].some(
      (record) =>
        record.projectId === projectId &&
        record.session.id !== excludedSessionId &&
        record.engineNeedsCleanup &&
        (record.session.state === "error" || record.stopRequested),
    );
  }

  private requireProjectId(project: Readonly<Record<string, unknown>>): string {
    const id = project.id;
    if (typeof id !== "string" || id.length === 0)
      throw new DeviceLifecycleError(
        DEVICE_LIFECYCLE_CODES.runtimeCrashed,
        "A project id is required to launch a session.",
      );
    return id;
  }

  private assertOpen(): void {
    if (this.closing || this.closed) throw closedError();
  }

  private async completeLaunch(record: SessionRecord, deviceId: string): Promise<DeviceSessionDto> {
    try {
      this.assertOpen();
      this.assertDeviceActive(deviceId);
    } catch (error) {
      if (error instanceof DeviceLifecycleError && error.code === DEVICE_LIFECYCLE_CODES.revoked)
        await this.requestStop(record, "explicit-stop");
      throw error;
    }
    return snapshot(record);
  }

  private assertDeviceActive(deviceId: string): void {
    if (!this.isActive(deviceId)) throw revokedError();
  }

  private isActive(deviceId: string): boolean {
    try {
      return this.options.isDeviceActive(deviceId);
    } catch {
      return false;
    }
  }

  private enqueue<T>(projectId: string, operation: () => Promise<T> | T): Promise<T> {
    const previous = this.projectQueues.get(projectId) ?? Promise.resolve();
    const run = previous.then(operation, operation);
    const tracked = run.finally(() => this.operations.delete(tracked));
    this.operations.add(tracked);
    this.projectQueues.set(
      projectId,
      tracked.then(
        () => undefined,
        () => undefined,
      ),
    );
    return run;
  }

  private async startRecord(record: SessionRecord): Promise<void> {
    if (record.stopRequested || this.closing) {
      this.markStopped(record);
      return;
    }
    if (this.hasUnresolvedCleanup(record.projectId, record.session.id)) {
      this.markLaunchBlocked(record);
      throw runtimeError();
    }

    record.engineNeedsCleanup = true;
    let started: DeviceStartResult;
    try {
      started = await this.options.engine.start({
        sessionId: record.session.id,
        projectId: record.projectId,
        deviceId: record.deviceId,
        signal: record.abortController.signal,
        onFailure: () => this.runtimeFailed(record),
      });
      record.startedSuccessfully = !record.runtimeFailed;
    } catch {
      if (record.stopRequested) {
        if (record.cancellation !== "closed" && !this.isActive(record.deviceId))
          record.cancellation = "device-revoked";
        await this.stopRecord(record);
        if (record.cancellation === "device-revoked") throw revokedError();
        if (record.cancellation === "closed") throw closedError();
        return;
      }
      if (record.runtimeFailed) return;
      await this.recoverFailedStart(record);
      throw runtimeError();
    }

    if (!this.isActive(record.deviceId)) {
      record.stopRequested = true;
      record.cancellation = "device-revoked";
    } else if (this.closing) {
      record.stopRequested = true;
      record.cancellation = "closed";
    }

    if (record.stopRequested) {
      await this.stopRecord(record);
      if (record.cancellation === "device-revoked") throw revokedError();
      if (record.cancellation === "closed") throw closedError();
      return;
    }
    if (record.runtimeFailed) return;

    record.session.endpoint = started.endpoint;
    record.session.message = started.message;
    record.session.updatedAt = new Date().toISOString();
    this.scheduleReadiness(record, started.readyAfterMs);
  }

  private scheduleReadiness(record: SessionRecord, readyAfterMs: number): void {
    const delay = Number.isFinite(readyAfterMs) ? Math.max(0, readyAfterMs) : 0;
    const timer = setTimeout(() => {
      record.readinessTimer = undefined;
      if (record.session.state !== "launching" || record.stopRequested || this.closing) return;
      record.session.state = "ready";
      record.session.updatedAt = new Date().toISOString();
      this.notifyProject(record.projectId);
    }, delay);
    timer.unref?.();
    record.readinessTimer = timer;
  }

  private runtimeFailed(record: SessionRecord): void {
    if (
      record.runtimeFailed ||
      record.stopRequested ||
      this.closing ||
      (record.session.state !== "launching" && record.session.state !== "ready")
    )
      return;
    record.runtimeFailed = true;
    record.startedSuccessfully = false;
    record.abortController.abort();
    this.clearReadiness(record);
    this.clearEndpoint(record);
    record.session.state = "error";
    record.session.message =
      "RUNTIME_PROJECT_CRASHED: the preview exited unexpectedly. Stop before reopening it.";
    record.session.updatedAt = new Date().toISOString();
    this.notifyProject(record.projectId);

    void this.enqueue(record.projectId, async () => {
      if (!record.engineNeedsCleanup) return;
      try {
        await this.options.engine.stop(record.session.id);
        record.engineNeedsCleanup = false;
        record.historicalStartFailure = true;
      } catch {
        // An exited process is not proof descendants stopped. Retain the fence.
      }
      this.notifyProject(record.projectId);
      this.trimTerminalHistory();
    });
  }

  private async recoverFailedStart(record: SessionRecord): Promise<void> {
    this.clearReadiness(record);
    this.clearEndpoint(record);
    let cleaned = false;
    try {
      await this.options.engine.stop(record.session.id);
      record.engineNeedsCleanup = false;
      cleaned = true;
    } catch {
      // Keep cleanup marked so an explicit stop or close can retry it.
    }
    record.historicalStartFailure = cleaned;
    record.session.state = "error";
    record.session.message = "The project could not be started safely.";
    record.session.updatedAt = new Date().toISOString();
    this.notifyProject(record.projectId);
  }

  private markLaunchBlocked(record: SessionRecord): void {
    this.clearReadiness(record);
    this.clearEndpoint(record);
    record.historicalStartFailure = true;
    record.session.state = "error";
    record.session.message = "The project could not be started safely.";
    record.session.updatedAt = new Date().toISOString();
    this.notifyProject(record.projectId);
  }

  private async requestStop(
    record: SessionRecord,
    cancellation: "explicit-stop" | "closed",
  ): Promise<void> {
    if (record.session.state === "stopped") return;
    record.stopRequested = true;
    record.abortController.abort();
    if (record.cancellation === "none" || cancellation === "closed")
      record.cancellation = cancellation;
    this.clearReadiness(record);
    this.clearEndpoint(record);
    if (!record.stopPromise) {
      record.stopSettled = false;
      const stopPromise = this.enqueue(record.projectId, () => this.stopRecord(record));
      record.stopPromise = stopPromise.then(
        () => {
          record.stopSettled = true;
          record.stopPromise = undefined;
          this.trimTerminalHistory();
          return undefined;
        },
        (error) => {
          record.stopSettled = true;
          record.stopPromise = undefined;
          throw error;
        },
      );
    }
    await record.stopPromise;
  }

  private async stopRecord(record: SessionRecord): Promise<void> {
    this.clearReadiness(record);
    this.clearEndpoint(record);
    if (record.session.state === "stopped") return;
    if (!record.engineNeedsCleanup) {
      this.markStopped(record);
      return;
    }
    try {
      await this.options.engine.stop(record.session.id);
      record.engineNeedsCleanup = false;
      this.markStopped(record);
    } catch {
      record.session.state = "error";
      record.session.message = "The project runtime could not be safely cleaned up.";
      record.session.updatedAt = new Date().toISOString();
      this.notifyProject(record.projectId);
      throw runtimeError();
    }
  }

  private markStopped(record: SessionRecord): void {
    this.clearReadiness(record);
    this.clearEndpoint(record);
    record.session.state = "stopped";
    record.session.message = "Stopped this project session.";
    record.session.updatedAt = new Date().toISOString();
    this.notifyProject(record.projectId);
  }

  private clearReadiness(record: SessionRecord): void {
    if (record.readinessTimer === undefined) return;
    clearTimeout(record.readinessTimer);
    record.readinessTimer = undefined;
  }

  private clearEndpoint(record: SessionRecord): void {
    if (record.session.endpoint === null) return;
    record.session.endpoint = null;
    record.session.updatedAt = new Date().toISOString();
  }

  private trimTerminalHistory(): void {
    const terminal = [...this.records.values()].filter((record) => this.isTerminalHistory(record));
    if (terminal.length <= MAX_TERMINAL_HISTORY) return;
    const evictedProjects = new Set<string>();
    let remaining = terminal.length;
    for (const record of terminal) {
      if (remaining <= MAX_TERMINAL_HISTORY) break;
      this.records.delete(record.session.id);
      evictedProjects.add(record.projectId);
      remaining--;
    }
    for (const projectId of evictedProjects) this.notifyProject(projectId);
  }

  private isTerminalHistory(record: SessionRecord): boolean {
    return (
      record.startSettled &&
      record.stopSettled &&
      !record.engineNeedsCleanup &&
      (record.session.state === "stopped" || record.session.state === "error")
    );
  }

  private async waitForStops(records: readonly SessionRecord[]): Promise<void> {
    const results = await Promise.allSettled(
      records.map((record) => this.requestStop(record, "explicit-stop")),
    );
    const failed = results.find(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    if (failed) throw failed.reason;
  }

  private async performClose(): Promise<void> {
    const records = [...this.records.values()];
    const stopResults = await Promise.allSettled(
      records.map((record) => this.requestStop(record, "closed")),
    );
    const operationResults = await Promise.allSettled(this.operations);
    let firstFailure: unknown;
    for (const result of [...stopResults, ...operationResults]) {
      if (result.status === "rejected") {
        firstFailure = result.reason;
        break;
      }
    }
    let engineCloseFailure: unknown;
    try {
      await this.options.engine.close?.();
    } catch (error) {
      engineCloseFailure = error;
    }
    if (firstFailure !== undefined)
      throw firstFailure instanceof DeviceLifecycleError ? firstFailure : runtimeError();
    if (engineCloseFailure !== undefined) throw runtimeError();
  }

  private notifyProject(projectId: string): void {
    const state = this.aggregateProjectState(projectId);
    if (this.projectStates.get(projectId) === state) return;
    this.projectStates.set(projectId, state);
    try {
      this.options.onChange(projectId, state);
    } catch {
      // Lifecycle correctness must not depend on an optional observer.
    }
  }

  private aggregateProjectState(projectId: string): DeviceProjectState {
    const records = [...this.records.values()].filter((record) => record.projectId === projectId);
    const live = records.filter((record) => record.session.state !== "stopped");
    if (live.some((record) => record.session.state === "error" && !record.historicalStartFailure))
      return "error";
    if (live.some((record) => record.session.state === "launching")) return "launching";
    const latestFailure = records
      .filter((record) => record.session.state === "error" && record.historicalStartFailure)
      .reduce((latest, record) => Math.max(latest, record.launchOrder), 0);
    const latestSuccess = records
      .filter((record) => record.startedSuccessfully)
      .reduce((latest, record) => Math.max(latest, record.launchOrder), 0);
    if (latestFailure > latestSuccess) return "error";
    if (live.some((record) => record.session.state === "ready")) return "running";
    return "available";
  }
}
