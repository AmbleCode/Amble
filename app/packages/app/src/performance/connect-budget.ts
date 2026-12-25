import type { OwnerRouteTimingObserver } from "@amble/client/internal/owner-routing";
import { nativePerformanceTrace, traceInstant } from "./native-trace";

type Stage =
  | "route_selection"
  | "encrypted_admission"
  | "timeline_subscription"
  | "history_catchup";
type Outcome = "success" | "failure" | "cancelled" | "reused" | "no_fetch";
type DiscoveryKind = "cached" | "shared" | "new" | "forced" | "expired";

declare const connectAttemptBrand: unique symbol;
/** Opaque in-memory identity captured by a transport or timeline operation. */
export interface ConnectAttemptToken {
  readonly [connectAttemptBrand]: never;
}

interface Attempt {
  id: number;
  serverId: string;
  token: ConnectAttemptToken;
  starts: Map<string, { at: number; stage: Stage; agentId?: string }>;
  chatOrdinals: Map<string, number>;
  caughtUp: Set<string>;
  layoutMarked: Set<string>;
  catchUpObservers: Map<string, Set<() => void>>;
}

let nextAttempt = 0;
const attempts = new Map<string, Attempt>();
const tokens = new WeakMap<ConnectAttemptToken, Attempt>();
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const enabled = () => {
  try {
    return nativePerformanceTrace.isEnabled();
  } catch {
    return false;
  }
};
function emit(name: string, args: Record<string, string>): void {
  try {
    traceInstant(name, args);
  } catch {
    // A local profiler must never interrupt a connection or render.
  }
}
const key = (stage: Stage, agentId?: string) => `${stage}:${agentId ?? ""}`;
const current = (token: ConnectAttemptToken | undefined): Attempt | undefined => {
  if (!token) return undefined;
  const attempt = tokens.get(token);
  return attempt && attempts.get(attempt.serverId) === attempt && enabled() ? attempt : undefined;
};
function chatOrdinal(attempt: Attempt, agentId: string): string {
  let ordinal = attempt.chatOrdinals.get(agentId);
  if (ordinal === undefined) {
    ordinal = attempt.chatOrdinals.size + 1;
    attempt.chatOrdinals.set(agentId, ordinal);
  }
  return String(ordinal);
}

export function currentConnectBudget(serverId: string): ConnectAttemptToken | undefined {
  return attempts.get(serverId)?.token;
}

/** Cancel open measurements and release all host/chat keys owned by this attempt. */
export function disposeConnectBudget(token: ConnectAttemptToken | undefined): void {
  if (!token) return;
  const attempt = tokens.get(token);
  if (!attempt) return;
  if (attempts.get(attempt.serverId) === attempt) {
    for (const { at, stage, agentId } of attempt.starts.values()) {
      const args: Record<string, string> = {
        attempt: String(attempt.id),
        outcome: "cancelled",
        ms: Math.max(0, now() - at).toFixed(1),
      };
      if (stage === "history_catchup" && agentId) args.chat = chatOrdinal(attempt, agentId);
      emit(`amble.connect.${stage}.end`, args);
    }
    attempts.delete(attempt.serverId);
  }
  attempt.starts.clear();
  attempt.chatOrdinals.clear();
  attempt.caughtUp.clear();
  attempt.layoutMarked.clear();
  attempt.catchUpObservers.clear();
  tokens.delete(token);
}

function begin(
  serverId: string,
  kind: "cold_or_reconnect" | "foreground",
): ConnectAttemptToken | undefined {
  if (!serverId || !enabled()) return undefined;
  disposeConnectBudget(attempts.get(serverId)?.token);
  const token = {} as ConnectAttemptToken;
  const attempt: Attempt = {
    id: ++nextAttempt,
    serverId,
    token,
    starts: new Map(),
    chatOrdinals: new Map(),
    caughtUp: new Set(),
    layoutMarked: new Set(),
    catchUpObservers: new Map(),
  };
  attempts.set(serverId, attempt);
  tokens.set(token, attempt);
  emit("amble.connect.attempt", { attempt: String(attempt.id), kind });
  return token;
}

/** Keys stay in memory. Trace fields contain only transient numbers and fixed labels. */
export function beginConnectBudget(serverId: string): ConnectAttemptToken | undefined {
  const token = begin(serverId, "cold_or_reconnect");
  startConnectStage(token, "route_selection");
  return token;
}

/** Foregrounding an already connected host has no new route or admission duration. */
export function beginForegroundBudget(
  serverId: string,
  connected: boolean,
): ConnectAttemptToken | undefined {
  if (!connected) return undefined;
  const token = begin(serverId, "foreground");
  const attempt = current(token);
  if (!attempt) return token;
  emit("amble.connect.route_selection", { attempt: String(attempt.id), outcome: "reused" });
  emit("amble.connect.encrypted_admission", { attempt: String(attempt.id), outcome: "reused" });
  return token;
}

export function startConnectStage(
  token: ConnectAttemptToken | undefined,
  stage: Stage,
  agentId?: string,
): void {
  const attempt = current(token);
  if (!attempt) return;
  const stageKey = key(stage, agentId);
  if (attempt.starts.has(stageKey)) return;
  if (stage === "history_catchup" && agentId) attempt.caughtUp.delete(agentId);
  attempt.starts.set(stageKey, { at: now(), stage, agentId });
  const args: Record<string, string> = { attempt: String(attempt.id) };
  if (stage === "history_catchup" && agentId) args.chat = chatOrdinal(attempt, agentId);
  emit(`amble.connect.${stage}.start`, args);
}

export function endConnectStage(
  token: ConnectAttemptToken | undefined,
  stage: Stage,
  outcome: Outcome,
  agentId?: string,
): void {
  const attempt = current(token);
  if (!attempt) return;
  const stageKey = key(stage, agentId);
  const started = attempt.starts.get(stageKey);
  if (started === undefined && outcome !== "reused" && outcome !== "no_fetch") return;
  attempt.starts.delete(stageKey);
  const args: Record<string, string> = { attempt: String(attempt.id), outcome };
  if (started !== undefined) args.ms = Math.max(0, now() - started.at).toFixed(1);
  if (stage === "history_catchup" && agentId) args.chat = chatOrdinal(attempt, agentId);
  emit(`amble.connect.${stage}.end`, args);
  if (stage === "history_catchup" && agentId && (outcome === "success" || outcome === "no_fetch")) {
    attempt.caughtUp.add(agentId);
    for (const observer of attempt.catchUpObservers.get(agentId) ?? []) {
      try {
        observer();
      } catch {
        // Profiling observers cannot change timeline completion.
      }
    }
  } else if (stage === "history_catchup" && agentId) {
    attempt.caughtUp.delete(agentId);
  }
}

/** Notify a mounted viewport to observe a new layout after this chat catches up. */
export function observeConnectCatchUp(
  token: ConnectAttemptToken | undefined,
  agentId: string,
  observer: () => void,
): () => void {
  const attempt = current(token);
  if (!attempt) return () => undefined;
  let observers = attempt.catchUpObservers.get(agentId);
  if (!observers) {
    observers = new Set();
    attempt.catchUpObservers.set(agentId, observers);
  }
  observers.add(observer);
  if (attempt.caughtUp.has(agentId)) {
    try {
      observer();
    } catch {
      // Optional instrumentation cannot interrupt mounting.
    }
  }
  return () => {
    observers.delete(observer);
    if (observers.size === 0) attempt.catchUpObservers.delete(agentId);
  };
}

export function routeTimingObserver(
  token: ConnectAttemptToken | undefined,
): OwnerRouteTimingObserver {
  return ({ stage, outcome, durationMs }) => {
    const attempt = current(token);
    if (!attempt) return;
    emit(`amble.connect.route.${stage}`, {
      attempt: String(attempt.id),
      outcome,
      ms: Math.max(0, durationMs).toFixed(1),
    });
  };
}

export function markDiscoveryState(
  token: ConnectAttemptToken | undefined,
  kind: DiscoveryKind,
): void {
  const attempt = current(token);
  if (!attempt) return;
  emit("amble.connect.discovery_state", { attempt: String(attempt.id), kind });
}

/**
 * The newest attempt whose history catch-up covered this chat. The viewport knows the chat, not
 * the host that owns the attempt, and a chat belongs to one host at a time.
 */
function currentAttemptForAgent(agentId: string): Attempt | undefined {
  let latest: Attempt | undefined;
  for (const attempt of attempts.values()) {
    if (!attempt.caughtUp.has(agentId)) continue;
    if (latest === undefined || attempt.id > latest.id) latest = attempt;
  }
  return latest && enabled() ? latest : undefined;
}

/** This marks content layout only. Presented-frame timing must come from Perfetto. */
export function markFirstContentLayout(
  token: ConnectAttemptToken | undefined,
  agentId: string,
  hasContent: boolean,
  authoritative: boolean,
): void {
  const attempt = current(token);
  if (!attempt || !hasContent || !authoritative) return;
  if (!attempt.caughtUp.has(agentId) || attempt.layoutMarked.has(agentId)) return;
  attempt.layoutMarked.add(agentId);
  emit("amble.connect.content_layout_ready", {
    attempt: String(attempt.id),
    chat: chatOrdinal(attempt, agentId),
  });
}

/** The agent-scoped form of {@link markFirstContentLayout} for a mounted stream viewport. */
export function markFirstContentLayoutForAgent(
  agentId: string,
  hasContent: boolean,
  authoritative: boolean,
): void {
  const attempt = currentAttemptForAgent(agentId);
  if (!attempt || !hasContent || !authoritative) return;
  if (attempt.layoutMarked.has(agentId)) return;
  attempt.layoutMarked.add(agentId);
  emit("amble.connect.content_layout_ready", {
    attempt: String(attempt.id),
    chat: chatOrdinal(attempt, agentId),
  });
}
