import type { ChatShellRunResult } from "@getpaseo/protocol/chat-shell";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import { runShellCommand, type ShellRunOptions, type ShellRunResult } from "./run.js";

type RunRequest = Extract<SessionInboundMessage, { type: "agent.shell.run.request" }>;

/** Commands one connection may have running at once. */
const MAX_RUNNING = 4;

export interface ChatShellSessionOptions {
  /** Whether this connection may open a terminal right now. Read again before anything runs. */
  allowed(): boolean;
  /** The chat's folder on this computer, or null when there is no such chat. */
  resolveFolder(agentId: string): Promise<string | null>;
  emitForSource(message: SessionOutboundMessage, source?: object): void;
  run?: (options: ShellRunOptions) => Promise<ShellRunResult>;
}

const DENIED = "This device can't run commands on this computer.";

function refused(error: string): ChatShellRunResult {
  return { output: "", exitCode: null, truncated: false, timedOut: false, error };
}

/**
 * `agent.shell.run.*`: a command the person typed as `!command`. Nothing here reaches a model, and
 * nothing is written to the chat. Agents, channels and shared-chat guests send message text, which
 * is never parsed for this.
 */
export class ChatShellSession {
  private readonly running = new Set<AbortController>();
  private disposed = false;

  constructor(private readonly options: ChatShellSessionOptions) {}

  dispatch(msg: SessionInboundMessage, source?: object): Promise<void> | undefined {
    if (msg.type !== "agent.shell.run.request") return undefined;
    return this.answer(msg, source);
  }

  dispose(): void {
    this.disposed = true;
    for (const controller of this.running) controller.abort();
  }

  private async answer(msg: RunRequest, source?: object): Promise<void> {
    const result = await this.execute(msg);
    this.options.emitForSource(
      {
        type: "agent.shell.run.response",
        payload: { requestId: msg.requestId, agentId: msg.agentId, ...result },
      },
      source,
    );
  }

  private async execute(msg: RunRequest): Promise<ChatShellRunResult> {
    if (!this.options.allowed()) return refused(DENIED);
    if (this.running.size >= MAX_RUNNING) return refused("Too many commands are running.");
    // Claimed before the first await, so a burst of requests cannot pass the limit together.
    const controller = new AbortController();
    this.running.add(controller);
    try {
      const cwd = await this.options.resolveFolder(msg.agentId);
      if (!cwd) return refused("This chat has no folder on this computer.");
      // The owner may have turned the terminal off for this device while the folder was read.
      if (!this.options.allowed() || this.disposed) return refused(DENIED);
      const run = this.options.run ?? runShellCommand;
      const result = await run({ command: msg.command, cwd, signal: controller.signal });
      if (!this.options.allowed()) return refused(DENIED);
      return { ...result, error: null };
    } catch (error) {
      return refused(error instanceof Error ? error.message : "The command could not start.");
    } finally {
      this.running.delete(controller);
    }
  }
}
