import { describe, expect, it, vi } from "vitest";
import type { ProcessInfo } from "./agent-process.js";
import { TerminalAgentDetector, type ScreenActivityEvent } from "./terminal-agent-detector.js";

function createDetector(overrides: {
  screen?: string;
  oscTitle?: string;
  oscProgress?: string;
  processes?: ProcessInfo[];
  rootPid?: number;
}) {
  const state = {
    screen: overrides.screen ?? "",
    oscTitle: overrides.oscTitle ?? "",
    oscProgress: overrides.oscProgress ?? "",
  };
  const events: ScreenActivityEvent[] = [];
  const cachedProcesses = overrides.processes ?? [];
  const detector = new TerminalAgentDetector({
    getPid: () => overrides.rootPid ?? 100,
    getScreen: () => state.screen,
    getOscTitle: () => state.oscTitle,
    getOscProgress: () => state.oscProgress,
    onScreenActivity: (event) => events.push(event),
    processSource: { snapshot: async () => cachedProcesses },
    pollIntervalMs: 60_000,
    screenDebounceMs: 60_000,
    initialPollDelayMs: 60_000,
  });
  return { detector, state, events };
}

const GROK_PROCESSES: ProcessInfo[] = [
  { pid: 100, ppid: 1, pgid: 100, tpgid: 101, name: "zsh", commandLine: "/bin/zsh" },
  { pid: 101, ppid: 100, pgid: 101, tpgid: 101, name: "grok", commandLine: "grok" },
];

describe("TerminalAgentDetector", () => {
  it("maps screen working, blocked and idle states to terminal activity", async () => {
    const { detector, state, events } = createDetector({ processes: GROK_PROCESSES });
    await detector.pollProcess();
    expect(detector.getDetectedAgent()).toBe("grok");
    expect(events.at(-1)).toMatchObject({ state: "idle", reason: "screen" });

    state.screen = "⠧ Waiting on subagent 2.8s [stop]";
    detector.evaluateForTest();
    expect(events.at(-1)).toMatchObject({ state: "working", reason: "screen" });
    expect(events.at(-1)?.explain?.matchedRule?.id).toBe("spinner_status_working");

    state.screen = "";
    state.oscTitle = "⚠ Action Required - grok";
    detector.evaluateForTest();
    expect(events.at(-1)).toMatchObject({ state: "attention", reason: "screen" });

    state.oscTitle = "grok";
    detector.evaluateForTest();
    expect(events.at(-1)).toMatchObject({ state: "idle", reason: "screen" });
    detector.dispose();
  });

  it("skips state updates for viewer menus", async () => {
    const { detector, state, events } = createDetector({
      processes: [
        { pid: 100, ppid: 1, pgid: 100, tpgid: 101, name: "zsh", commandLine: "/bin/zsh" },
        {
          pid: 101,
          ppid: 100,
          pgid: 101,
          tpgid: 101,
          name: "muse",
          commandLine: "muse",
        },
      ],
    });
    await detector.pollProcess();
    const count = events.length;
    state.screen = "enter confirm\nesc go back";
    detector.evaluateForTest();
    expect(events).toHaveLength(count);
    detector.dispose();
  });

  it("notifies when an agent exits and when another agent takes over", async () => {
    const snapshot: ProcessInfo[] = [...GROK_PROCESSES];
    const events: ScreenActivityEvent[] = [];
    const detector = new TerminalAgentDetector({
      getPid: () => 100,
      getScreen: () => "",
      getOscTitle: () => "grok",
      getOscProgress: () => "",
      onScreenActivity: (event) => events.push(event),
      processSource: { snapshot: async () => snapshot },
      pollIntervalMs: 60_000,
      screenDebounceMs: 60_000,
      initialPollDelayMs: 60_000,
    });
    await detector.pollProcess();
    snapshot.pop();
    await detector.pollProcess();
    expect(events.at(-1)).toMatchObject({ state: null, reason: "agent-cleared" });
    detector.dispose();
  });

  it("returns a live explain snapshot", async () => {
    const { detector } = createDetector({
      processes: GROK_PROCESSES,
      oscTitle: "⚠ Action Required - grok",
    });
    await detector.pollProcess();
    const explain = detector.explainLive();
    expect(explain.agent).toBe("grok");
    expect(explain.foregroundProcess?.pid).toBe(101);
    expect(explain.detection?.state).toBe("blocked");
    detector.dispose();
  });

  it("reports the process source unchanged when no agent is present", async () => {
    const { detector, events } = createDetector({ processes: [] });
    await detector.pollProcess();
    expect(detector.getDetectedAgent()).toBeNull();
    expect(events).toEqual([]);
    expect(detector.explainLive().detection).toBeNull();
    detector.dispose();
  });

  it("keeps polling failures harmless", async () => {
    const detector = new TerminalAgentDetector({
      getPid: () => 100,
      getScreen: () => "",
      getOscTitle: () => "",
      getOscProgress: () => "",
      onScreenActivity: vi.fn(),
      processSource: { snapshot: async () => Promise.reject(new Error("no ps")) },
    });
    await expect(detector.pollProcess()).resolves.toBeUndefined();
    detector.dispose();
  });
});
