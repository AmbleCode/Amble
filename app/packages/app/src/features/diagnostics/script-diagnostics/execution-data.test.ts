import { describe, expect, it } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { readScriptExecutionHistoryResponse, readScriptExecutionResponse } from "./execution-data";

type Reply = Awaited<ReturnType<DaemonClient["getWorkspaceScriptExecution"]>>;
const identity = {
  workspaceId: "workspace-a",
  scriptName: "backend",
  executionId: "f3f87940-d294-42e3-bd3f-13c84d71f7a1",
};
const execution: NonNullable<Reply["execution"]> = {
  ...identity,
  type: "service",
  lifecycle: "stopped",
  terminalId: "terminal-a",
  startedAt: 100,
  endedAt: 200,
  exitCode: 1,
  transcriptAvailable: true,
  transcriptTruncated: false,
  transcript: "npm failed",
  events: [
    { at: 100, kind: "started", message: "Started" },
    { at: 200, kind: "stopped", message: "Exit code 1" },
  ],
};
const reply: Reply = { ...identity, requestId: "request-a", error: null, execution };

describe("exact script execution response", () => {
  it("maps the retained timeline and transcript from the exact run", () => {
    expect(readScriptExecutionResponse(reply, identity)).toMatchObject({
      terminalId: "terminal-a",
      lifecycle: "stopped",
      view: { transcript: "npm failed", events: [{ label: "Started" }, { label: "Stopped" }] },
    });
  });

  it("rejects a mismatched response or detail instead of showing another run's output", () => {
    expect(() =>
      readScriptExecutionResponse({ ...reply, workspaceId: "workspace-b" }, identity),
    ).toThrow("different script execution");
    expect(() =>
      readScriptExecutionResponse(
        { ...reply, execution: { ...execution, executionId: "another-run" } },
        identity,
      ),
    ).toThrow("different script execution");
  });

  it("keeps authorization failure and expired retention explicit", () => {
    expect(() =>
      readScriptExecutionResponse({ ...reply, error: "PERMISSION_DENIED" }, identity),
    ).toThrow("PERMISSION_DENIED");
    expect(() => readScriptExecutionResponse({ ...reply, execution: null }, identity)).toThrow(
      "no longer retained",
    );
  });

  it("rejects a history row from another workspace before offering navigation", () => {
    const summary = (({ events: _events, transcript: _transcript, ...rest }) => rest)(execution);
    const response = {
      requestId: "list-1",
      workspaceId: identity.workspaceId,
      scriptName: identity.scriptName,
      error: null,
      executions: [summary],
    };
    expect(readScriptExecutionHistoryResponse(response, identity)).toEqual([summary]);
    expect(() =>
      readScriptExecutionHistoryResponse(
        {
          ...response,
          executions: [{ ...summary, workspaceId: "other-workspace" }],
        },
        identity,
      ),
    ).toThrow("different script");
  });
});
