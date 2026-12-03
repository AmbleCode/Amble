import { createAppIdleLifecycle, type AppIdleState } from "./idle-lifecycle.js";
import { previewIdleTimeoutMs, type PreviewIdleSettings } from "@getpaseo/protocol/preview-idle";

export type AppInactivityRoute = "local" | "relay" | "unknown";

export interface AppIdleActor {
  readonly owner: object;
  route(): AppInactivityRoute;
}

export interface AppIdleTarget {
  workspaceId: string;
  scriptName: string;
}

export interface AppIdleRecord extends AppIdleState {
  runtimeId: string;
}

/** One clock per actual app runtime, shared by every authorized viewer. */
export class AppIdleRegistry {
  private readonly entries = new Map<
    string,
    {
      target: Readonly<AppIdleTarget>;
      runtimeId: string;
      clock: ReturnType<typeof createAppIdleLifecycle>;
      actors: Map<object, () => AppInactivityRoute>;
      confirmedRoute: AppInactivityRoute;
    }
  >();
  private readonly stopped = new Map<string, AppIdleRecord>();
  private closed = false;

  constructor(
    private readonly deps: {
      stop(target: AppIdleTarget, runtimeId: string): Promise<void>;
      changed(target: AppIdleTarget): void;
      inactivityRoute?(target: AppIdleTarget, runtimeId: string): AppInactivityRoute;
      idleSettings?(): PreviewIdleSettings;
      now?: () => number;
      schedule?: (callback: () => void, delayMs: number) => () => void;
    },
  ) {}

  private key(target: AppIdleTarget) {
    return JSON.stringify([target.workspaceId, target.scriptName]);
  }

  begin(target: AppIdleTarget, runtimeId: string, actor?: AppIdleActor): void {
    const key = this.key(target);
    if (this.closed || this.stopped.get(key)?.runtimeId === runtimeId) return;
    const existing = this.entries.get(key);
    if (existing?.runtimeId === runtimeId) {
      if (actor) existing.actors.set(actor.owner, actor.route.bind(actor));
      this.reconcile(target, runtimeId);
      return;
    }
    existing?.clock.dispose();
    this.stopped.delete(key);
    const clock = createAppIdleLifecycle({
      enabled: false,
      canStop: () => this.entries.get(key)?.clock === clock && this.reconcile(target, runtimeId),
      now: this.deps.now ?? Date.now,
      schedule:
        this.deps.schedule ??
        ((callback, delayMs) => {
          const timer = setTimeout(callback, delayMs);
          timer.unref();
          return () => clearTimeout(timer);
        }),
      stop: () => this.deps.stop(target, runtimeId),
      changed: (state) => {
        if (this.entries.get(key)?.clock !== clock) return;
        if (state.stoppedForIdle) {
          this.stopped.set(key, { ...state, runtimeId });
          this.entries.delete(key);
          clock.dispose();
        }
        this.deps.changed(target);
      },
    });
    this.entries.set(key, {
      target: Object.freeze({ ...target }),
      runtimeId,
      clock,
      actors: new Map(actor ? [[actor.owner, actor.route.bind(actor)]] : []),
      confirmedRoute: "unknown",
    });
    this.reconcile(target, runtimeId);
  }

  private route(target: AppIdleTarget, runtimeId: string): AppInactivityRoute {
    const entry = this.entries.get(this.key(target));
    if (!entry || entry.runtimeId !== runtimeId) return "unknown";
    let actor: AppInactivityRoute = "unknown";
    for (const [owner, readRoute] of entry.actors) {
      const route = readRoute();
      if (route === "unknown") {
        entry.actors.delete(owner);
        continue;
      }
      if (route === "local") actor = "local";
      else if (actor !== "local") actor = "relay";
    }
    const viewers = this.deps.inactivityRoute?.(target, runtimeId) ?? "unknown";
    let current: AppInactivityRoute = "unknown";
    if (actor === "local" || viewers === "local") current = "local";
    else if (actor === "relay" || viewers === "relay") current = "relay";
    if (current !== "unknown") entry.confirmedRoute = current;
    return entry.confirmedRoute;
  }

  reconcile(target: AppIdleTarget, runtimeId: string): boolean {
    const entry = this.entries.get(this.key(target));
    if (!entry || entry.runtimeId !== runtimeId) return false;
    const timeoutMs = previewIdleTimeoutMs(
      this.route(target, runtimeId),
      this.deps.idleSettings?.(),
    );
    return timeoutMs === null
      ? entry.clock.setEnabled(false)
      : entry.clock.setTimeoutMs(timeoutMs) && entry.clock.setEnabled(true);
  }

  reconcileAll(): void {
    for (const entry of this.entries.values()) this.reconcile(entry.target, entry.runtimeId);
  }

  /** Permission/source lifecycle notifications are policy changes, never activity. */
  reconcileActor(owner: object): void {
    if (this.closed) return;
    for (const entry of this.entries.values()) {
      if (entry.actors.has(owner)) this.reconcile(entry.target, entry.runtimeId);
    }
  }

  activity(target: AppIdleTarget, runtimeId?: string): boolean {
    const entry = this.entries.get(this.key(target));
    return Boolean(
      entry &&
      (!runtimeId || entry.runtimeId === runtimeId) &&
      this.reconcile(target, entry.runtimeId) &&
      entry.clock.activity(),
    );
  }

  finish(target: AppIdleTarget, runtimeId: string): void {
    const key = this.key(target);
    const entry = this.entries.get(key);
    if (entry?.runtimeId !== runtimeId) return;
    if (entry.clock.stopCommitted()) return;
    entry.clock.dispose();
    this.entries.delete(key);
    this.deps.changed(target);
  }

  snapshot(target: AppIdleTarget, runtimeId?: string): AppIdleRecord | undefined {
    const key = this.key(target);
    const entry = this.entries.get(key);
    if (entry && (!runtimeId || entry.runtimeId === runtimeId)) {
      this.reconcile(target, entry.runtimeId);
      const state = entry.clock.snapshot();
      return state ? { ...state, runtimeId: entry.runtimeId } : undefined;
    }
    return runtimeId ? undefined : this.stopped.get(key);
  }

  close() {
    this.closed = true;
    for (const entry of this.entries.values()) entry.clock.dispose();
    this.entries.clear();
    this.stopped.clear();
  }
}
