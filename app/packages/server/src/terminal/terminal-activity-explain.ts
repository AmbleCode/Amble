import type { TerminalActivity } from "@getpaseo/protocol/terminal-activity";
import type { DetectionExplain } from "./agent-detection/manifest-engine.js";

export type TerminalActivitySource = "hook" | "screen" | "manual" | "none";

export interface ExplainedForegroundProcess {
  pid: number;
  name: string;
  commandLine: string | null;
}

export interface TerminalActivityExplain {
  terminalId: string;
  name: string;
  cwd: string;
  workspaceId: string;
  activity: TerminalActivity | null;
  activitySource: TerminalActivitySource;
  hookActivityAuthority: boolean;
  screenActivitySource: boolean;
  detectedAgent: string | null;
  foregroundProcess: ExplainedForegroundProcess | null;
  detection: DetectionExplain | null;
}
