// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.

export const SCREEN_LEASE_IDLE_MS = 60_000;

export interface BotScreenActor {
  kind: "bot";
  botId: string;
}
export interface UserScreenActor {
  kind: "user";
  userId: string;
}
export type ScreenLeaseActor = BotScreenActor | UserScreenActor;

/** Single-actor lease for the screen and execution surface. */
export interface ScreenLeaseState {
  revision: number;
  actor: ScreenLeaseActor | null;
  acquiredAt: number | null;
  lastActivityAt: number | null;
  /** Bots that must re-observe the screen before they may act again. */
  mustReobserve: string[];
}

export type ScreenLeaseRefusalReason =
  | "USER_CONTROL"
  | "BOT_CONTROL"
  | "REOBSERVE_REQUIRED"
  | "NOT_USER"
  | "NOT_ACTOR"
  | "INVALID_INPUT";

export class ScreenLeaseError extends Error {
  constructor(
    readonly reason: ScreenLeaseRefusalReason,
    message: string = reason,
  ) {
    super(message);
    this.name = "ScreenLeaseError";
  }
}

function assertId(value: string, label: string): void {
  if (typeof value !== "string" || value.length === 0) {
    throw new ScreenLeaseError("INVALID_INPUT", `${label} must be a non-empty string.`);
  }
}

function assertTime(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new ScreenLeaseError("INVALID_INPUT", `${label} must be a non-negative finite number.`);
  }
}

function cloneState(state: ScreenLeaseState): ScreenLeaseState {
  return {
    revision: state.revision,
    actor: state.actor ? { ...state.actor } : null,
    acquiredAt: state.acquiredAt,
    lastActivityAt: state.lastActivityAt,
    mustReobserve: [...state.mustReobserve],
  };
}

function addReobserve(current: readonly string[], additions: readonly string[]): string[] {
  const set = new Set(current);
  for (const botId of additions) set.add(botId);
  return [...set].sort();
}

export function createScreenLeaseState(): ScreenLeaseState {
  return {
    revision: 0,
    actor: null,
    acquiredAt: null,
    lastActivityAt: null,
    mustReobserve: [],
  };
}

/**
 * Acquire or renew the screen for a Bot. A Bot may acquire when the screen is free or already
 * held by itself. A user holding the screen refuses every Bot acquisition with USER_CONTROL.
 */
export function acquireBot(state: ScreenLeaseState, botId: string, now: number): ScreenLeaseState {
  assertId(botId, "botId");
  assertTime(now, "now");
  if (state.actor?.kind === "user") {
    throw new ScreenLeaseError("USER_CONTROL", "The user currently controls the screen.");
  }
  if (state.actor?.kind === "bot" && state.actor.botId !== botId) {
    throw new ScreenLeaseError("BOT_CONTROL", "Another Bot currently controls the screen.");
  }
  const heldBySameBot = state.actor?.kind === "bot" && state.actor.botId === botId;
  return {
    revision: state.revision + 1,
    actor: { kind: "bot", botId },
    acquiredAt: heldBySameBot ? (state.acquiredAt ?? now) : now,
    lastActivityAt: now,
    mustReobserve: [...state.mustReobserve],
  };
}

/**
 * The user takes control from any Bot or from an idle screen. Any displaced Bot is added to
 * the re-observe set, so it must observe once after the user releases before acting again.
 */
export function takeOverByUser(
  state: ScreenLeaseState,
  userId: string,
  now: number,
): ScreenLeaseState {
  assertId(userId, "userId");
  assertTime(now, "now");
  const reobserve = state.actor?.kind === "bot" ? [state.actor.botId] : [];
  const sameUser = state.actor?.kind === "user" && state.actor.userId === userId;
  return {
    revision: state.revision + 1,
    actor: { kind: "user", userId },
    acquiredAt: sameUser ? (state.acquiredAt ?? now) : now,
    lastActivityAt: now,
    mustReobserve: addReobserve(state.mustReobserve, reobserve),
  };
}

/** Hand the screen back from the user. Clears the user actor and keeps/enqueues re-observes. */
export function releaseUser(
  state: ScreenLeaseState,
  options: { reobserveBotIds?: readonly string[] } = {},
): ScreenLeaseState {
  const requested = options.reobserveBotIds ?? [];
  for (const botId of requested) assertId(botId, "reobserveBotIds");
  if (state.actor?.kind === "bot") {
    throw new ScreenLeaseError(
      "NOT_USER",
      "A Bot holds the screen; there is no user lease to release.",
    );
  }
  const mustReobserve = addReobserve(state.mustReobserve, requested);
  if (state.actor?.kind !== "user") {
    const changed = mustReobserve.length !== state.mustReobserve.length;
    return {
      ...cloneState(state),
      revision: changed ? state.revision + 1 : state.revision,
      mustReobserve,
    };
  }
  return {
    revision: state.revision + 1,
    actor: null,
    acquiredAt: null,
    lastActivityAt: null,
    mustReobserve,
  };
}

/**
 * Guard one Bot screen action. Refuses with USER_CONTROL while the user holds the screen,
 * BOT_CONTROL when another Bot holds it, and REOBSERVE_REQUIRED until the Bot has observed
 * once after a user takeover. A permitted action renews the Bot's activity timestamp.
 */
export function assertBotScreenAction(
  state: ScreenLeaseState,
  botId: string,
  now: number,
): ScreenLeaseState {
  assertId(botId, "botId");
  assertTime(now, "now");
  if (state.actor?.kind === "user") {
    throw new ScreenLeaseError("USER_CONTROL", "The user currently controls the screen.");
  }
  if (state.actor?.kind === "bot" && state.actor.botId !== botId) {
    throw new ScreenLeaseError("BOT_CONTROL", "Another Bot currently controls the screen.");
  }
  if (state.mustReobserve.includes(botId)) {
    throw new ScreenLeaseError("REOBSERVE_REQUIRED", "Observe the screen before acting again.");
  }
  if (state.actor?.kind !== "bot" || state.actor.botId !== botId) {
    throw new ScreenLeaseError("NOT_ACTOR", "The Bot does not hold the screen lease.");
  }
  return {
    revision: state.revision + 1,
    actor: { ...state.actor },
    acquiredAt: state.acquiredAt,
    lastActivityAt: now,
    mustReobserve: [...state.mustReobserve],
  };
}

/** Clear a Bot's one-time re-observe requirement after it has observed the screen. */
export function markBotReobserved(state: ScreenLeaseState, botId: string): ScreenLeaseState {
  assertId(botId, "botId");
  if (!state.mustReobserve.includes(botId)) {
    return cloneState(state);
  }
  return {
    ...cloneState(state),
    revision: state.revision + 1,
    mustReobserve: state.mustReobserve.filter((entry) => entry !== botId),
  };
}

/** Renew an active user lease, moving the idle clock forward without changing ownership. */
export function renewUser(state: ScreenLeaseState, now: number, userId?: string): ScreenLeaseState {
  assertTime(now, "now");
  if (state.actor?.kind !== "user") {
    throw new ScreenLeaseError("NOT_USER", "A user does not hold the screen lease.");
  }
  if (userId !== undefined) {
    assertId(userId, "userId");
    if (state.actor.userId !== userId) {
      throw new ScreenLeaseError("NOT_USER", "A different user holds the screen lease.");
    }
  }
  return {
    revision: state.revision + 1,
    actor: { ...state.actor },
    acquiredAt: state.acquiredAt,
    lastActivityAt: now,
    mustReobserve: [...state.mustReobserve],
  };
}

/**
 * Release an idle user lease. Once the time since last user activity reaches idleMs (60
 * seconds by default), the user actor is cleared and previously displaced Bots remain in
 * the re-observe set until each has observed and been marked.
 */
export function expireIdleUser(
  state: ScreenLeaseState,
  now: number,
  idleMs: number = SCREEN_LEASE_IDLE_MS,
): ScreenLeaseState {
  assertTime(now, "now");
  if (!Number.isFinite(idleMs) || idleMs <= 0) {
    throw new ScreenLeaseError("INVALID_INPUT", "idleMs must be a positive finite number.");
  }
  if (state.actor?.kind !== "user") {
    return cloneState(state);
  }
  const lastActivity = state.lastActivityAt ?? state.acquiredAt;
  if (lastActivity !== null && now - lastActivity < idleMs) {
    return cloneState(state);
  }
  return {
    revision: state.revision + 1,
    actor: null,
    acquiredAt: null,
    lastActivityAt: null,
    mustReobserve: [...state.mustReobserve],
  };
}
