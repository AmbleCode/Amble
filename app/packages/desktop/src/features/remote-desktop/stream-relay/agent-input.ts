import { normalizeStreamText, type StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import type { AgentOverlay } from "./agent-overlay.js";
import type { CaptureInputSink } from "./capture-window.js";
import type { LocalInputWatch } from "./local-input-watch.js";

/**
 * Input an agent sends to one screen of this computer (ADR-0165). It binds the same OS input sink a
 * viewer uses, so held keys and buttons share one ledger, but it opens no capture session.
 *
 * The daemon owns approval, frames and limits. This module refuses what only the computer can see:
 *
 * - a person using it, at its own keyboard and mouse or through a viewer. The agent starts only
 *   after a quiet spell, and any real input after it has started takes the screen back until the
 *   Owner hands it back;
 * - a locked desktop (whatever the unattended setting says), or a screen that moved;
 * - clicks and typing on Amble's own windows, checked by the OS helper just before each event;
 * - typing while the pointer or the keyboard is on another screen.
 */

export type AgentInputReason =
  | "unavailable"
  | "not-open"
  | "no-source"
  | "no-presence"
  | "no-overlay"
  | "person"
  | "locked"
  | "moved"
  | "amble"
  | "focus"
  | "invalid";

export interface AgentInputOutcome {
  status: "ok" | "human" | "refused";
  reason?: AgentInputReason;
}

export type AgentInputOperation = "open" | "apply" | "release" | "close";

export interface AgentInputScreen {
  displayId: string;
  screenBounds: { x: number; y: number; width: number; height: number };
}

export interface AgentInputDependencies {
  sink: CaptureInputSink;
  /** A listed desktop screen with confirmed geometry, or null. */
  resolveScreen(sourceId: string): AgentInputScreen | null;
  locked(): boolean;
  /** This app's process, whose windows the helper keeps the agent out of. */
  guardPid: number;
  ambleFocused(): boolean;
  cursorDisplayId(): string | null;
  watch: LocalInputWatch;
  overlay: AgentOverlay;
  /** How long ago the OS last saw any input, for the moment watching begins. */
  idleMs(): number;
  /** A person's input took this screen from the agent. */
  onHeld(sourceId: string): void;
  /** Stop on the on-screen notice. */
  onStop(sourceId: string): void;
  /** The agent starts only after this long without a person. */
  quietMs?: number;
  /** Anything still held is released this long after the last event. */
  idleReleaseMs?: number;
  /** A session never outlives this, whatever the daemon does. */
  maxMs?: number;
  nowMs?(): number;
}

export const AGENT_INPUT_QUIET_MS = 10_000;

interface AgentSession {
  screen: AgentInputScreen;
  openedAtMs: number;
  bound: boolean;
  /** Set by the first accepted event; from then on a person's input takes the screen. */
  started: boolean;
  held: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

const refused = (reason: AgentInputReason): AgentInputOutcome => ({ status: "refused", reason });
const OK: AgentInputOutcome = { status: "ok" };

function sameScreen(a: AgentInputScreen, b: AgentInputScreen): boolean {
  return (
    a.displayId === b.displayId &&
    a.screenBounds.x === b.screenBounds.x &&
    a.screenBounds.y === b.screenBounds.y &&
    a.screenBounds.width === b.screenBounds.width &&
    a.screenBounds.height === b.screenBounds.height
  );
}

export class AgentInput {
  private readonly sessions = new Map<string, AgentSession>();
  private lastPersonAtMs = Number.NEGATIVE_INFINITY;
  private watching = false;

  constructor(private readonly deps: AgentInputDependencies) {}

  async handle(
    sourceId: string,
    operation: AgentInputOperation,
    events: readonly StreamInputEvent[] = [],
  ): Promise<AgentInputOutcome> {
    if (operation === "open") return this.open(sourceId);
    const session = this.sessions.get(sourceId);
    if (operation === "close") {
      if (session) this.drop(sourceId, session);
      return OK;
    }
    if (!session) return refused("not-open");
    if (operation === "release") {
      this.unbind(sourceId, session);
      return OK;
    }
    for (const event of events) {
      const outcome = await this.apply(sourceId, session, event);
      if (outcome.status !== "ok") {
        this.unbind(sourceId, session);
        return outcome;
      }
    }
    return OK;
  }

  /** A viewer used this computer: that is a person, and every agent session stops at once. */
  humanInput(): void {
    this.lastPersonAtMs = this.now();
    for (const [sourceId, session] of this.sessions) this.hold(sourceId, session);
  }

  close(): void {
    for (const [sourceId, session] of this.sessions) this.drop(sourceId, session);
    this.stopWatching();
    this.deps.overlay.close();
  }

  /** Real input at this computer. Sessions still waiting for quiet just keep waiting. */
  private localInput(): void {
    this.lastPersonAtMs = this.now();
    for (const [sourceId, session] of this.sessions) {
      if (session.started) this.hold(sourceId, session);
    }
  }

  private hold(sourceId: string, session: AgentSession): void {
    if (session.held) return;
    session.held = true;
    this.unbind(sourceId, session);
    this.deps.overlay.setHeld(session.screen.displayId, true);
    this.deps.onHeld(sourceId);
  }

  private async open(sourceId: string): Promise<AgentInputOutcome> {
    if (this.deps.locked()) return refused("locked");
    const screen = this.deps.resolveScreen(sourceId);
    if (!screen) return refused("no-source");
    if (!this.deps.sink.applyGuarded) return refused("unavailable");
    if (!this.watching) {
      // The OS clock also counts injected input, so this can only make the agent wait longer.
      this.lastPersonAtMs = Math.max(this.lastPersonAtMs, this.now() - this.deps.idleMs());
      this.watching = await this.deps.watch.start({
        input: () => this.localInput(),
        lost: () => this.watchLost(),
      });
      if (!this.watching) return refused("no-presence");
    }
    const previous = this.sessions.get(sourceId);
    if (previous) this.unbind(sourceId, previous);
    // Stop cuts input here at once; the daemon then ends the grants.
    const shown = await this.deps.overlay.show(screen.displayId, () => {
      this.deps.onStop(sourceId);
      this.close();
    });
    if (!shown) {
      this.sessions.delete(sourceId);
      if (this.sessions.size === 0) this.stopWatching();
      return refused("no-overlay");
    }
    this.sessions.set(sourceId, {
      screen,
      openedAtMs: this.now(),
      bound: false,
      started: false,
      held: false,
    });
    return OK;
  }

  /** Without the watcher a person could be missed, so every session ends. */
  private watchLost(): void {
    this.watching = false;
    for (const [sourceId, session] of this.sessions) this.drop(sourceId, session);
  }

  private async apply(
    sourceId: string,
    session: AgentSession,
    event: StreamInputEvent,
  ): Promise<AgentInputOutcome> {
    let checked = event;
    if (event.kind === "text") {
      const text = normalizeStreamText(event.text);
      if (text === null) return refused("invalid");
      checked = { kind: "text", text };
    }
    if (checked.kind === "pointer" && checked.space !== "normalized") return refused("invalid");
    const early = this.refusal(sourceId, session, checked);
    if (early) return early;
    const bound = await this.bind(sourceId, session);
    if (bound.status !== "ok") return bound;
    // Checked again after the await, immediately before the OS helper gets the event.
    const late = this.refusal(sourceId, session, checked);
    if (late) return late;
    session.started = true;
    const result = await this.deps.sink.applyGuarded!(sinkId(sourceId), checked);
    if (result === "amble" || result === "focus") return refused(result);
    if (session.held) return { status: "human" };
    if (result !== "accepted") return refused("unavailable");
    clearTimeout(session.timer);
    session.timer = setTimeout(
      () => this.unbind(sourceId, session),
      this.deps.idleReleaseMs ?? 2_000,
    );
    session.timer.unref?.();
    return OK;
  }

  private refusal(
    sourceId: string,
    session: AgentSession,
    event: StreamInputEvent,
  ): AgentInputOutcome | null {
    if (this.sessions.get(sourceId) !== session) return refused("not-open");
    if (session.held) return { status: "human" };
    const quiet = this.deps.quietMs ?? AGENT_INPUT_QUIET_MS;
    if (!session.started && this.now() - this.lastPersonAtMs < quiet) return refused("person");
    if (this.deps.locked()) return refused("locked");
    const screen = this.deps.resolveScreen(sourceId);
    if (!screen) return refused("no-source");
    if (!sameScreen(screen, session.screen)) return refused("moved");
    // The keyboard is shared by the whole computer. A key going up is always let through.
    const typing = event.kind === "text" || (event.kind === "key" && event.down !== false);
    if (typing) {
      if (this.deps.ambleFocused()) return refused("amble");
      if (this.deps.cursorDisplayId() !== screen.displayId) return refused("focus");
    }
    return null;
  }

  private async bind(sourceId: string, session: AgentSession): Promise<AgentInputOutcome> {
    if (this.now() - session.openedAtMs >= (this.deps.maxMs ?? 10 * 60_000)) {
      this.drop(sourceId, session);
      return refused("not-open");
    }
    if (session.bound) return OK;
    const bound = await this.deps.sink.startSession?.(sinkId(sourceId), {
      screenBounds: session.screen.screenBounds,
      guardPid: this.deps.guardPid,
      onUnavailable: () => {
        session.bound = false;
      },
    });
    if (bound === false) return refused("unavailable");
    session.bound = true;
    return OK;
  }

  /** Unbinding releases every key and button this session still holds. */
  private unbind(sourceId: string, session: AgentSession): void {
    clearTimeout(session.timer);
    if (!session.bound) return;
    session.bound = false;
    this.deps.sink.endSession?.(sinkId(sourceId));
  }

  private drop(sourceId: string, session: AgentSession): void {
    this.unbind(sourceId, session);
    if (this.sessions.get(sourceId) !== session) return;
    this.sessions.delete(sourceId);
    this.deps.overlay.hide(session.screen.displayId);
    if (this.sessions.size === 0) this.stopWatching();
  }

  private stopWatching(): void {
    this.watching = false;
    this.deps.watch.stop();
  }

  private now(): number {
    return (this.deps.nowMs ?? Date.now)();
  }
}

function sinkId(sourceId: string): string {
  return `agent-input:${sourceId}`;
}
