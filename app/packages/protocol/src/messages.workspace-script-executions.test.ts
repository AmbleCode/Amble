import { describe, expect, it } from "vitest";
import {
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
  WorkspaceScriptPayloadSchema,
} from "./messages.js";

const executionId = "d6f22b5f-5cc5-4afa-8b0f-8e53c03a83b1";

describe("workspace script execution compatibility", () => {
  it("keeps old status payloads valid and accepts an optional exact run ID", () => {
    const oldStatus = {
      scriptName: "check",
      type: "script",
      hostname: "check",
      port: null,
      lifecycle: "stopped",
      health: null,
    };
    expect(WorkspaceScriptPayloadSchema.safeParse(oldStatus).success).toBe(true);
    expect(WorkspaceScriptPayloadSchema.safeParse({ ...oldStatus, executionId }).success).toBe(
      true,
    );
  });

  it("admits bounded read requests and exact-run responses", () => {
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "workspace.script.execution.get.request",
        workspaceId: "ws",
        scriptName: "check",
        executionId,
        requestId: "get",
      }).success,
    ).toBe(true);
    const response = {
      type: "workspace.script.execution.get.response",
      payload: {
        requestId: "get",
        workspaceId: "ws",
        scriptName: "check",
        executionId,
        execution: {
          executionId,
          workspaceId: "ws",
          scriptName: "check",
          type: "script",
          lifecycle: "stopped",
          terminalId: "tty",
          startedAt: 1,
          endedAt: 2,
          exitCode: 1,
          transcriptAvailable: true,
          transcriptTruncated: false,
          events: [
            { at: 1, kind: "started", message: "Script started" },
            { at: 2, kind: "stopped", message: "Script exited with code 1" },
          ],
          transcript: "failed",
        },
        error: null,
      },
    };
    expect(SessionOutboundMessageSchema.safeParse(response).success).toBe(true);
    expect(
      SessionOutboundMessageSchema.safeParse({
        ...response,
        payload: {
          ...response.payload,
          execution: { ...response.payload.execution, transcript: "x".repeat(64 * 1024 + 1) },
        },
      }).success,
    ).toBe(false);
  });
});
