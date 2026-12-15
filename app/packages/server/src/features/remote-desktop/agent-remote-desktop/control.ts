/**
 * Agent control of an approved screen (ADR-0165, phase two of ADR-0158).
 *
 * A control grant is an upgrade of one viewing session, approved separately by an Owner. Everything
 * the host must enforce for input lives here with no ambient dependencies: the off-by-default switch,
 * the holder (`agent`, `human` or `paused`), seen-then-act frames, the key denylist, rate and time
 * limits, and an audit trail that never contains typed text, key names, coordinates or images.
 *
 * The holder (agent or person) and taking control and handing it back follow OpenBot's computer
 * take-over (`app/src/components/computer/computer-controls.tsx`, MIT, Copyright (c) 2026
 * CopilotKit). No OpenBot code is copied; the approval, frame and refusal rules are Amble's.
 *
 * The engine enforces what only it can see: a person using the computer, a locked desktop, Amble's
 * own windows, and where the pointer and keyboard focus are. It applies to any screen.
 */

import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import type { AgentDesktopInput } from "@getpaseo/protocol/whole-desktop";
import { AGENT_MODIFIER_CODES, agentChordDenied, agentKeyCode } from "./keys.js";
import type {
  AgentCaller,
  AgentRemoteDesktopCode,
  AgentRemoteDesktopFailure,
  AgentRemoteDesktopService,
  DecidingPrincipal,
  SnapshotResult,
} from "./service.js";

export interface AgentControlLimits {
  approvalTtlMs: number;
  grantMaxMs: number;
  idleMs: number;
  /** A person must have been shown the control note this recently. */
  watcherTtlMs: number;
  frameMaxAgeMs: number;
  eventSpacingMs: number;
  textEventsPerSecond: number;
  textUnitsPerSecond: number;
  sweepMs: number;
}

export const DEFAULT_AGENT_CONTROL_LIMITS: AgentControlLimits = {
  approvalTtlMs: 120_000,
  grantMaxMs: 10 * 60_000,
  idleMs: 2 * 60_000,
  watcherTtlMs: 15_000,
  frameMaxAgeMs: 30_000,
  eventSpacingMs: 50,
  textEventsPerSecond: 10,
  textUnitsPerSecond: 2_560,
  sweepMs: 1_000,
};

export interface AgentControlScreen {
  id: string;
  width: number;
  height: number;
}

export type AgentControlHolder = "agent" | "human" | "paused";

export type AgentControlAudit =
  | {
      event: "control-requested" | "control-approved" | "control-denied";
      sessionId: string;
      agentId: string;
      screenId: string;
      byDevice?: string;
      atMs: number;
    }
  | {
      event: "control-holder";
      sessionId: string;
      holder: AgentControlHolder;
      /** Absent when the computer saw a person's input. */
      byDevice?: string;
      atMs: number;
    }
  | {
      event: "control-input";
      sessionId: string;
      kind: AgentDesktopInput["kind"];
      outcome: string;
      events: number;
      atMs: number;
    }
  | {
      event: "control-ended";
      sessionId: string;
      agentId: string;
      screenId: string;
      reason: string;
      atMs: number;
    };

export interface AgentControlDependencies {
  nowMs(): number;
  newId(): string;
  platform: string;
  /** The owner's `agentDesktopControl` switch, read live. */
  enabled(): boolean;
  /** False when the engine has no agent input path (old engine, Mac App Store, no permission). */
  inputAvailable(): boolean;
  planAllows(): boolean;
  listScreens(): readonly AgentControlScreen[];
  send(
    sourceId: string,
    operation: "open" | "apply" | "release" | "close",
    events?: StreamInputEvent[],
  ): Promise<{ status: "ok" | "human" | "refused"; reason?: string }>;
  audit(entry: AgentControlAudit): void;
  sleep?(ms: number): Promise<void>;
  limits?: Partial<AgentControlLimits>;
}

interface Frame {
  id: string;
  atMs: number;
  width: number;
  height: number;
  screenWidth: number;
  screenHeight: number;
}

interface Grant {
  sessionId: string;
  agentId: string;
  screenId: string;
  state: "pending" | "active";
  holder: AgentControlHolder;
  expiresAtMs: number;
  lastInputAtMs: number;
  relayed: boolean;
  /** Set once the agent has clicked on this screen; typing is refused until then. */
  clicked: boolean;
  busy: boolean;
  /** Bumped by every hand-over, so a running action and an old frame both become invalid. */
  epoch: number;
  frame?: Frame;
  recentText: { atMs: number; units: number }[];
}

export interface AgentControlRow {
  state: "pending" | "active";
  holder: AgentControlHolder;
  expiresAtMs: number;
}

export type AgentControlResult = { ok: true } | AgentRemoteDesktopFailure;

const fail = (
  code: AgentRemoteDesktopCode,
  extra?: Partial<AgentRemoteDesktopFailure>,
): AgentRemoteDesktopFailure => ({ ok: false, code, ...extra });

/** Engine refusal reasons an agent can act on; anything else is a plain refusal. */
function refusalCode(reason: string | undefined): AgentRemoteDesktopCode {
  switch (reason) {
    case "locked":
      return "ARD_SURFACE_LOCKED";
    case "person":
      return "ARD_PERSON_ACTIVE";
    case "amble":
      return "ARD_AMBLE_ON_SCREEN";
    case "focus":
      return "ARD_CLICK_FIRST";
    case "moved":
      return "ARD_FRAME_STALE";
    default:
      return "ARD_INPUT_REFUSED";
  }
}

export class AgentDesktopControl {
  private readonly grants = new Map<string, Grant>();
  private readonly limits: AgentControlLimits;
  private lastWatcherAtMs: number | null = null;
  private sweeper: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly sessions: Pick<
      AgentRemoteDesktopService,
      "viewSession" | "snapshot" | "checkCaller" | "endFromComputer"
    >,
    private readonly deps: AgentControlDependencies,
  ) {
    this.limits = { ...DEFAULT_AGENT_CONTROL_LIMITS, ...deps.limits };
  }

  /** An Owner client that shows the control note listed the sessions. */
  watched(): void {
    this.lastWatcherAtMs = this.deps.nowMs();
  }

  /** A screenshot that also names the picture for a later action. */
  async snapshot(
    caller: AgentCaller,
    sessionId: string,
    size?: { maxWidth?: number; maxHeight?: number },
  ): Promise<SnapshotResult & { frameId?: string }> {
    const before = this.grants.get(sessionId)?.epoch;
    const result = await this.sessions.snapshot(caller, sessionId, size);
    const grant = this.grants.get(sessionId);
    // A picture taken across a hand-over shows the screen before it, so it names nothing.
    if (!result.ok || !grant || grant.state !== "active" || grant.epoch !== before) return result;
    const screen = this.screen(grant.screenId);
    if (!screen) return result;
    grant.frame = {
      id: this.deps.newId(),
      atMs: this.deps.nowMs(),
      width: result.image.width,
      height: result.image.height,
      screenWidth: screen.width,
      screenHeight: screen.height,
    };
    return { ...result, frameId: grant.frame.id };
  }

  /** The agent asks to control the screen it is already viewing. Nothing works until approval. */
  request(
    caller: AgentCaller,
    sessionId: string,
  ): { ok: true; state: "pending" | "active"; expiresAtMs: number } | AgentRemoteDesktopFailure {
    this.sweep();
    const who = this.sessions.checkCaller(caller);
    if (who) return who;
    const session = this.sessions.viewSession(caller, sessionId);
    if ("ok" in session) return session;
    if (session.state !== "active") return fail("ARD_APPROVAL_PENDING");
    const refusal = this.liveRefusal(session.relayed, session.screenId);
    if (refusal) return refusal;
    if (!this.watcherPresent()) return fail("ARD_NO_WATCHER");
    const existing = this.grants.get(sessionId);
    if (existing) {
      return { ok: true, state: existing.state, expiresAtMs: existing.expiresAtMs };
    }
    for (const other of this.grants.values()) {
      if (other.screenId === session.screenId) return fail("ARD_CONTROL_BUSY");
    }
    const now = this.deps.nowMs();
    const grant: Grant = {
      sessionId,
      agentId: caller.agentId,
      screenId: session.screenId,
      state: "pending",
      holder: "agent",
      expiresAtMs: Math.min(now + this.limits.approvalTtlMs, session.expiresAtMs),
      lastInputAtMs: now,
      relayed: session.relayed,
      clicked: false,
      busy: false,
      epoch: 0,
      recentText: [],
    };
    this.grants.set(sessionId, grant);
    this.startSweeping();
    this.deps.audit({
      event: "control-requested",
      sessionId,
      agentId: grant.agentId,
      screenId: grant.screenId,
      atMs: now,
    });
    return { ok: true, state: "pending", expiresAtMs: grant.expiresAtMs };
  }

  /** An Owner-level principal allows or refuses control. An agent can never call this. */
  async decide(
    principal: DecidingPrincipal,
    sessionId: string,
    decision: "approve" | "deny",
  ): Promise<AgentControlResult> {
    if (!principal.ownerLevel) return fail("ARD_NOT_OWNER");
    this.sweep();
    const grant = this.grants.get(sessionId);
    if (!grant) return fail("ARD_CONTROL_ENDED");
    if (grant.state !== "pending") return fail("ARD_CONTROL_ENDED");
    const now = this.deps.nowMs();
    if (decision === "deny") {
      this.deps.audit({
        event: "control-denied",
        sessionId,
        agentId: grant.agentId,
        screenId: grant.screenId,
        byDevice: principal.deviceId,
        atMs: now,
      });
      this.end(grant, "denied");
      return { ok: true };
    }
    const relayed = grant.relayed || principal.remote === true;
    const refusal = this.liveRefusal(relayed, grant.screenId);
    if (refusal) return refusal;
    const session = this.sessions.viewSession({ agentId: grant.agentId }, sessionId);
    if ("ok" in session || session.state !== "active") return fail("ARD_CONTROL_ENDED");
    const opened = await this.deps.send(grant.screenId, "open");
    // Stop, deny or the switch may have landed while the engine was answering.
    if (this.grants.get(sessionId) !== grant || grant.state !== "pending") {
      return fail("ARD_CONTROL_ENDED");
    }
    if (opened.status !== "ok") {
      this.end(grant, "engine-refused");
      return fail(refusalCode(opened.reason));
    }
    const at = this.deps.nowMs();
    grant.state = "active";
    grant.relayed = relayed;
    grant.lastInputAtMs = at;
    grant.expiresAtMs = Math.min(at + this.limits.grantMaxMs, session.expiresAtMs);
    this.deps.audit({
      event: "control-approved",
      sessionId,
      agentId: grant.agentId,
      screenId: grant.screenId,
      byDevice: principal.deviceId,
      atMs: at,
    });
    return { ok: true };
  }

  /** Take over, Pause and Hand back on the control note. */
  async setHolder(
    principal: DecidingPrincipal,
    sessionId: string,
    holder: AgentControlHolder,
  ): Promise<AgentControlResult> {
    if (!principal.ownerLevel) return fail("ARD_NOT_OWNER");
    this.sweep();
    const grant = this.grants.get(sessionId);
    if (!grant || grant.state !== "active") return fail("ARD_CONTROL_ENDED");
    if (holder !== "agent") {
      this.changeHolder(grant, holder, principal.deviceId);
      await this.deps.send(grant.screenId, "release");
      return { ok: true };
    }
    // Handing back re-opens the engine session, which clears its own note of a person's input. If
    // the computer cannot, the person keeps the screen.
    const opened = await this.deps.send(grant.screenId, "open");
    if (this.grants.get(sessionId) !== grant) return fail("ARD_CONTROL_ENDED");
    if (opened.status !== "ok") return fail(refusalCode(opened.reason));
    this.changeHolder(grant, holder, principal.deviceId);
    return { ok: true };
  }

  /** The computer saw a person use a viewer on this screen: the agent loses it at once. */
  humanInput(screenId: string): void {
    for (const grant of this.grants.values()) {
      if (grant.screenId === screenId && grant.state === "active" && grant.holder === "agent") {
        this.changeHolder(grant, "human");
      }
    }
  }

  release(caller: AgentCaller, sessionId: string): AgentControlResult {
    const session = this.sessions.viewSession(caller, sessionId);
    if ("ok" in session) return session;
    const grant = this.grants.get(sessionId);
    if (grant) this.end(grant, "released-by-agent");
    return { ok: true };
  }

  /**
   * One action on the frame the agent saw. Refusals are never queued, and the holder is checked
   * before every single event, so Take over wins even in the middle of a drag.
   */
  async input(
    caller: AgentCaller,
    sessionId: string,
    frameId: string,
    input: AgentDesktopInput,
  ): Promise<AgentControlResult> {
    let sent = 0;
    const done = (result: AgentControlResult): AgentControlResult => {
      this.deps.audit({
        event: "control-input",
        sessionId,
        kind: input.kind,
        outcome: result.ok ? "applied" : result.code,
        events: sent,
        atMs: this.deps.nowMs(),
      });
      return result;
    };
    const grant = this.admit(caller, sessionId);
    if ("ok" in grant) return done(grant);
    const planned = this.prepare(grant, frameId, input);
    if (!Array.isArray(planned)) return done(planned);

    const epoch = grant.epoch;
    grant.busy = true;
    try {
      for (const event of planned) {
        if (sent > 0) await this.pause(this.limits.eventSpacingMs);
        const refused = await this.apply(grant, epoch, event);
        if (refused) return done(refused);
        sent += 1;
      }
      if (input.kind === "pointer" && input.action !== "move") this.takeKeyboard(grant);
      return done({ ok: true });
    } finally {
      grant.busy = false;
    }
  }

  row(sessionId: string): AgentControlRow | undefined {
    const grant = this.grants.get(sessionId);
    return grant
      ? { state: grant.state, holder: grant.holder, expiresAtMs: grant.expiresAtMs }
      : undefined;
  }

  /** The viewing session ended for any reason, so its control ends too. */
  viewEnded(sessionId: string): void {
    const grant = this.grants.get(sessionId);
    if (grant) this.end(grant, "view-ended");
  }

  /** Stop on the notice at the computer: every grant and the viewing under it ends. */
  stopFromComputer(): void {
    for (const grant of this.grants.values()) {
      this.end(grant, "stopped-at-computer");
      this.sessions.endFromComputer(grant.sessionId);
    }
  }

  revokeAll(): void {
    for (const grant of this.grants.values()) this.end(grant, "revoked");
  }

  /** Ends grants that are over: switch off, nobody watching, idle, expired or screen gone. */
  sweep(): void {
    const now = this.deps.nowMs();
    for (const grant of this.grants.values()) {
      let reason: string | null = null;
      if (!this.deps.enabled()) reason = "switch-off";
      else if (now >= grant.expiresAtMs) reason = grant.state === "pending" ? "expired" : "max";
      else if (!this.watcherPresent()) reason = "no-watcher";
      else if (grant.state === "active" && now - grant.lastInputAtMs >= this.limits.idleMs) {
        reason = "idle";
      } else if (!this.screen(grant.screenId)) reason = "screen-gone";
      if (reason) this.end(grant, reason);
    }
  }

  /** The caller's approved grant, if the agent may act on it right now. */
  private admit(caller: AgentCaller, sessionId: string): Grant | AgentRemoteDesktopFailure {
    this.sweep();
    if (!this.deps.enabled()) return fail("ARD_CONTROL_OFF");
    const session = this.sessions.viewSession(caller, sessionId);
    if ("ok" in session) return session;
    const grant = this.grants.get(sessionId);
    if (!grant) return fail("ARD_CONTROL_NOT_APPROVED");
    if (grant.state === "pending") return fail("ARD_CONTROL_PENDING");
    const who = this.sessions.checkCaller(caller);
    if (who) return who;
    const refusal = this.liveRefusal(grant.relayed, grant.screenId);
    if (refusal) {
      this.end(grant, "revoked");
      return refusal;
    }
    if (grant.holder === "human") return fail("ARD_HUMAN_HAS_CONTROL");
    if (grant.holder === "paused") return fail("ARD_PAUSED");
    if (grant.busy) return fail("ARD_BUSY");
    return grant;
  }

  /** Checks the action against the frame the agent saw, then turns it into input events. */
  private prepare(
    grant: Grant,
    frameId: string,
    input: AgentDesktopInput,
  ): StreamInputEvent[] | AgentRemoteDesktopFailure {
    const frame = grant.frame;
    const screen = this.screen(grant.screenId);
    const now = this.deps.nowMs();
    if (
      !frame ||
      !screen ||
      frame.id !== frameId ||
      now - frame.atMs > this.limits.frameMaxAgeMs ||
      screen.width !== frame.screenWidth ||
      screen.height !== frame.screenHeight
    ) {
      return fail("ARD_FRAME_STALE");
    }
    if ((input.kind === "type" || input.kind === "key") && !grant.clicked) {
      return fail("ARD_CLICK_FIRST");
    }
    if (input.kind === "type") {
      const wait = this.textWait(grant, input.text.length, now);
      if (wait > 0) return fail("ARD_RATE_LIMITED", { retryAfterMs: wait });
    }
    return this.plan(input, frame);
  }

  /** Sends one event, unless a person has stepped in. Returns why it was not applied. */
  private async apply(
    grant: Grant,
    epoch: number,
    event: StreamInputEvent,
  ): Promise<AgentRemoteDesktopFailure | null> {
    const interrupted = this.interrupted(grant, epoch);
    if (interrupted) return interrupted;
    const result = await this.deps.send(grant.screenId, "apply", [event]);
    if (result.status === "human") {
      if (grant.holder === "agent") this.changeHolder(grant, "human");
      return fail("ARD_HUMAN_HAS_CONTROL");
    }
    if (result.status !== "ok") {
      void this.deps.send(grant.screenId, "release");
      return fail(refusalCode(result.reason));
    }
    grant.lastInputAtMs = this.deps.nowMs();
    return null;
  }

  /** The keyboard follows the last click, so a click here takes it from every other screen. */
  private takeKeyboard(grant: Grant): void {
    grant.clicked = true;
    for (const other of this.grants.values()) {
      if (other !== grant) other.clicked = false;
    }
  }

  private end(grant: Grant, reason: string): void {
    if (this.grants.get(grant.sessionId) !== grant) return;
    this.grants.delete(grant.sessionId);
    grant.epoch += 1;
    void this.deps.send(grant.screenId, "close");
    this.deps.audit({
      event: "control-ended",
      sessionId: grant.sessionId,
      agentId: grant.agentId,
      screenId: grant.screenId,
      reason,
      atMs: this.deps.nowMs(),
    });
    if (this.grants.size === 0 && this.sweeper) {
      clearInterval(this.sweeper);
      this.sweeper = null;
    }
  }

  private changeHolder(grant: Grant, holder: AgentControlHolder, byDevice?: string): void {
    grant.holder = holder;
    grant.epoch += 1;
    delete grant.frame;
    grant.clicked = false;
    const atMs = this.deps.nowMs();
    // Time a person or a pause holds the screen is not the agent being idle.
    grant.lastInputAtMs = atMs;
    this.deps.audit({
      event: "control-holder",
      sessionId: grant.sessionId,
      holder,
      ...(byDevice ? { byDevice } : {}),
      atMs,
    });
  }

  private interrupted(grant: Grant, epoch: number): AgentRemoteDesktopFailure | null {
    this.sweep();
    if (this.grants.get(grant.sessionId) !== grant) return fail("ARD_CONTROL_ENDED");
    if (grant.holder === "human") return fail("ARD_HUMAN_HAS_CONTROL");
    if (grant.holder === "paused") return fail("ARD_PAUSED");
    return grant.epoch === epoch ? null : fail("ARD_FRAME_STALE");
  }

  private liveRefusal(relayed: boolean, screenId: string): AgentRemoteDesktopFailure | null {
    if (!this.deps.enabled()) return fail("ARD_CONTROL_OFF");
    if (!this.deps.inputAvailable()) return fail("ARD_NOT_AVAILABLE");
    if (relayed && !this.deps.planAllows()) return fail("ARD_PLAN_REQUIRED");
    const screen = this.screen(screenId);
    if (!screen) return fail("ARD_UNKNOWN_SCREEN");
    return null;
  }

  private screen(screenId: string): AgentControlScreen | undefined {
    return this.deps.listScreens().find((screen) => screen.id === screenId);
  }

  private watcherPresent(): boolean {
    return (
      this.lastWatcherAtMs !== null &&
      this.deps.nowMs() - this.lastWatcherAtMs <= this.limits.watcherTtlMs
    );
  }

  private textWait(grant: Grant, units: number, now: number): number {
    grant.recentText = grant.recentText.filter((entry) => now - entry.atMs < 1_000);
    const used = grant.recentText.reduce((sum, entry) => sum + entry.units, 0);
    const oldest = grant.recentText[0];
    if (
      oldest &&
      (grant.recentText.length >= this.limits.textEventsPerSecond ||
        used + units > this.limits.textUnitsPerSecond)
    ) {
      return Math.max(1, 1_000 - (now - oldest.atMs));
    }
    grant.recentText.push({ atMs: now, units });
    return 0;
  }

  /** The input events for one action, with frame pixels turned into normalized screen points. */
  private plan(
    input: AgentDesktopInput,
    frame: Frame,
  ): StreamInputEvent[] | AgentRemoteDesktopFailure {
    if (input.kind === "type") return [{ kind: "text", text: input.text }];
    if (input.kind === "key") {
      const code = agentKeyCode(input.key);
      const modifiers = [...new Set(input.modifiers ?? [])];
      if (!code || agentChordDenied(this.deps.platform, code, modifiers)) {
        return fail("ARD_KEY_REFUSED");
      }
      const held = modifiers.map((name) => ({ key: name, code: AGENT_MODIFIER_CODES[name] }));
      const main = { key: input.key, code };
      return [
        ...held.map((key) => Object.assign({ kind: "key" as const, down: true }, key)),
        { kind: "key", ...main, down: true },
        { kind: "key", ...main, down: false },
        ...held
          .toReversed()
          .map((key) => Object.assign({ kind: "key" as const, down: false }, key)),
      ];
    }
    const at = (x: number, y: number) => {
      if (x >= frame.width || y >= frame.height) return null;
      return {
        kind: "pointer" as const,
        x: Math.round(((x + 0.5) / frame.width) * 16_384),
        y: Math.round(((y + 0.5) / frame.height) * 16_384),
        space: "normalized" as const,
      };
    };
    const start = at(input.x, input.y);
    if (!start) return fail("ARD_FRAME_STALE");
    if (input.kind === "scroll") return [start, { kind: "scroll", dx: input.dx, dy: input.dy }];
    const button = input.action === "right_click" ? ("right" as const) : ("left" as const);
    const down = { ...start, button, down: true };
    const up = { ...start, button, down: false };
    switch (input.action) {
      case "move":
        return [start];
      case "click":
      case "right_click":
        return [start, down, up];
      case "double_click":
        return [start, down, up, down, up];
      case "drag": {
        if (input.toX === undefined || input.toY === undefined) return fail("ARD_FRAME_STALE");
        const end = at(input.toX, input.toY);
        const middle = at(
          Math.floor((input.x + input.toX) / 2),
          Math.floor((input.y + input.toY) / 2),
        );
        if (!end || !middle) return fail("ARD_FRAME_STALE");
        return [start, down, middle, end, { ...end, button, down: false }];
      }
    }
  }

  private pause(ms: number): Promise<void> {
    return this.deps.sleep?.(ms) ?? new Promise((resolve) => setTimeout(resolve, ms));
  }

  private startSweeping(): void {
    if (this.sweeper) return;
    this.sweeper = setInterval(() => this.sweep(), this.limits.sweepMs);
    this.sweeper.unref?.();
  }
}
