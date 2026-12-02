import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { CommandOptions } from "../output/index.js";

export interface InteractiveOptions extends CommandOptions {
  cwd?: string;
  workspace?: string;
  provider?: string;
  model?: string;
  thinking?: string;
  mode?: string;
  resume?: string;
  continue?: boolean;
  all?: boolean;
  pickSession?: boolean;
}

export type InteractiveClient = Pick<
  DaemonClient,
  | "fetchAgents"
  | "fetchAgent"
  | "fetchAgentTimeline"
  | "subscribeAgentTimeline"
  | "listProjects"
  | "scheduleList"
  | "getProvidersSnapshot"
  | "listProviderModels"
  | "setAgentModel"
  | "sendAgentMessage"
  | "cancelAgent"
  | "respondToPermission"
  | "close"
>;

export interface Choice {
  value: string;
  label: string;
  hint?: string;
}

export interface TerminalView {
  title: string;
  subject?: string;
  context: string;
  status: string;
  lines: string[];
  emphasis?: string[];
  followTail?: boolean;
}

export interface InteractiveTerminal {
  show(view: TerminalView): void;
  read(): Promise<string | null>;
  choose(title: string, choices: Choice[], details?: string[]): Promise<string | null>;
  restoreDraft(text: string): void;
  close(): void;
}

export interface InteractiveDependencies {
  connect(options: InteractiveOptions): Promise<InteractiveClient>;
  create(prompt: string, options: InteractiveOptions): Promise<string>;
  send(agentId: string, prompt: string, options: InteractiveOptions): Promise<void>;
  terminal(): InteractiveTerminal;
  commandHelp(path?: string): string;
}
