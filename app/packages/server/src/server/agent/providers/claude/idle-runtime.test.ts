import fs from "node:fs";
import path from "node:path";
import type { Query } from "@anthropic-ai/claude-agent-sdk";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createStub } from "../../../test-utils/class-mocks.js";
import {
  ClaudeIdleRuntimeState,
  hasClaudeIdleRuntimeTranscript,
  observeClaudeQueryOperations,
} from "./idle-runtime.js";
import { createTempDirSync, removeTempDirSync } from "../../../../test-utils/temp-dir.js";

function safeState(): ClaudeIdleRuntimeState {
  const state = new ClaudeIdleRuntimeState();
  state.observeHook({
    hook_event_name: "Stop",
    stop_hook_active: false,
    background_tasks: [],
    session_crons: [],
  });
  state.observeMessage({ type: "system", subtype: "session_state_changed", state: "idle" });
  return state;
}
const directories: string[] = [];
afterEach(() => {
  for (const directory of directories.splice(0)) removeTempDirSync(directory);
});

describe("Claude idle runtime observations", () => {
  test("native hook commands outlive a result until their explicit response", () => {
    const state = safeState();
    state.observeMessage({ type: "system", subtype: "hook_progress", hook_id: "external-command" });
    state.observeMessage({ type: "result" });
    expect(state.safety()).toBe("busy");
    state.observeMessage({
      type: "system",
      subtype: "hook_response",
      hook_id: "external-command",
      outcome: "cancelled",
    });
    expect(state.safety()).toBe("safe");
  });
  test("ordinary safe idle is releasable, but result and ordinary idle alone are insufficient", () => {
    const state = new ClaudeIdleRuntimeState();
    state.observeMessage({ type: "result", subtype: "success" });
    state.observeMessage({ type: "system", subtype: "session_state_changed", state: "idle" });
    expect(state.safety()).toBe("unknown");
    state.observeHook({
      hook_event_name: "Stop",
      stop_hook_active: false,
      background_tasks: [],
      session_crons: [],
    });
    expect(state.safety()).toBe("safe");
  });

  test.each(["local_bash", "local_agent", "local_workflow", "monitor", "future_task"])(
    "retains %s tasks across turn completion until observed terminal",
    (task_type) => {
      const state = safeState();
      state.observeMessage({
        type: "system",
        subtype: "task_started",
        task_id: "child",
        task_type,
        skip_transcript: true,
      });
      state.observeMessage({ type: "result", subtype: "success" });
      expect(state.safety()).toBe("busy");
      state.observeMessage({
        type: "system",
        subtype: "task_notification",
        task_id: "child",
        status: "completed",
      });
      expect(state.safety()).toBe("safe");
    },
  );

  test.each(["completed", "failed", "killed", "stopped"])(
    "recognizes native terminal task status %s",
    (status) => {
      const state = safeState();
      state.observeMessage({
        type: "system",
        subtype: "task_updated",
        task_id: "child",
        patch: { status },
      });
      expect(state.safety()).toBe("safe");
    },
  );

  test("retains unknown/paused task states and unannounced progress", () => {
    const state = safeState();
    state.observeMessage({
      type: "system",
      subtype: "task_updated",
      task_id: "child",
      patch: { status: "paused" },
    });
    state.observeMessage({
      type: "system",
      subtype: "task_updated",
      task_id: "child",
      patch: { is_backgrounded: true },
    });
    expect(state.safety()).toBe("busy");
    state.observeMessage({
      type: "system",
      subtype: "task_notification",
      task_id: "child",
      status: "completed",
    });
    state.observeMessage({ type: "system", subtype: "task_progress", task_id: "unknown" });
    expect(state.safety()).toBe("busy");
  });

  test("native background level includes monitors and overrides an earlier empty Stop snapshot", () => {
    const state = safeState();
    state.observeMessage({
      type: "system",
      subtype: "background_tasks_changed",
      tasks: [{ task_id: "watch", task_type: "monitor" }],
    });
    expect(state.safety()).toBe("busy");
    state.observeMessage({ type: "system", subtype: "background_tasks_changed", tasks: [] });
    expect(state.safety()).toBe("safe");
  });

  test("scheduled session watches block release; nested Stop cannot clear root activity", () => {
    const state = safeState();
    state.observeHook({
      hook_event_name: "Stop",
      stop_hook_active: false,
      background_tasks: [],
      session_crons: [{ id: "wake" }],
    });
    state.observeHook({
      hook_event_name: "Stop",
      agent_id: "child",
      background_tasks: [],
      session_crons: [],
    });
    expect(state.safety()).toBe("busy");
    state.observeHook({
      hook_event_name: "Stop",
      stop_hook_active: false,
      background_tasks: [],
      session_crons: [],
    });
    expect(state.safety()).toBe("safe");
  });

  test("incomplete old-CLI snapshots, malformed events and native goal loops retain runtime", () => {
    const state = safeState();
    state.observeHook({ hook_event_name: "Stop", stop_hook_active: false, background_tasks: [] });
    expect(state.safety()).toBe("unknown");
    const goal = safeState();
    goal.observePrompt("/goal complete the release");
    expect(goal.safety()).toBe("unknown");
    goal.observeMessage({ type: "active_goal", value: { condition: "release", iterations: 2 } });
    expect(goal.safety()).toBe("busy");
    goal.observeMessage({ type: "active_goal", value: null });
    expect(goal.safety()).toBe("safe");
    goal.observeMessage({ type: "system", subtype: "task_started" });
    expect(goal.safety()).toBe("unknown");
  });

  test("tools, queued commands and permissions remain blockers after an idle/result frame", () => {
    const state = safeState();
    state.observeHook({ hook_event_name: "PreToolUse", tool_use_id: "tool" });
    state.observeMessage({ type: "result" });
    expect(state.safety()).toBe("busy");
    state.observeHook({ hook_event_name: "PostToolUseFailure", tool_use_id: "tool" });
    state.observeMessage({ type: "command_lifecycle", command_uuid: "command", state: "queued" });
    expect(state.safety()).toBe("busy");
    state.observeMessage({
      type: "command_lifecycle",
      command_uuid: "command",
      state: "cancelled",
    });
    expect(state.safety()).toBe("safe");
    state.observeMessage({
      type: "system",
      subtype: "session_state_changed",
      state: "requires_action",
    });
    expect(state.safety()).toBe("busy");
  });

  test("SDK operations hold ownership through failure and preserve receiver, iteration and close", async () => {
    const state = safeState();
    let reject!: (error: Error) => void;
    const pending = new Promise<void>((_, no) => {
      reject = no;
    });
    const next = vi.fn(async () => ({ done: false, value: { type: "result" } }));
    const close = vi.fn();
    const query = createStub<Query>({
      next,
      close,
      [Symbol.asyncIterator]: function (this: Query) {
        return this;
      },
      setModel: function (this: Query) {
        expect(this).toBe(query);
        return pending;
      },
    });
    const observed = observeClaudeQueryOperations(query, state);
    const operation = observed.setModel("opus");
    expect(state.safety()).toBe("busy");
    reject(new Error("fixture failure"));
    await expect(operation).rejects.toThrow("fixture failure");
    expect(state.safety()).toBe("safe");
    expect(observed[Symbol.asyncIterator]()).toBe(query);
    await observed.next();
    expect(state.safety()).toBe("safe");
    observed.close();
    expect(close).toHaveBeenCalledOnce();
  });
});

test("native persistence must contain the latest primary assistant UUID with a complete valid write", () => {
  const directory = createTempDirSync("claude-idle-transcript-", { cleanup: "manual" });
  directories.push(directory);
  const file = path.join(directory, "session.jsonl");
  const entry = JSON.stringify({ uuid: "latest", sessionId: "session", type: "assistant" });
  expect(hasClaudeIdleRuntimeTranscript(file, "session", "latest")).toBe(false);
  fs.writeFileSync(file, entry + "\n");
  expect(hasClaudeIdleRuntimeTranscript(file, "session", "latest")).toBe(true);
  expect(hasClaudeIdleRuntimeTranscript(file, "other", "latest")).toBe(false);
  expect(hasClaudeIdleRuntimeTranscript(file, "session", "stale")).toBe(false);
  fs.writeFileSync(file, entry);
  expect(hasClaudeIdleRuntimeTranscript(file, "session", "latest")).toBe(false);
  fs.writeFileSync(file, entry + "\n{broken\n");
  expect(hasClaudeIdleRuntimeTranscript(file, "session", "latest")).toBe(false);
  expect(hasClaudeIdleRuntimeTranscript(file, "session", null)).toBe(false);
});
