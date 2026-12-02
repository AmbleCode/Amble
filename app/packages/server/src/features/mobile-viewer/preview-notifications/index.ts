import {
  buildPreviewNotificationPayload,
  type PreviewNotificationPayload,
} from "@getpaseo/protocol/preview-notification";

export type PreviewNotificationState = "ready" | "failed";

export interface PreviewScriptSnapshot {
  lifecycle: "running" | "stopped";
  health: "healthy" | "unhealthy" | null;
  exitCode: number | null;
  port: number | null;
}

export interface PreviewNotificationEvent {
  workspaceId: string;
  scriptName: string;
  state: PreviewNotificationState;
  port: number | null;
  exitCode: number | null;
}

export interface PreviewScriptPayloadInput {
  scriptName: string;
  type?: "script" | "service";
  lifecycle: "running" | "stopped";
  health: "healthy" | "unhealthy" | null;
  exitCode?: number | null;
  port: number | null;
}

function isServiceScript(script: PreviewScriptPayloadInput): boolean {
  return (script.type ?? "service") === "service";
}

function isReady(snapshot: PreviewScriptSnapshot): boolean {
  return snapshot.lifecycle === "running" && snapshot.health === "healthy";
}

function isFailedTransition(previous: PreviewScriptSnapshot, next: PreviewScriptSnapshot): boolean {
  return (
    previous.lifecycle === "running" &&
    next.lifecycle === "stopped" &&
    next.exitCode !== null &&
    next.exitCode !== 0
  );
}

function pickPreferred(
  candidates: readonly PreviewNotificationEvent[],
): PreviewNotificationEvent | null {
  if (candidates.length === 0) {
    return null;
  }
  return candidates.find((event) => event.scriptName === "preview") ?? candidates[0] ?? null;
}

/**
 * Turns one projected workspace-script snapshot into at most one ready and one
 * failed notification event. The first observation of a workspace records state
 * without notifying, and non-service scripts never produce events.
 */
export function detectPreviewNotificationEvents(input: {
  previous: ReadonlyMap<string, PreviewScriptSnapshot>;
  scripts: readonly PreviewScriptPayloadInput[];
  workspaceId: string;
}): { events: PreviewNotificationEvent[]; snapshot: Map<string, PreviewScriptSnapshot> } {
  const snapshot = new Map<string, PreviewScriptSnapshot>();
  const readyCandidates: PreviewNotificationEvent[] = [];
  const failedCandidates: PreviewNotificationEvent[] = [];

  for (const script of input.scripts) {
    if (!isServiceScript(script)) {
      continue;
    }
    const next: PreviewScriptSnapshot = {
      lifecycle: script.lifecycle,
      health: script.health,
      exitCode: script.exitCode ?? null,
      port: script.port,
    };
    snapshot.set(script.scriptName, next);

    const previous = input.previous.get(script.scriptName);
    if (!previous) {
      continue;
    }
    if (!isReady(previous) && isReady(next)) {
      readyCandidates.push({
        workspaceId: input.workspaceId,
        scriptName: script.scriptName,
        state: "ready",
        port: next.port,
        exitCode: null,
      });
    }
    if (isFailedTransition(previous, next)) {
      failedCandidates.push({
        workspaceId: input.workspaceId,
        scriptName: script.scriptName,
        state: "failed",
        port: next.port,
        exitCode: next.exitCode,
      });
    }
  }

  const events: PreviewNotificationEvent[] = [];
  const ready = pickPreferred(readyCandidates);
  if (ready) {
    events.push(ready);
  }
  const failed = pickPreferred(failedCandidates);
  if (failed) {
    events.push(failed);
  }

  return { events, snapshot };
}

export type PreviewNotificationDispatcher = (
  workspaceId: string,
  scripts: readonly PreviewScriptPayloadInput[],
) => void;

/**
 * Stateful adapter that owns per-workspace snapshots and turns transitions into
 * built push payloads. Keeping the state and branching here leaves host startup
 * composition free of notification decisions.
 */
export function createPreviewNotificationDispatcher(input: {
  serverId: string;
  send: (payload: PreviewNotificationPayload) => Promise<void> | void;
  onError?: (error: unknown, event: PreviewNotificationEvent) => void;
}): PreviewNotificationDispatcher {
  const snapshots = new Map<string, Map<string, PreviewScriptSnapshot>>();

  return (workspaceId, scripts) => {
    const result = detectPreviewNotificationEvents({
      previous: snapshots.get(workspaceId) ?? new Map(),
      workspaceId,
      scripts,
    });
    snapshots.set(workspaceId, result.snapshot);

    for (const event of result.events) {
      const payload = buildPreviewNotificationPayload({
        serverId: input.serverId,
        workspaceId,
        scriptName: event.scriptName,
        state: event.state,
        port: event.port,
        exitCode: event.exitCode,
      });
      void Promise.resolve(input.send(payload)).catch((error) => {
        input.onError?.(error, event);
      });
    }
  };
}
