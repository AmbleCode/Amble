import { expect, test } from "vitest";
import type { TerminalSession } from "../../../terminal/terminal.js";
import { createStub } from "../../test-utils/class-mocks.js";
import { WorkspaceScriptRuntimeStore } from "../../workspace-script-runtime-store.js";

test("retains bounded failure output until restart or workspace removal", () => {
  const store = new WorkspaceScriptRuntimeStore();
  const failed = {
    workspaceId: "first",
    scriptName: "api",
    type: "service" as const,
    lifecycle: "stopped" as const,
    terminalId: "terminal-api",
    exitCode: 23,
    outputTail: "x".repeat(16000) + "failure details",
  };
  store.set(failed);
  store.set({ ...failed, workspaceId: "second" });
  const retained = store.get(failed);
  expect(retained?.outputTail).toHaveLength(16000);
  expect(retained?.outputTail?.endsWith("failure details")).toBe(true);
  expect(retained?.exitCode).toBe(23);
  expect(store.listForWorkspace("first")).toEqual([retained]);

  store.set({
    workspaceId: "first",
    scriptName: "api",
    type: "service",
    lifecycle: "running",
    terminalId: "terminal-restarted",
    exitCode: null,
  });
  expect(store.get(failed)?.outputTail).toBeUndefined();
  expect(store.get(failed)?.terminalId).toBe("terminal-restarted");
  store.removeForWorkspace("first");
  expect(store.get(failed)).toBeNull();
  expect(store.get({ ...failed, workspaceId: "second" })?.outputTail).toHaveLength(16000);
  store.remove({ ...failed, workspaceId: "second" });
  expect(store.listForWorkspace("second")).toEqual([]);
});

test("keeps what a script printed when its reused shell reports the finish", async () => {
  const store = new WorkspaceScriptRuntimeStore();
  const key = { workspaceId: "first", scriptName: "check" };
  const entry = { ...key, type: "script" as const, terminalId: "terminal-check", exitCode: null };
  let print: (data: string) => void = () => {};
  const terminal = createStub<TerminalSession>({
    id: "terminal-check",
    subscribe: (listener: (message: { type: string; data?: string }) => void) => {
      print = (data) => listener({ type: "output", data });
      queueMicrotask(() => listener({ type: "snapshotReady" }));
      return () => {};
    },
  });
  store.set({ ...entry, lifecycle: "running" });
  store.attachExecutionOutput(key, terminal);
  print("\u001b[32mALL_GOOD\u001b[0m\r\n");
  const executionId = store.get(key)?.executionId ?? "";
  store.set({ ...entry, lifecycle: "stopped", exitCode: 0 });
  await store.waitForExecutionCapture(executionId);

  expect(store.retainExecutionOutput(key, executionId)).toBe(true);
  expect(store.get(key)?.outputTail).toBe("ALL_GOOD");
  expect(store.retainExecutionOutput(key, "an-older-run")).toBe(false);
});
