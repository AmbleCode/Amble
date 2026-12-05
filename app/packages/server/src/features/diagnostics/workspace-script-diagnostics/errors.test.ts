import { describe, expect, it } from "vitest";
import { workspaceScriptExecutionErrorCode } from "./errors.js";

describe("workspace script execution response errors", () => {
  it("keeps known diagnostic codes and hides unexpected exception text", () => {
    expect(
      workspaceScriptExecutionErrorCode(new Error("WORKSPACE_SCRIPT_EXECUTION_NOT_FOUND")),
    ).toBe("WORKSPACE_SCRIPT_EXECUTION_NOT_FOUND");
    expect(
      workspaceScriptExecutionErrorCode(new Error("ENOENT /private/project/.env secret")),
    ).toBe("WORKSPACE_SCRIPT_EXECUTIONS_UNAVAILABLE");
  });
});
