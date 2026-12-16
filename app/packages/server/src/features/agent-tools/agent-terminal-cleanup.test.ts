import { describe, expect, test, vi } from "vitest";
import {
  AgentTerminalTracker,
  type AgentTerminalDisposalManager,
  type TrackedAgentTerminal,
} from "./agent-terminal-cleanup.js";

function createFakeTerminal(id: string): {
  terminal: TrackedAgentTerminal & { kill: ReturnType<typeof vi.fn> };
  emitExit: () => void;
} {
  let exitListener: (() => void) | null = null;
  const unsubscribe = vi.fn(() => {
    exitListener = null;
  });
  return {
    terminal: {
      id,
      kill: vi.fn(),
      onExit: (listener) => {
        exitListener = listener;
        return unsubscribe;
      },
    },
    emitExit: () => {
      exitListener?.();
    },
  };
}

describe("AgentTerminalTracker", () => {
  test("tracks terminals per agent and disposes only the ended agent's terminals via killTerminalAndWait", async () => {
    const tracker = new AgentTerminalTracker();
    const t1 = createFakeTerminal("term-1");
    const t2 = createFakeTerminal("term-2");
    const t3 = createFakeTerminal("term-other");

    tracker.track("agent-a", t1.terminal);
    tracker.track("agent-a", t2.terminal);
    tracker.track("agent-b", t3.terminal);

    expect(tracker.listForAgent("agent-a")).toEqual(["term-1", "term-2"]);
    expect(tracker.listForAgent("agent-b")).toEqual(["term-other"]);

    const killTerminalAndWait = vi.fn().mockResolvedValue(undefined);
    const manager: AgentTerminalDisposalManager = {
      getTerminal: (id) => [t1.terminal, t2.terminal, t3.terminal].find((entry) => entry.id === id),
      killTerminalAndWait,
    };

    await tracker.disposeForAgent("agent-a", manager);

    expect(killTerminalAndWait).toHaveBeenCalledTimes(2);
    expect(killTerminalAndWait).toHaveBeenCalledWith("term-1");
    expect(killTerminalAndWait).toHaveBeenCalledWith("term-2");
    expect(tracker.listForAgent("agent-a")).toEqual([]);
    expect(tracker.listForAgent("agent-b")).toEqual(["term-other"]);
  });

  test("untracks automatically when a tracked terminal exits", async () => {
    const tracker = new AgentTerminalTracker();
    const t1 = createFakeTerminal("term-1");
    tracker.track("agent-a", t1.terminal);

    t1.emitExit();
    expect(tracker.listForAgent("agent-a")).toEqual([]);

    const killTerminalAndWait = vi.fn().mockResolvedValue(undefined);
    await tracker.disposeForAgent("agent-a", {
      getTerminal: () => t1.terminal,
      killTerminalAndWait,
    });
    expect(killTerminalAndWait).not.toHaveBeenCalled();
  });

  test("falls back to terminal.kill() when killTerminalAndWait is unavailable", async () => {
    const tracker = new AgentTerminalTracker();
    const t1 = createFakeTerminal("term-1");
    tracker.track("agent-a", t1.terminal);

    await tracker.disposeForAgent("agent-a", {
      getTerminal: (id) => (id === "term-1" ? t1.terminal : undefined),
    });

    expect(t1.terminal.kill).toHaveBeenCalledTimes(1);
    expect(tracker.listForAgent("agent-a")).toEqual([]);
  });
});
