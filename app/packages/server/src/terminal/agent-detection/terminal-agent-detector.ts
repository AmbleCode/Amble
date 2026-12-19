// Adapted from Herdr v0.9.5 src/detect/mod.rs live tail polling
// (Apache-2.0, see ./herdr/NOTICE.md). Modified by Amble Contributors.
import type { DetectedAgentId } from "./agents.js";
import { agentIdFromCommandLine } from "./agents.js";
import {
  defaultProcessSnapshotSource,
  findForegroundAgent,
  type ForegroundAgentMatch,
  type ProcessInfo,
  type ProcessSnapshotSource,
} from "./agent-process.js";
import {
  explainAgentWithOsc,
  type DetectionExplain,
  type DetectionInput,
} from "./manifest-engine.js";

export type ScreenActivityState = "working" | "idle" | "attention";

export interface ScreenActivityEvent {
  state: ScreenActivityState | null;
  agent: DetectedAgentId | null;
  explain: DetectionExplain | null;
  reason: "screen" | "agent-changed" | "agent-cleared";
  foregroundProcess: ProcessInfo | null;
}

export interface TerminalAgentDetectionExplain {
  agent: DetectedAgentId | null;
  foregroundProcess: ProcessInfo | null;
  detection: DetectionExplain | null;
}

export interface TerminalAgentDetectorOptions {
  getPid(): number;
  getScreen(): string;
  getOscTitle(): string;
  getOscProgress(): string;
  onScreenActivity(event: ScreenActivityEvent): void;
  initialCommand?: string | null;
  processSource?: ProcessSnapshotSource;
  pollIntervalMs?: number;
  screenDebounceMs?: number;
  initialPollDelayMs?: number;
}

const DEFAULT_POLL_INTERVAL_MS = 4_000;
const DEFAULT_SCREEN_DEBOUNCE_MS = 120;
const DEFAULT_INITIAL_POLL_DELAY_MS = 2_000;

export class TerminalAgentDetector {
  private readonly processSource: ProcessSnapshotSource;
  private readonly pollIntervalMs: number;
  private readonly screenDebounceMs: number;
  private readonly initialPollDelayMs: number;
  private agent: DetectedAgentId | null = null;
  private foregroundProcess: ProcessInfo | null = null;
  private lastScreenState: ScreenActivityState | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private initialPollTimer: ReturnType<typeof setTimeout> | null = null;
  private screenTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private polling = false;
  private lastPollAt: number;
  private readonly options: TerminalAgentDetectorOptions;

  constructor(options: TerminalAgentDetectorOptions) {
    this.options = options;
    this.processSource = options.processSource ?? defaultProcessSnapshotSource();
    this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
    this.screenDebounceMs = options.screenDebounceMs ?? DEFAULT_SCREEN_DEBOUNCE_MS;
    this.initialPollDelayMs = options.initialPollDelayMs ?? DEFAULT_INITIAL_POLL_DELAY_MS;
    this.lastPollAt = Date.now();
  }

  start(): void {
    if (this.disposed || this.pollTimer || this.initialPollTimer) return;
    if (this.agent === null && this.options.initialCommand) {
      const hintedAgent = agentIdFromCommandLine("", this.options.initialCommand);
      if (hintedAgent) {
        const command = this.options.initialCommand;
        this.applyForegroundMatch({
          agent: hintedAgent,
          process: {
            pid: this.options.getPid(),
            ppid: 0,
            pgid: 0,
            tpgid: 0,
            name: command.split(/\s+/)[0] ?? command,
            commandLine: command,
          },
        });
      }
    }
    this.initialPollTimer = setTimeout(() => {
      this.initialPollTimer = null;
      void this.pollProcess();
    }, this.initialPollDelayMs);
    this.unrefTimer(this.initialPollTimer);
    this.pollTimer = setInterval(() => {
      void this.pollProcess();
    }, this.pollIntervalMs);
    this.unrefTimer(this.pollTimer);
  }

  notifyScreenChanged(): void {
    if (this.disposed) return;
    if (this.screenTimer) return;
    this.screenTimer = setTimeout(() => {
      this.screenTimer = null;
      this.evaluateNow();
      if (this.agent === null && Date.now() - this.lastPollAt >= this.pollIntervalMs) {
        void this.pollProcess();
      }
    }, this.screenDebounceMs);
    this.unrefTimer(this.screenTimer);
  }

  notifyOscChanged(): void {
    this.notifyScreenChanged();
  }

  async pollProcess(): Promise<void> {
    if (this.disposed || this.polling) return;
    this.polling = true;
    this.lastPollAt = Date.now();
    try {
      const pid = this.options.getPid();
      if (!Number.isInteger(pid) || pid <= 0) {
        this.applyForegroundMatch(null);
        return;
      }
      const processes = await this.processSource.snapshot();
      if (this.disposed) return;
      if (this.options.getPid() !== pid) return;
      const match = findForegroundAgent(processes, pid);
      this.applyForegroundMatch(match);
    } catch {
      // Process inspection is a best-effort fallback; hooks and the rest of the
      // terminal remain unaffected when the platform query fails.
    } finally {
      this.polling = false;
    }
  }

  explainLive(): TerminalAgentDetectionExplain {
    const detection =
      this.agent === null ? null : explainAgentWithOsc(this.agent, this.readDetectionInput());
    return {
      agent: this.agent,
      foregroundProcess: this.foregroundProcess,
      detection,
    };
  }

  getDetectedAgent(): DetectedAgentId | null {
    return this.agent;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.initialPollTimer) {
      clearTimeout(this.initialPollTimer);
      this.initialPollTimer = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.screenTimer) {
      clearTimeout(this.screenTimer);
      this.screenTimer = null;
    }
  }

  /** Test seam: apply a known foreground match without querying the OS. */
  applyForegroundMatchForTest(match: ForegroundAgentMatch | null): void {
    this.applyForegroundMatch(match);
  }

  evaluateForTest(): void {
    this.evaluateNow();
  }

  private applyForegroundMatch(match: ForegroundAgentMatch | null): void {
    const previousAgent = this.agent;
    const nextAgent = match?.agent ?? null;
    this.foregroundProcess = match?.process ?? null;

    if (previousAgent !== nextAgent) {
      this.agent = nextAgent;
      this.lastScreenState = null;
      if (previousAgent !== null && nextAgent !== null) {
        this.emit({
          state: null,
          agent: previousAgent,
          explain: null,
          reason: "agent-changed",
          foregroundProcess: this.foregroundProcess,
        });
      } else if (previousAgent !== null) {
        this.emit({
          state: null,
          agent: previousAgent,
          explain: null,
          reason: "agent-cleared",
          foregroundProcess: null,
        });
      }
    }

    if (nextAgent !== null) {
      this.evaluateNow();
    }
  }

  private evaluateNow(): void {
    if (this.disposed) return;
    const agent = this.agent;
    if (agent === null) return;
    const explain = explainAgentWithOsc(agent, this.readDetectionInput());
    if (explain.skipStateUpdate) return;
    const nextState = explainStateToScreenState(explain.state);
    if (nextState === this.lastScreenState) return;
    this.lastScreenState = nextState;
    this.emit({
      state: nextState,
      agent,
      explain,
      reason: "screen",
      foregroundProcess: this.foregroundProcess,
    });
  }

  private emit(event: ScreenActivityEvent): void {
    try {
      this.options.onScreenActivity(event);
    } catch {
      // Detection is a fallback and must not break the terminal session.
    }
  }

  private readDetectionInput(): DetectionInput {
    return {
      screen: this.options.getScreen(),
      oscTitle: this.options.getOscTitle(),
      oscProgress: this.options.getOscProgress(),
    };
  }

  private unrefTimer(timer: ReturnType<typeof setTimeout> | ReturnType<typeof setInterval>): void {
    const maybeUnref = timer as unknown as { unref?: () => void };
    maybeUnref.unref?.();
  }
}

export function explainStateToScreenState(state: DetectionExplain["state"]): ScreenActivityState {
  if (state === "working") return "working";
  if (state === "blocked") return "attention";
  return "idle";
}

export { explainAgentWithOsc };
