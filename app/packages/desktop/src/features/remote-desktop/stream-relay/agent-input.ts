import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import type { NativeAgentInputResult } from "@getpaseo/protocol/whole-desktop";
import { nativeApprovalOpen } from "../../safety/native-approval/index.js";
import type { CaptureInputSink } from "./capture-window.js";

/**
 * Agent keys and pointer on a native screen (ADR-0165).
 *
 * It uses the same OS sink and held-input ledger as a person's session, but opens no capture session. One call
 * is one whole action: bind the screen, apply the events in order, unbind. Unbinding releases whatever is
 * still held, so a refused event, a lock or a crash part way through a drag cannot leave a button down.
 */
export interface AgentInputDependencies {
  sink: CaptureInputSink;
  resolveTarget(sourceId: string): {
    rawSourceId?: string;
    screenBounds?: { x: number; y: number; width: number; height: number };
  } | null;
  /** Lock and screen-list check, repeated before every event. */
  allowed(sourceId: string): boolean;
  /** Spacing between events; applications drop a drag or double click delivered in one burst. */
  pause?(): Promise<void>;
}

const EVENT_SPACING_MS = 12;

const unavailable = (
  reason: Extract<NativeAgentInputResult, { status: "unavailable" }>["reason"],
): NativeAgentInputResult => ({ status: "unavailable", reason });

export function createAgentInput(deps: AgentInputDependencies) {
  const pause =
    deps.pause ?? (() => new Promise<void>((resolve) => setTimeout(resolve, EVENT_SPACING_MS)));
  let busy = false;
  let sequence = 0;

  async function apply(
    sourceId: string,
    events: readonly StreamInputEvent[],
  ): Promise<NativeAgentInputResult> {
    if (busy) return unavailable("busy");
    const target = deps.resolveTarget(sourceId);
    if (!target?.screenBounds) return unavailable("no-source");
    if (!deps.allowed(sourceId)) return unavailable("locked");
    // An existing reason, so that older hosts understand the answer.
    if (nativeApprovalOpen()) return unavailable("busy");
    busy = true;
    sequence += 1;
    const sessionId = `agent-input-${sequence}`;
    let lost = false;
    try {
      const ready = await deps.sink.startSession?.(sessionId, {
        ...(target.rawSourceId !== undefined ? { rawSourceId: target.rawSourceId } : {}),
        screenBounds: target.screenBounds,
        onUnavailable: () => {
          lost = true;
        },
      });
      // The sink refuses a bind when the OS has not granted input (macOS Accessibility) or has no helper.
      if (ready === false) return unavailable("permission");
      for (const [index, event] of events.entries()) {
        if (index > 0) await pause();
        if (lost) return unavailable("failed");
        if (!deps.allowed(sourceId)) return unavailable("locked");
        if (nativeApprovalOpen()) return unavailable("busy");
        if (deps.sink.applyInput(sessionId, event).status !== "accepted")
          return unavailable("failed");
      }
      return { status: "applied" };
    } finally {
      deps.sink.endSession?.(sessionId);
      busy = false;
    }
  }

  return { apply };
}
