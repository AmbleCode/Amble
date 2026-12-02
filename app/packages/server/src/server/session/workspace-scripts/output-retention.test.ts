import { expect, test } from "vitest";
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
