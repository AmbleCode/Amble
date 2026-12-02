import { describe, expect, it } from "vitest";
import {
  BrowserAutomationExecuteRequestSchema,
  BrowserAutomationExecuteResponseSchema,
} from "./rpc-schemas.js";
import { WorkflowDownloadPathSchema } from "./workflows.js";

describe("workflow transport", () => {
  it("accepts additive discovery/navigation without changing legacy browser commands", () => {
    for (const command of [
      { command: "list_workflow_targets", args: {} },
      { command: "open_workflow", args: { targetId: "workflow:client:1" } },
      { command: "list_tabs", args: {} },
    ]) {
      expect(
        BrowserAutomationExecuteRequestSchema.safeParse({
          type: "browser.automation.execute.request",
          requestId: "r",
          agentId: "a",
          workspaceId: "w",
          command,
        }).success,
      ).toBe(true);
    }
  });
  it("refuses execution and approval parameters on presentation requests", () => {
    for (const args of [
      { targetId: "t", sourceId: "screen" },
      { targetId: "t", confirm: true },
      { targetId: "t", url: "https://example.com" },
    ])
      expect(
        BrowserAutomationExecuteRequestSchema.safeParse({
          type: "browser.automation.execute.request",
          requestId: "r",
          command: { command: "open_workflow", args },
        }).success,
      ).toBe(false);
  });
  it.each([
    "/etc/passwd",
    "C:\\secret",
    "\\\\host\\share",
    "../secret",
    "a/../secret",
    "a/./b",
    "a//b",
    "a\u0000b",
  ])("refuses non-project download path %s", (path) =>
    expect(WorkflowDownloadPathSchema.safeParse(path).success).toBe(false),
  );
  it("keeps unknown delivery explicit and rejects tokens/local save identifiers", () => {
    const response = {
      type: "browser.automation.execute.response",
      payload: {
        requestId: "wire",
        ok: true,
        result: {
          command: "request_file_download",
          targetId: "t",
          requestId: "dedupe",
          status: "unknown",
          code: "workflow_download_unknown",
        },
      },
    };
    expect(BrowserAutomationExecuteResponseSchema.safeParse(response).success).toBe(true);
    expect(
      BrowserAutomationExecuteResponseSchema.safeParse({
        ...response,
        payload: { ...response.payload, result: { ...response.payload.result, token: "secret" } },
      }).success,
    ).toBe(false);
  });
});
