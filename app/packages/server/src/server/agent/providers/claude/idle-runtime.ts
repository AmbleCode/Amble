import type { Query } from "@anthropic-ai/claude-agent-sdk";
import fs from "node:fs";

type Safety = "safe" | "busy" | "unknown";
function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Runtime observations, deliberately independent of presentation's filtered task table. */
export class ClaudeIdleRuntimeState {
  pendingOperations = 0;
  latestTranscriptUuid: string | null = null;
  private state: unknown;
  private background: unknown;
  private crons: unknown;
  private goal: unknown = null;
  private incomplete = false;
  private readonly tasks = new Map<string, unknown>();
  private readonly tools = new Set<string>();
  private readonly commands = new Set<string>();
  private readonly hooks = new Set<string>();

  observePrompt(text: string): void {
    // /goal is a native command, not a tool. Wait for its actual level signal.
    if (/^\s*\/goal\b/.test(text)) this.goal = undefined;
  }

  observeMessage(value: unknown): void {
    const message = record(value);
    if (!message) {
      this.incomplete = true;
      return;
    }
    if (message.type === "assistant" && !message.parent_tool_use_id) {
      this.latestTranscriptUuid = typeof message.uuid === "string" ? message.uuid : null;
      this.state = undefined;
    }
    if (message.type === "active_goal") this.goal = message.value;
    if (message.type === "command_lifecycle") this.observeCommandMessage(message);
    if (message.type === "system") this.observeSystemMessage(message);
    this.observeContentBlocks(message);
  }

  private observeCommandMessage(message: Record<string, unknown>): void {
    if (typeof message.command_uuid !== "string") this.incomplete = true;
    else if (["completed", "cancelled"].includes(String(message.state))) {
      this.commands.delete(message.command_uuid);
    } else if (["queued", "started"].includes(String(message.state))) {
      this.commands.add(message.command_uuid);
    } else this.incomplete = true;
  }

  private observeSystemMessage(message: Record<string, unknown>): void {
    if (["hook_started", "hook_progress", "hook_response"].includes(String(message.subtype))) {
      if (typeof message.hook_id !== "string") this.incomplete = true;
      else if (message.subtype !== "hook_response") this.hooks.add(message.hook_id);
      else if (["success", "error", "cancelled"].includes(String(message.outcome)))
        this.hooks.delete(message.hook_id);
      else this.incomplete = true;
    }
    if (message.subtype === "session_state_changed") this.state = message.state;
    if (message.subtype === "background_tasks_changed") this.background = message.tasks;
    if (
      ["task_started", "task_updated", "task_notification", "task_progress"].includes(
        String(message.subtype),
      )
    ) {
      if (typeof message.task_id !== "string") this.incomplete = true;
      else {
        const status =
          message.subtype === "task_started" || message.subtype === "task_progress"
            ? "running"
            : (record(message.patch)?.status ?? message.status);
        // Usage-only patches must not erase the last known lifecycle.
        if (status !== undefined) this.tasks.set(message.task_id, status);
        else if (!this.tasks.has(message.task_id)) this.incomplete = true;
      }
    }
  }

  private observeContentBlocks(message: Record<string, unknown>): void {
    const content = record(message.message)?.content;
    if (Array.isArray(content))
      for (const contentBlock of content) {
        const block = record(contentBlock);
        if (block?.type === "tool_use") {
          if (["CronCreate", "CronDelete", "ScheduleWakeup"].includes(String(block.name)))
            this.crons = undefined;
          if (typeof block.id === "string") this.tools.add(block.id);
          else this.incomplete = true;
        }
        if (block?.type === "tool_result") {
          if (typeof block.tool_use_id === "string") this.tools.delete(block.tool_use_id);
          else this.incomplete = true;
        }
      }
  }

  observeHook(value: unknown): void {
    const input = record(value);
    if (!input) {
      this.incomplete = true;
      return;
    }
    if (input.hook_event_name === "Stop" && !input.agent_id) {
      // Both fields are required: older CLIs omit them, which is not an empty snapshot.
      this.background = input.background_tasks;
      this.crons = input.session_crons;
      if (typeof input.stop_hook_active !== "boolean") this.incomplete = true;
      if (input.stop_hook_active === true) this.goal = undefined;
    }
    if (
      ["PreToolUse", "PostToolUse", "PostToolUseFailure"].includes(String(input.hook_event_name))
    ) {
      if (typeof input.tool_use_id !== "string") {
        this.incomplete = true;
        return;
      }
      if (input.hook_event_name === "PreToolUse") {
        this.tools.add(input.tool_use_id);
        if (["CronCreate", "CronDelete", "ScheduleWakeup"].includes(String(input.tool_name)))
          this.crons = undefined;
      } else this.tools.delete(input.tool_use_id);
    }
  }

  safety(): Safety {
    if (this.pendingOperations || this.tools.size || this.commands.size || this.hooks.size)
      return "busy";
    if (
      [...this.tasks.values()].some(
        (status) => !["completed", "failed", "killed", "stopped"].includes(String(status)),
      )
    )
      return "busy";
    if (
      (Array.isArray(this.background) && this.background.length) ||
      (Array.isArray(this.crons) && this.crons.length) ||
      record(this.goal)
    )
      return "busy";
    if (this.state === "running" || this.state === "requires_action") return "busy";
    if (
      this.incomplete ||
      this.state !== "idle" ||
      !Array.isArray(this.background) ||
      !Array.isArray(this.crons) ||
      this.goal !== null
    )
      return "unknown";
    return "safe";
  }
}

/** Bounded, read-only persistence check. Partial, stale or unreadable writes retain ownership. */
export function hasClaudeIdleRuntimeTranscript(
  file: string,
  sessionId: string,
  latestUuid: string | null,
): boolean {
  if (!latestUuid) return false;
  let descriptor: number | undefined;
  try {
    descriptor = fs.openSync(file, "r");
    const stat = fs.fstatSync(descriptor);
    if (!stat.isFile() || stat.size === 0) return false;
    const start = Math.max(0, stat.size - 1024 * 1024);
    const buffer = Buffer.alloc(stat.size - start);
    if (fs.readSync(descriptor, buffer, 0, buffer.length, start) !== buffer.length) return false;
    let contents = buffer.toString("utf8");
    if (!contents.endsWith("\n")) return false;
    if (start) contents = contents.slice(contents.indexOf("\n") + 1);
    let found = false;
    for (const line of contents.split("\n")) {
      if (!line.trim()) continue;
      const entry = record(JSON.parse(line));
      if (!entry) return false;
      if (entry.uuid === latestUuid && entry.sessionId === sessionId && !entry.isSidechain)
        found = true;
    }
    return found;
  } catch {
    return false;
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor);
  }
}

/** Count SDK control calls without counting the permanently waiting output/input streams. */
export function observeClaudeQueryOperations(query: Query, state: ClaudeIdleRuntimeState): Query {
  return new Proxy(query, {
    get(target, property) {
      const value = Reflect.get(target, property, target);
      if (typeof value !== "function") return value;
      if (
        property === Symbol.asyncIterator ||
        ["next", "return", "throw", "close", "streamInput"].includes(String(property))
      ) {
        return value.bind(target);
      }
      return async (...args: unknown[]) => {
        state.pendingOperations++;
        try {
          return await Reflect.apply(value, target, args);
        } finally {
          state.pendingOperations--;
        }
      };
    },
  });
}
