import type { StreamInputOutcome } from "@getpaseo/protocol/remote-desktop";
import type { GuardedInputResult } from "./capture-window.js";

/**
 * Pairs each agent input event with the helper's answer (ADR-0165). The helpers print
 * `passed <session>` or `refused <amble|focus> <session>` for a guarded session. No answer in time
 * counts as failed, so a silent helper stops the agent.
 */
export class GuardedReplies {
  private readonly pending = new Map<string, (result: GuardedInputResult) => void>();

  constructor(private readonly timeoutMs = 8_000) {}

  /** `send` writes to the helper and reports whether anything was actually written. */
  run(
    sessionId: string,
    send: () => { outcome: StreamInputOutcome; written: boolean },
  ): Promise<GuardedInputResult> {
    if (this.pending.has(sessionId)) return Promise.resolve("failed");
    let answer!: (result: GuardedInputResult) => void;
    const reply = new Promise<GuardedInputResult>((resolve) => {
      answer = resolve;
    });
    const timer = setTimeout(() => settle("failed"), this.timeoutMs);
    timer.unref?.();
    const settle = (result: GuardedInputResult) => {
      clearTimeout(timer);
      this.pending.delete(sessionId);
      answer(result);
    };
    this.pending.set(sessionId, settle);
    const { outcome, written } = send();
    if (outcome.status !== "accepted") settle("failed");
    else if (!written) settle("accepted");
    return reply;
  }

  /** True when the line was one of the guarded answers. */
  read(line: string): boolean {
    const match = /^(?:(passed)|refused (amble|focus)) (.+)$/.exec(line);
    if (!match) return false;
    this.pending.get(match[3]!)?.(match[1] ? "accepted" : (match[2] as "amble" | "focus"));
    return true;
  }

  failAll(): void {
    for (const settle of this.pending.values()) settle("failed");
  }
}
