import { randomUUID } from "node:crypto";
import { previewIdleTimeoutMs, type PreviewIdleSettings } from "@getpaseo/protocol/preview-idle";
import type { PreviewRuntime, PreviewTarget } from "./sessions.js";
import { createAppIdleLifecycle } from "../../preview-lifecycle/app-idle/index.js";

/**
 * Per-client preview runtime instances.
 *
 * A project that declares `preview.backendMode: "per-client"` wants every connected
 * client to get its own app process instead of attaching to the one shared service.
 * This manager owns the instance lifecycle and the mapping from
 * `(workspaceId, scriptName, principalId)` to one running instance. It never owns a
 * process itself: `start`/`stop` are injected so the composition root reuses the
 * existing terminal, port and proxy owners.
 *
 * One instance per `(principalId, target)` is intentional. A client reconnecting or
 * reopening the same app reuses its instance rather than starting a second one; the
 * lease layer only closes it when the last viewer for that principal goes away.
 */

export interface PreviewInstanceTarget extends PreviewTarget {
  repoRoot: string;
  projectSlug: string;
  branchName: string | null;
}

export interface PreviewInstanceStartInput {
  instanceId: string;
  target: PreviewInstanceTarget;
  /** Called exactly once when the underlying process exits on its own. */
  onExit(instanceId: string): void;
}

export interface PreviewInstanceAdapters {
  /** Allocate ports, start the app, and return the runtime the viewer connects to. */
  start(input: PreviewInstanceStartInput): Promise<PreviewRuntime>;
  /** Stop the app and release its ports. Must tolerate an already-exited instance. */
  stop(input: { instanceId: string; target: PreviewInstanceTarget }): Promise<void>;
  /** A viewer's instance stopped or exited, so leases bound to it are stale. */
  retired?(target: PreviewTarget): void;
  inactivityRoute?(target: PreviewTarget, runtimeId: string): "local" | "relay" | "unknown";
  idleSettings?(): PreviewIdleSettings;
}

export class PreviewInstanceUnavailable extends Error {
  constructor() {
    super("Preview instance is unavailable");
    this.name = "PreviewInstanceUnavailable";
  }
}

interface InstanceRecord {
  instanceId: string;
  principalId: string;
  target: PreviewInstanceTarget;
  runtime: PreviewRuntime;
  idle?: ReturnType<typeof createAppIdleLifecycle>;
  confirmedRoute?: "local" | "relay";
  retiring?: boolean;
  closing?: Promise<void>;
}

function instanceKey(input: { principalId: string; target: PreviewTarget }): string {
  return `${input.target.workspaceId}::${input.target.scriptName}::${input.principalId}`;
}

/**
 * Admission bounds. Counts are a coarse safety net on top of the lease/identity
 * capacity; they are not a measurement of CPU, memory or port pressure, which
 * remains a separate resource-admission step.
 */
export interface PreviewInstanceLimits {
  maxInstances?(): number;
  maxInstancesPerPrincipal?(): number;
}

export class PreviewInstanceManager {
  private readonly byKey = new Map<string, InstanceRecord>();
  private readonly byInstanceId = new Map<string, InstanceRecord>();
  private readonly starting = new Map<string, Promise<InstanceRecord>>();
  private closed = false;

  constructor(
    private readonly adapters: PreviewInstanceAdapters,
    private readonly limits: PreviewInstanceLimits = {},
  ) {}

  /** The running instance for this viewer, or null. Synchronous: the lease resolve path uses it. */
  get(principalId: string, target: PreviewTarget): PreviewRuntime | null {
    const record = this.byKey.get(instanceKey({ principalId, target }));
    return record && !record.retiring ? { ...record.runtime } : null;
  }

  reconcile(target: PreviewTarget, runtimeId: string): boolean {
    const record = [...this.byKey.values()].find(
      (item) =>
        item.runtime.runtimeId === runtimeId &&
        item.target.workspaceId === target.workspaceId &&
        item.target.scriptName === target.scriptName,
    );
    if (!record || record.retiring) return false;
    const route = this.adapters.inactivityRoute?.(target, runtimeId) ?? "unknown";
    if (route !== "unknown") record.confirmedRoute = route;
    const timeoutMs = previewIdleTimeoutMs(
      record.confirmedRoute ?? null,
      this.adapters.idleSettings?.(),
    );
    if (!record.idle) return true;
    return timeoutMs === null
      ? record.idle.setEnabled(false)
      : record.idle.setTimeoutMs(timeoutMs) && record.idle.setEnabled(true);
  }

  reconcileAll(): void {
    for (const record of this.byKey.values())
      this.reconcile(record.target, record.runtime.runtimeId);
  }

  activity(principalId: string, target: PreviewTarget): number | null | undefined {
    const record = this.byKey.get(instanceKey({ principalId, target }));
    if (
      !record ||
      record.retiring ||
      !this.reconcile(target, record.runtime.runtimeId) ||
      !record.idle?.activity()
    )
      return null;
    return record.idle.snapshot()?.deadlineAt;
  }

  idleDeadline(principalId: string, target: PreviewTarget): number | null {
    const record = this.byKey.get(instanceKey({ principalId, target }));
    if (record && !record.retiring) this.reconcile(target, record.runtime.runtimeId);
    return record && !record.retiring ? (record.idle?.snapshot()?.deadlineAt ?? null) : null;
  }

  idleState(principalId: string, target: PreviewTarget) {
    const record = this.byKey.get(instanceKey({ principalId, target }));
    if (!record) return { appRunning: false };
    if (!record.retiring) this.reconcile(target, record.runtime.runtimeId);
    if (record.retiring) return { appRunning: true, idleStopFailed: !record.closing };
    return {
      appRunning: true,
      idleDeadlineAt: record.idle?.snapshot()?.deadlineAt,
    };
  }

  /** Reuse this viewer's instance, or start one. Concurrent opens share one start. */
  async open(input: {
    principalId: string;
    target: PreviewInstanceTarget;
  }): Promise<PreviewRuntime> {
    if (this.closed) throw new PreviewInstanceUnavailable();
    const key = instanceKey(input);
    const existing = this.byKey.get(key);
    if (existing) {
      if (existing.retiring) {
        if (existing.closing) throw new PreviewInstanceUnavailable();
        await this.closeRecord(existing);
        return this.open(input);
      }
      return { ...existing.runtime };
    }
    const pending = this.starting.get(key);
    if (pending) return { ...(await pending).runtime };
    if (!this.canAdmit(input.principalId)) throw new PreviewInstanceUnavailable();

    const start = this.start(input, key);
    this.starting.set(key, start);
    try {
      return { ...(await start).runtime };
    } finally {
      this.starting.delete(key);
    }
  }

  /** Stop the instance for a viewer. Safe to call for an unknown or exited instance. */
  async close(principalId: string, target: PreviewTarget): Promise<void> {
    const key = instanceKey({ principalId, target });
    const record = this.byKey.get(key);
    if (!record) return;
    await this.closeRecord(record);
  }

  async closePrincipal(principalId: string): Promise<void> {
    const records = Array.from(this.byInstanceId.values()).filter(
      (record) => record.principalId === principalId,
    );
    await Promise.all(records.map((record) => this.closeRecord(record)));
  }

  async closeWorkspace(workspaceId: string): Promise<void> {
    const records = Array.from(this.byInstanceId.values()).filter(
      (record) => record.target.workspaceId === workspaceId,
    );
    await Promise.all(records.map((record) => this.closeRecord(record)));
  }

  async closeAll(): Promise<void> {
    this.closed = true;
    const records = Array.from(this.byInstanceId.values());
    await Promise.all(records.map((record) => this.closeRecord(record)));
  }

  listInstanceIds(): string[] {
    return Array.from(this.byInstanceId.keys());
  }

  private canAdmit(principalId: string): boolean {
    const maxInstances = this.limits.maxInstances?.();
    if (maxInstances !== undefined && this.byInstanceId.size >= maxInstances) return false;
    const maxPerPrincipal = this.limits.maxInstancesPerPrincipal?.();
    if (maxPerPrincipal === undefined) return true;
    let count = 0;
    for (const record of this.byInstanceId.values()) {
      if (record.principalId === principalId) count += 1;
    }
    return count < maxPerPrincipal;
  }

  private async start(
    input: { principalId: string; target: PreviewInstanceTarget },
    key: string,
  ): Promise<InstanceRecord> {
    const instanceId = randomUUID();
    let exitedBeforeRegistration = false;
    const runtime = await this.adapters.start({
      instanceId,
      target: input.target,
      onExit: (exitedId) => {
        if (exitedId !== instanceId) return;
        if (!this.byInstanceId.has(instanceId)) exitedBeforeRegistration = true;
        else this.handleExit(exitedId);
      },
    });
    const record: InstanceRecord = {
      instanceId,
      principalId: input.principalId,
      target: input.target,
      runtime,
    };
    // A close that raced the start must win: stop rather than leak the process.
    if (this.closed || exitedBeforeRegistration) {
      this.byKey.set(key, record);
      this.byInstanceId.set(instanceId, record);
      await this.closeRecord(record);
      throw new PreviewInstanceUnavailable();
    }
    this.byKey.set(key, record);
    this.byInstanceId.set(instanceId, record);
    record.idle = createAppIdleLifecycle({
      enabled: false,
      canStop: () =>
        this.byKey.get(key) === record &&
        !record.retiring &&
        this.reconcile(record.target, record.runtime.runtimeId),
      now: Date.now,
      schedule(callback, delayMs) {
        const timer = setTimeout(callback, delayMs);
        timer.unref();
        return () => clearTimeout(timer);
      },
      stop: async () => {
        if (this.byKey.get(key) !== record) return;
        await this.closeRecord(record);
      },
      changed: () => {},
    });
    this.reconcile(record.target, record.runtime.runtimeId);
    return record;
  }

  private handleExit(instanceId: string): void {
    const record = this.byInstanceId.get(instanceId);
    if (!record) return;
    this.forget(record);
    this.adapters.retired?.(record.target);
  }

  private forget(record: InstanceRecord): void {
    record.idle?.dispose();
    this.byInstanceId.delete(record.instanceId);
    this.byKey.delete(instanceKey(record));
  }

  private closeRecord(record: InstanceRecord): Promise<void> {
    if (record.closing) return record.closing;
    record.retiring = true;
    record.idle?.dispose();
    this.adapters.retired?.(record.target);
    const closing = Promise.resolve()
      .then(() => this.adapters.stop({ instanceId: record.instanceId, target: record.target }))
      .then(() => {
        if (this.byInstanceId.get(record.instanceId) === record) this.forget(record);
        return undefined;
      })
      .finally(() => {
        if (record.closing === closing) record.closing = undefined;
      });
    record.closing = closing;
    return closing;
  }
}
