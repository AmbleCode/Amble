import { normalizeStreamText, type StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import type { CaptureInputSink } from "./capture-window.js";

/**
 * Input an agent sends to one screen of this computer (ADR-0165). It binds the same OS input sink a
 * viewer uses, so held keys and buttons share one ledger, but it opens no capture session.
 *
 * The daemon owns approval, frames and limits. This module refuses what only the computer can see:
 * a locked desktop (whatever the unattended setting says), a screen that moved, an Amble window on
 * the screen, and keyboard input that could land somewhere else.
 */

export type AgentInputReason =
  | "unavailable"
  | "not-open"
  | "no-source"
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
  /** True when any visible Amble window touches that display, approval prompts included. */
  ambleOnDisplay(displayId: string): boolean;
  ambleFocused(): boolean;
  cursorDisplayId(): string | null;
  /** A person's input took this screen from the agent. */
  onHeld(sourceId: string): void;
  /** Anything still held is released this long after the last event. */
  idleReleaseMs?: number;
  /** A session never outlives this, whatever the daemon does. */
  maxMs?: number;
  nowMs?(): number;
}

interface AgentSession {
  screen: AgentInputScreen;
  openedAtMs: number;
  bound: boolean;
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

  constructor(private readonly deps: AgentInputDependencies) {}

  async handle(
    sourceId: string,
    operation: AgentInputOperation,
    events: readonly StreamInputEvent[] = [],
  ): Promise<AgentInputOutcome> {
    if (operation === "open") return this.open(sourceId);
    const session = this.sessions.get(sourceId);
    if (operation === "close") {
      if (session) this.unbind(sourceId, session);
      this.sessions.delete(sourceId);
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

  /** A viewer used this computer: every agent session stops until its Owner hands it back. */
  humanInput(): void {
    for (const [sourceId, session] of this.sessions) {
      if (session.held) continue;
      session.held = true;
      this.unbind(sourceId, session);
      this.deps.onHeld(sourceId);
    }
  }

  close(): void {
    for (const [sourceId, session] of this.sessions) this.unbind(sourceId, session);
    this.sessions.clear();
  }

  private open(sourceId: string): AgentInputOutcome {
    if (this.deps.locked()) return refused("locked");
    const screen = this.deps.resolveScreen(sourceId);
    if (!screen) return refused("no-source");
    if (this.deps.ambleOnDisplay(screen.displayId)) return refused("amble");
    const previous = this.sessions.get(sourceId);
    if (previous) this.unbind(sourceId, previous);
    this.sessions.set(sourceId, { screen, openedAtMs: this.now(), bound: false, held: false });
    return OK;
  }

  private async apply(
    sourceId: string,
    session: AgentSession,
    event: StreamInputEvent,
  ): Promise<AgentInputOutcome> {
    const bound = await this.bind(sourceId, session);
    if (bound.status !== "ok") return bound;
    // Everything is checked after the await, immediately before the OS sees the event.
    const refusal = this.refusal(sourceId, session, event);
    if (refusal) return refusal;
    let checked = event;
    if (event.kind === "text") {
      const text = normalizeStreamText(event.text);
      if (text === null) return refused("invalid");
      checked = { kind: "text", text };
    }
    if (checked.kind === "pointer" && checked.space !== "normalized") return refused("invalid");
    const applied = this.deps.sink.applyInput(sinkId(sourceId), checked);
    if (applied.status !== "accepted") return refused("unavailable");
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
    if (this.deps.locked()) return refused("locked");
    const screen = this.deps.resolveScreen(sourceId);
    if (!screen) return refused("no-source");
    if (!sameScreen(screen, session.screen)) return refused("moved");
    if (this.deps.ambleOnDisplay(screen.displayId)) return refused("amble");
    // The keyboard is shared by the whole computer, so it is only used while the pointer is still on
    // this screen and no Amble window has focus. A key going up is always let through.
    const typing = event.kind === "text" || (event.kind === "key" && event.down !== false);
    if (typing) {
      if (this.deps.ambleFocused()) return refused("amble");
      if (this.deps.cursorDisplayId() !== screen.displayId) return refused("focus");
    }
    return null;
  }

  private async bind(sourceId: string, session: AgentSession): Promise<AgentInputOutcome> {
    if (this.now() - session.openedAtMs >= (this.deps.maxMs ?? 10 * 60_000)) {
      this.unbind(sourceId, session);
      this.sessions.delete(sourceId);
      return refused("not-open");
    }
    if (session.bound) return OK;
    const bound = await this.deps.sink.startSession?.(sinkId(sourceId), {
      screenBounds: session.screen.screenBounds,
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

  private now(): number {
    return (this.deps.nowMs ?? Date.now)();
  }
}

function sinkId(sourceId: string): string {
  return `agent-input:${sourceId}`;
}
