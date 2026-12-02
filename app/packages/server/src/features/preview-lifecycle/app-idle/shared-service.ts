import {
  DEFAULT_PREVIEW_IDLE_SETTINGS,
  type PreviewIdleSettings,
} from "@getpaseo/protocol/preview-idle";
import type { TerminalManager } from "../../../terminal/terminal-manager.js";
import type { WorkspaceScriptRuntimeStore } from "../../../server/workspace-script-runtime-store.js";
import type { PrivatePreviewHost } from "../../mobile-viewer/client-preview/index.js";
import type { PreviewInstanceManager } from "../../mobile-viewer/client-preview/index.js";
import { AppIdleRegistry, type AppIdleTarget, type AppInactivityRoute } from "./registry.js";

type ViewerRoute = (target: AppIdleTarget, runtimeId: string) => AppInactivityRoute;
type PreviewHostDependencies = ConstructorParameters<typeof PrivatePreviewHost>[0];

/**
 * The idle clock for shared workspace services: stops an app nobody is using after the host's
 * configured time and tells viewers. Startup owns one per host and disposes it on shutdown.
 */
export function createSharedAppIdle(deps: {
  settings(): PreviewIdleSettings | undefined;
  runtimes: Pick<WorkspaceScriptRuntimeStore, "get" | "onChanged">;
  terminals: Pick<TerminalManager, "getTerminal" | "killTerminalAndWait">;
  changed(target: AppIdleTarget): void;
}) {
  let viewers: ViewerRoute | undefined;
  const registry = new AppIdleRegistry({
    idleSettings: () => deps.settings() ?? DEFAULT_PREVIEW_IDLE_SETTINGS,
    inactivityRoute: (target, runtimeId) => viewers?.(target, runtimeId) ?? "unknown",
    async stop(target, runtimeId) {
      const current = deps.runtimes.get(target);
      if (!current || current.lifecycle !== "running" || current.terminalId !== runtimeId) return;
      if (current.type !== "service") return;
      if (!deps.terminals.getTerminal(runtimeId)) throw new Error("PREVIEW_STOP_FAILED");
      await deps.terminals.killTerminalAndWait(runtimeId);
    },
    changed: deps.changed,
  });
  const unsubscribe = deps.runtimes.onChanged((target) => {
    const current = deps.runtimes.get(target);
    if (current?.lifecycle === "stopped") registry.finish(target, current.terminalId);
    else if (!current) {
      const idle = registry.snapshot(target);
      if (idle) registry.finish(target, idle.runtimeId);
    }
  });
  return {
    registry,
    /** The preview host knows how each connected viewer reaches an app. */
    useViewerRoute(read: ViewerRoute): void {
      viewers = read;
    },
    dispose(): void {
      unsubscribe();
      registry.close();
    },
  };
}

export type SharedAppIdle = ReturnType<typeof createSharedAppIdle>;

/**
 * What the preview host asks about inactivity. A per-viewer instance keeps its own clock; a
 * shared workspace service uses the host's.
 */
export function createPreviewIdleCallbacks(deps: {
  registry: AppIdleRegistry;
  runtimes: Pick<WorkspaceScriptRuntimeStore, "get">;
  instances: Pick<PreviewInstanceManager, "reconcile" | "activity" | "idleDeadline" | "idleState">;
  isPerClient(target: AppIdleTarget): Promise<boolean>;
}): Required<
  Pick<
    PreviewHostDependencies,
    "onInactivityChanged" | "onInteraction" | "idleDeadline" | "idleState"
  >
> {
  const { registry, runtimes, instances, isPerClient } = deps;
  return {
    onInactivityChanged(target, runtimeId) {
      const shared = runtimes.get(target);
      if (
        shared?.terminalId === runtimeId &&
        shared.lifecycle === "running" &&
        shared.type === "service"
      ) {
        registry.begin(target, runtimeId);
        return registry.reconcile(target, runtimeId);
      }
      return instances.reconcile(target, runtimeId);
    },
    async onInteraction(principalId, target) {
      if (await isPerClient(target)) return instances.activity(principalId, target);
      if (!registry.activity(target)) return null;
      return registry.snapshot(target)?.deadlineAt;
    },
    async idleDeadline(principalId, target) {
      if (await isPerClient(target)) return instances.idleDeadline(principalId, target);
      return registry.snapshot(target)?.deadlineAt ?? null;
    },
    async idleState(principalId, target) {
      if (await isPerClient(target)) return instances.idleState(principalId, target);
      const runtime = runtimes.get(target);
      const idle = registry.snapshot(target);
      return {
        appRunning:
          !idle?.stoppedForIdle && runtime?.type === "service" && runtime.lifecycle === "running",
        ...(idle &&
        !idle.stoppedForIdle &&
        runtime?.terminalId === idle.runtimeId &&
        runtime.lifecycle === "running"
          ? {
              idleDeadlineAt: idle.deadlineAt,
              ...(idle.stopFailed ? { idleStopFailed: true } : {}),
            }
          : {}),
      };
    },
  };
}
